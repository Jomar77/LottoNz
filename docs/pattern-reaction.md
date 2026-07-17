
```
# Role and Context
You are an expert Python/FastAPI engineer specializing in statistical modeling and deterministic algorithms. You are working on a NZ Lotto prediction API that generates 5 distinct strategy sets (Burst, Mean Reversion, Momentum, Hybrid, Lean) and applies a deterministic minimal-swap constraint repair loop (Lean -> Spread -> Consecutive).

# The Narrative Vision (Why we are doing this)
Currently, the engine produces "weak" or generic numbers. This happens because:
1. `avoid_duplicates` accidentally strips "hot" numbers from Momentum/Burst sets.
2. Global 25-year Z-scores dilute the "Sleeping Giants" (Mean Reversion), making them look like average numbers.
3. The constraint repair loop (`_apply_constraints`) uses global historical frequencies as "protection scores". When it tries to fix a Spread or Lean violation, it evicts the coldest numbers (which are the exact numbers the Mean Reversion strategy *wants* to keep).
4. The engine lacks "Pattern Reaction" — it doesn't react to the immediate structural anomalies of the most recent draw (Draw N-1).

**The Goal:** 
Fix the core engine bugs, and implement a **60/40 Pattern Reaction Blend**. We will keep the 5 core strategies, but blend 40% of their numbers with "Reaction Candidates" (numbers that counter or mirror the last draw's parity/lean). Crucially, we must **boost the protection scores** of these reaction numbers so the constraint repair loop doesn't immediately evict them.

---

# Task 1: Fix the "Weak Numbers" Bugs in `src/core/prediction_engine.py`

### 1.1 Fix `avoid_duplicates` logic
In `generate_prediction_sets()`, `avoid_duplicates` is currently applied to ALL 5 strategies. This kills the Momentum and Burst strategies.
* **Action:** Remove `avoid_duplicates` from `burst_main` and `momentum_main`. Only apply it to `regression_main`, `hybrid_main`, and `lean_main`.

### 1.2 Fix the "Sleeping Giants" Z-Score Dilution
In `generate_regression_set()`, the Z-score is calculated against the entire 25-year dataset.
* **Action:** Change `generate_regression_set` to calculate frequencies and Z-sores using a **rolling window of the last 300 draws** (`df.tail(300)`). This ensures we find numbers that are *currently* cold, not just historically slightly-below-average.

---

# Task 2: Implement the Pattern Reaction Module
Create a new file: `src/core/pattern_reaction.py`.

Implement the following logic to analyze the last draw and generate reaction candidates:

```python
import pandas as pd
from typing import Literal

def analyze_recent_draw_pattern(df: pd.DataFrame) -> dict:
    """Analyze the most recent draw's structural pattern."""
    if len(df) == 0:
        return {}
    last_draw = df.iloc[-1]
    numbers = last_draw["numbers"]
    return {
        "numbers": numbers,
        "lean": "left" if sum(1 for n in numbers if n <= 20) > 3 else "right",
        "even_count": sum(1 for n in numbers if n % 2 == 0),
    }

def generate_pattern_candidates(df: pd.DataFrame, reaction_type: Literal["counter", "mirror"]) -> list[int]:
    """Generate numbers that react to the most recent draw's pattern."""
    pattern = analyze_recent_draw_pattern(df)
    if not pattern: return []
    
    candidates = []
    used_in_last = set(pattern["numbers"])
    
    if reaction_type == "counter":
        # Bet AGAINST the recent pattern
        if pattern["lean"] == "right":
            candidates = [n for n in range(1, 21) if n not in used_in_last]
        else:
            candidates = [n for n in range(21, 41) if n not in used_in_last]
            
        if pattern["even_count"] >= 4:
            candidates = [n for n in candidates if n % 2 == 1]
        elif pattern["even_count"] <= 2:
            candidates = [n for n in candidates if n % 2 == 0]
    else: # mirror
        if pattern["lean"] == "right":
            candidates = [n for n in range(21, 41) if n not in used_in_last]
        else:
            candidates = [n for n in range(1, 21) if n not in used_in_last]
            
    return list(dict.fromkeys(candidates))[:15]

def blend_with_pattern_reaction(
    original_numbers: list[int],
    df: pd.DataFrame,
    reaction_type: Literal["counter", "mirror"],
    blend_ratio: float = 0.4
) -> tuple[list[int], set[int]]:
    """
    Blends original strategy numbers with pattern reaction candidates.
    Returns: (Blended numbers sorted, Set of pattern reaction numbers added)
    """
    candidates = generate_pattern_candidates(df, reaction_type)
    if not candidates:
        return original_numbers, set()
        
    num_to_replace = max(1, min(3, round(len(original_numbers) * blend_ratio)))
    
    # Prefer replacing numbers that conflict with the reaction goal
    pattern = analyze_recent_draw_pattern(df)
    replace_scores = {}
    for n in original_numbers:
        score = 0
        if reaction_type == "counter":
            if pattern["lean"] == "right" and n > 20: score += 2
            if pattern["even_count"] >= 4 and n % 2 == 0: score += 1
        else:
            if pattern["lean"] == "right" and n <= 20: score += 2
            if pattern["even_count"] >= 4 and n % 2 == 1: score += 1
        replace_scores[n] = score
        
    to_replace = sorted(original_numbers, key=lambda n: replace_scores[n], reverse=True)[:num_to_replace]
    
    result = list(original_numbers)
    pattern_nums_added = set()
    
    for old_num in to_replace:
        if not candidates: break
        new_num = next((c for c in candidates if c not in result), None)
        if new_num:
            result.remove(old_num)
            result.append(new_num)
            pattern_nums_added.add(new_num)
            candidates.remove(new_num)
            
    return sorted(result), pattern_nums_added
```

---

# Task 3: Update API Routers and Schemas

### 3.1 Update `api/routers/strategies_weighted.py`
Add two new query parameters to the `predict_strategies_weighted` endpoint:
* `reaction_mode: str = Query("none", regex="^(none|counter|mirror)$")`
* `reaction_blend: float = Query(0.0, ge=0.0, le=0.5)`

Pass these to `generate_strategies_weighted()`.

---

# Task 4: Integrate Blending & Score Protection in `api/services/strategies_weighted_service.py`

This is the most critical step. If we don't protect the reaction numbers, the `_repair_spread` and `_repair_lean` functions will evict them.

Update `generate_strategies_weighted()`:

```python
from src.core.pattern_reaction import blend_with_pattern_reaction
from src.core.prediction_engine import calculate_frequencies

# ... inside generate_strategies_weighted ...

base_scores: dict[int, float] = {k: float(v) for k, v in calculate_frequencies(df).items()}
max_base_score = max(base_scores.values()) if base_scores else 1.0

constrained: list[dict] = []
for s in sets:
    # 1. Apply Pattern Reaction Blending
    if reaction_mode != "none":
        blended_main, pattern_nums = blend_with_pattern_reaction(
            s["main"], df, reaction_mode, reaction_blend
        )
    else:
        blended_main = s["main"]
        pattern_nums = set()
        
    # 2. STRATEGY-AWARE SCORE PROTECTION
    protected_scores = dict(base_scores)
    
    # Protect Pattern Reaction numbers from being evicted by the repair loop
    for pn in pattern_nums:
        protected_scores[pn] = max_base_score + 100.0
        
    # Protect Mean Reversion (Cold) numbers from being evicted
    if s["strategy"] == "mean_reversion":
        for n in blended_main:
            # Invert the score so cold numbers get high protection
            protected_scores[n] = max_base_score + (max_base_score - base_scores.get(n, 0))

    # 3. Run the repair loop with PROTECTED scores
    repaired, satisfied = _apply_constraints(
        numbers=blended_main,
        lean=lean,
        spread=spread,
        want_consecutive=consecutive,
        scores=protected_scores, # <--- CRITICAL INJECTION
    )
    
    constrained.append({
        **s, 
        "main": repaired, 
        "constraint_satisfied": satisfied,
        "pattern_reaction_applied": len(pattern_nums) > 0
    })
```

---

# Definition of Done & Constraints
1. **Deterministic RNG:** Do not break the seeded RNG threading in `prediction_engine.py`. The `blend_with_pattern_reaction` function must be purely deterministic based on the dataframe state.
2. **Schema Validation:** Ensure the new query parameters are properly documented in the FastAPI OpenAPI schema.
3. **No 6th Strategy:** Do not add "pattern_reaction" to `ALLOWED_STRATEGIES` in `predictions_schema.py`. It is a *modifier* applied to the existing 5 strategies, not a standalone strategy.
4. **Type Hinting:** Maintain strict `from __future__ import annotations` and PEP-484 type hints across all modified files.

Please acknowledge these instructions, outline your execution plan, and begin implementing Task 1.
```

***

### 💡 Why this prompt works perfectly for AI Agents:
1. **The "Narrative Vision"**: AI agents perform significantly better when they understand *why* a bug exists. Explaining the "Constraint Repair Paradox" prevents the AI from just writing a naive blending function that gets instantly destroyed by your existing `_repair_spread` logic.
2. **Explicit File Boundaries**: It tells the AI exactly which files to touch (`prediction_engine.py`, `strategies_weighted_service.py`) and which files to leave alone (`predictions_schema.py`).
3. **Math Injection**: By providing the exact Python code for the 60/40 blend and the Score Protection logic, you prevent the AI from hallucinating a different mathematical approach that might conflict with your existing `scipy` and `numpy` dependencies. 
4. **Step-by-Step Execution**: Asking the AI to "acknowledge and begin with Task 1" forces it into a chain-of-thought process, reducing the chance of it missing the `avoid_duplicates` bug fix while focusing on the shiny new Pattern Reaction feature.