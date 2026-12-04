"""SQLModel table backing the rate limiter.

The limiter state lives in the database so every Uvicorn worker shares the same
counters: an in-process store would multiply the effective limit by the number
of workers.
"""

from sqlmodel import Field, SQLModel


class RateLimitBucket(SQLModel, table=True):
    """Hits recorded for one key (scope and client address) in its current window."""

    key: str = Field(primary_key=True, max_length=128)
    # Start of the current fixed window, in whole seconds since the epoch.
    window_start: int = Field(index=True)
    hits: int = Field(default=0)
