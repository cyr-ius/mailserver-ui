"""Password policy (``app.models.password_policy``) and the schemas applying it."""

import pytest
from pydantic import BaseModel, ValidationError

from app.models.mailbox_models import MailboxCreate, MailboxPasswordUpdate
from app.models.password_policy import check_password_policy
from app.models.user_models import (
    PasswordChangeRequest,
    SelfPasswordChangeRequest,
    UserCreate,
)

STRONG = "Correct-Horse-9-Battery"


@pytest.mark.parametrize(
    "weak",
    [
        "Short-9-Pwd",  # 11 characters
        "no-uppercase-9-here",
        "NO-LOWERCASE-9-HERE",
        "No-Digit-In-Here",
        "NoSpecialChar9Here",
    ],
)
def test_weak_password_is_rejected(weak: str) -> None:
    with pytest.raises(ValueError):
        check_password_policy(weak)


def test_strong_password_is_accepted() -> None:
    assert check_password_policy(STRONG) == STRONG


@pytest.mark.parametrize(
    ("schema", "fields"),
    [
        (UserCreate, {"username": "bob", "password": "{}"}),
        (PasswordChangeRequest, {"new_password": "{}"}),
        (SelfPasswordChangeRequest, {"current_password": "old", "new_password": "{}"}),
        (MailboxCreate, {"email": "bob@example.com", "password": "{}"}),
        (MailboxPasswordUpdate, {"new_password": "{}"}),
    ],
)
def test_every_new_password_field_applies_the_policy(
    schema: type[BaseModel], fields: dict[str, str]
) -> None:
    def build(password: str) -> BaseModel:
        return schema(**{k: v.format(password) for k, v in fields.items()})

    build(STRONG)
    with pytest.raises(ValidationError):
        build("weakpassword")
