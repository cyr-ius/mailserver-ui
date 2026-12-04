"""Password policy applied to every password the application sets.

The rules match the standard of the project: at least 12 characters, with a
lowercase letter, an uppercase letter, a digit and a non-alphanumeric
character. The frontend shows the same rules live (``core/password-policy.ts``);
this module is the one that enforces them.
"""

from typing import Annotated

from pydantic import AfterValidator, Field

PASSWORD_MIN_LENGTH = 12
PASSWORD_MAX_LENGTH = 1024

#: Each rule as (description, check).
_RULES = (
    (f"at least {PASSWORD_MIN_LENGTH} characters", lambda p: len(p) >= PASSWORD_MIN_LENGTH),
    ("a lowercase letter", lambda p: any(c.islower() for c in p)),
    ("an uppercase letter", lambda p: any(c.isupper() for c in p)),
    ("a digit", lambda p: any(c.isdigit() for c in p)),
    ("a special character", lambda p: any(not c.isalnum() for c in p)),
)


def check_password_policy(password: str) -> str:
    """Return ``password`` unchanged, or raise ``ValueError`` naming the unmet rules."""
    missing = [rule for rule, check in _RULES if not check(password)]
    if missing:
        raise ValueError("The password must contain " + ", ".join(missing))
    return password


#: A new password, validated against the policy.
StrongPassword = Annotated[
    str,
    Field(max_length=PASSWORD_MAX_LENGTH),
    AfterValidator(check_password_policy),
]
