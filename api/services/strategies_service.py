"""5-strategy prediction service wrapping prediction_engine.py in-memory."""

from __future__ import annotations

from datetime import datetime, timezone

from fastapi import HTTPException

from api.deps import get_data
from api.schemas import (
    LeanType,
    PredictionSetOut,
    SpreadType,
    StrategiesResponse,
)
from api.services.common import (
    apply_lean_bias_override,
    build_strategies_metadata,
    filter_by_date_from,
    filter_strategies,
    parse_strategies_param,
)


def generate_strategies(
    lean: LeanType,
    spread: SpreadType,
    consecutive: bool,
    date_from: str | None,
    count: int | None,
    seed: int | None,
    strategies: str | None = None,
) -> StrategiesResponse:
    from src.core.prediction_engine import (
        format_output,
        generate_prediction_sets,
    )

    df, _ = get_data()

    # Apply date filter if requested.
    df = filter_by_date_from(df, date_from)

    requested = parse_strategies_param(strategies)
    if requested is not None and count is not None:
        raise HTTPException(
            status_code=422,
            detail=(
                "Cannot pass both 'strategies' and 'count' in the same request. "
                "Use 'strategies' to select specific strategy names, or 'count' to limit "
                "how many of the default 5 are returned — not both."
            ),
        )

    # When filtering by name, all 5 strategies must still be computed (the RNG is
    # threaded through a fixed call order for seeded determinism) — filter the
    # returned list afterward instead of asking the engine for fewer sets.
    num_sets = 5 if requested is not None else (count if count is not None else 5)

    # Use a fresh random seed (not fixed) when none supplied → guarantees
    # output differs from the static predictions.json which uses seed=None
    # with the scraper's own seeding.
    sets = generate_prediction_sets(df, num_sets=num_sets, seed=seed)
    sets = filter_strategies(sets, requested)

    # Override lean_bias direction with caller's lean param (when not middle).
    apply_lean_bias_override(sets, df, lean)

    doc = format_output(sets=sets, df=df)

    out_sets = [
        PredictionSetOut(
            id=s["id"],
            strategy=s["strategy"],
            main_numbers=s["main_numbers"],
            powerball=s["powerball"],
            rationale=s["rationale"],
        )
        for s in doc["sets"]
    ]

    applied: dict = {
        "date_from": date_from,
        "lean": lean.value,
        "spread": spread.value,
        "consecutive": consecutive,
        "strategies": requested,
    }

    return StrategiesResponse(
        draw_reference=doc["draw_reference"],
        generated_at=doc["generated_at"],
        sets=out_sets,
        metadata=build_strategies_metadata(doc["metadata"], applied),
    )
