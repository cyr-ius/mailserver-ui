"""About endpoints: the latest published release."""

from typing import Annotated

from fastapi import APIRouter, Depends

from ..auth import SessionUser
from ..depends import require_user
from ..services import update_service
from ..services.update_service import UpdateInfo

router = APIRouter(prefix="/api/about", tags=["about"])

UserDep = Annotated[SessionUser, Depends(require_user)]


@router.get("/update", response_model=UpdateInfo)
async def get_update(_user: UserDep) -> UpdateInfo:
    """Return the latest GitHub release (any signed-in user; cached, never raises)."""
    return await update_service.latest_release()
