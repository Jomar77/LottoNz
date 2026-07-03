"""5-strategy prediction service wrapping prediction_engine.py in-memory."""

from __future__ import annotations

from datetime import datetime, timezone

from api.deps import get_data
from api.schemas import (
    LeanType,
    PredictionSetOut,
    SpreadType,
    StrategiesResponse,
)
from api.services.common import apply_lean_bias_override, build_strategies_metadata, filter_by_date_from


def generate_strategies(
    lean: LeanType,
    spread: SpreadType,
    consecutive: bool,
    date_from: str | None,
    count: int,
    seed: int | None,
) -> StrategiesResponse:
    from src.core.prediction_engine import (
        format_output,
        generate_prediction_sets,
    )

    df, _ = get_data()

    # Apply date filter if requested.
    df = filter_by_date_from(df, date_from)

    # Use a fresh random seed (not fixed) when none supplied → guarantees
    # output differs from the static predictions.json which uses seed=None
    # with the scraper's own seeding.
    sets = generate_prediction_sets(df, num_sets=count, seed=seed)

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
    }

    return StrategiesResponse(
        draw_reference=doc["draw_reference"],
        generated_at=doc["generated_at"],
        sets=out_sets,
        metadata=build_strategies_metadata(doc["metadata"], applied),
    )
