"""Shared helpers for the strategies-based prediction services."""

from __future__ import annotations

import pandas as pd
from fastapi import HTTPException

from api.config import MIN_DRAWS_FOR_DATE_FILTER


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
