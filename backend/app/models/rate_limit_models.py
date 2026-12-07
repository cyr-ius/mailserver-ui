"""SQLModel table backing the rate limiter.

The limiter state lives in the database so every Uvicorn worker shares the same
counters: an in-process store would multiply the effective limit by the number
of workers.
"""

from sqlmodel import Field, SQLModel


class RateLimitBucket(SQLModel, table=True):
    """Hits of one key (scope and client address) in its current and previous windows."""

    key: str = Field(primary_key=True, max_length=128)
    # Start of the current window, in whole seconds since the epoch.
    window_start: int = Field(index=True)
    hits: int = Field(default=0)
    # Hits of the window just before: they weigh on the budget while it slides out.
    previous_hits: int = Field(default=0, sa_column_kwargs={"server_default": "0"})
