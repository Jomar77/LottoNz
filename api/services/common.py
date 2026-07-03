"""Shared helpers for the strategies-based prediction services."""

from __future__ import annotations

import pandas as pd
from fastapi import HTTPException

from api.config import MIN_DRAWS_FOR_DATE_FILTER
from api.schemas import LeanType, StrategiesMetadata


def filter_by_date_from(df: pd.DataFrame, date_from: str | None) -> pd.DataFrame:
    """Filter df to rows on/after date_from, enforcing the minimum draw count.

    Returns df unchanged when date_from is None.
    """
    if date_from is None:
        return df

    try:
        cutoff = pd.Timestamp(date_from)
    except Exception:
        raise HTTPException(status_code=422, detail=f"date_from={date_from!r} is not a valid date (use YYYY-MM-DD).")

    df_filtered = df[df["date"] >= cutoff].reset_index(drop=True)
    if len(df_filtered) < MIN_DRAWS_FOR_DATE_FILTER:
        raise HTTPException(
            status_code=422,
            detail=(
                f"date_from={date_from!r} leaves only {len(df_filtered)} draws. "
                f"Minimum is {MIN_DRAWS_FOR_DATE_FILTER}."
            ),
        )
    return df_filtered


def apply_lean_bias_override(sets: list[dict], df: pd.DataFrame, lean: LeanType) -> None:
    """Override the lean_bias strategy set's main numbers per the caller's lean param.

    No-op when lean is middle. Mutates sets in place, matching the strategy sets'
    existing mutable-dict convention.
    """
    if lean == LeanType.middle:
        return

    from src.core.prediction_engine import generate_lean_set

    new_lean_main = generate_lean_set(df, lean_direction=lean.value)
    for s in sets:
        if s["strategy"] == "lean_bias":
            s["main"] = new_lean_main
            break


def build_strategies_metadata(meta: dict, applied_filters: dict) -> StrategiesMetadata:
    """Build a StrategiesMetadata from prediction_engine's format_output() metadata dict."""
    return StrategiesMetadata(
        total_draws_analyzed=meta["total_draws_analyzed"],
        date_range=meta["date_range"],
        uniformity_confirmed=meta["uniformity_confirmed"],
        chi_square_p_main=meta["chi_square_p_main"],
        chi_square_p_powerball=meta["chi_square_p_powerball"],
        applied_filters=applied_filters,
    )
