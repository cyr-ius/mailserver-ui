"""Administration command line.

Recovery tasks that must work without the web interface — when the
administrator has no password yet, is locked out, or the identity provider is
down::

    mailserver-ui-cli reset-password admin   # in the container
    mailserver-ui-cli create-admin alice     # prompts for the password, twice
    uv run python -m backend.app.cli reset-password admin   # development

Every command first brings the database schema up to date. Exit codes: ``0``
on success, ``1`` when the command could not be applied (unknown account…),
``2`` on a usage error (argparse).
"""

import argparse
import asyncio
import getpass
import logging
import sys
from collections.abc import Sequence

from sqlmodel.ext.asyncio.session import AsyncSession

from .database import engine, migrate_database
from .exceptions import BadRequestException
from .models.password_policy import PASSWORD_MAX_LENGTH, check_password_policy, generate_password
from .services import audit_service, pat_service, user_service

logger = logging.getLogger(__name__)

#: Actor recorded in the audit trail for the changes made from the CLI.
CLI_ACTOR = "cli"


class CommandError(Exception):
    """The command could not be applied; the message is shown to the operator."""


async def _reset_password(session: AsyncSession, username: str) -> str:
    """Give a local account a new random password and return it."""
    user = await user_service.get_by_username(session, username)
    if user is None:
        raise CommandError(f"No account named {username}")
    if user.provider != "local":
        raise CommandError(f"{username} is an OIDC account: its password lives in the provider")
    password = generate_password()
    # Printed on a terminal: the owner must replace it at the first sign-in.
    await user_service.set_password(session, user, password, must_change=True)
    await audit_service.record(
        session,
        category="user",
        action="user.password.reset",
        actor=CLI_ACTOR,
        target=username,
        detail="Password reset from the command line",
    )
    return password


async def _create_admin(session: AsyncSession, username: str, password: str) -> None:
    """Create an active local administrator holding ``password``."""
    try:
        check_password_policy(password)
    except ValueError as exc:
        raise CommandError(str(exc)) from exc
    if len(password) > PASSWORD_MAX_LENGTH:
        raise CommandError(f"The password must not exceed {PASSWORD_MAX_LENGTH} characters")
    if await user_service.get_by_username(session, username.strip()) is not None:
        raise CommandError(f"An account named {username} already exists")
    try:
        user = await user_service.create_local_user(session, username, "", password)
    except BadRequestException as exc:
        raise CommandError(str(exc.detail)) from exc
    user.role = "admin"
    # Chosen at a terminal, possibly by someone else than the owner: like
    # reset-password, the owner replaces it at the first sign-in.
    await user_service.set_password(session, user, password, must_change=True)
    await audit_service.record(
        session,
        category="user",
        action="user.create",
        actor=CLI_ACTOR,
        target=user.username,
        detail="Administrator created from the command line",
    )


async def _revoke_tokens(session: AsyncSession, username: str) -> None:
    """Revoke every personal access token of an account."""
    user = await user_service.get_by_username(session, username)
    if user is None or user.id is None:
        raise CommandError(f"No account named {username}")
    await pat_service.delete_for_user(session, user.id)
    await audit_service.record(
        session,
        category="pat",
        action="pat.revoke",
        actor=CLI_ACTOR,
        target=username,
        detail="Every personal access token revoked from the command line",
    )


async def _run(args: argparse.Namespace) -> str:
    """Run the parsed command and return the text to print."""
    await migrate_database()
    try:
        if args.command == "db-upgrade":
            return "Database schema up to date"
        async with AsyncSession(engine, expire_on_commit=False) as session:
            # The CLI may run before the first startup of the application: the
            # administrator account must exist to receive its first password.
            await user_service.ensure_default_admin(session, remind=False)
            if args.command == "reset-password":
                password = await _reset_password(session, args.username)
                return (
                    f"New password for {args.username}: {password}\n"
                    "It is shown only once. The previous password no longer works."
                )
            if args.command == "create-admin":
                await _create_admin(session, args.username, args.password)
                return (
                    f"Administrator {args.username} created\n"
                    "The password must be changed at the first sign-in."
                )
            if args.command == "revoke-tokens":
                await _revoke_tokens(session, args.username)
                return f"Every personal access token of {args.username} was revoked"
        raise CommandError(f"Unknown command {args.command}")  # unreachable: argparse
    finally:
        await engine.dispose()


def _parser() -> argparse.ArgumentParser:
    """Build the argument parser of the administration CLI."""
    parser = argparse.ArgumentParser(
        prog="mailserver-ui-cli", description="Mailserver UI administration"
    )
    commands = parser.add_subparsers(dest="command", required=True)
    reset = commands.add_parser(
        "reset-password", help="Give a local account a new random password, printed once"
    )
    reset.add_argument("username")
    create = commands.add_parser(
        "create-admin", help="Create a local administrator account (password asked twice)"
    )
    create.add_argument("username")
    create.add_argument(
        "--password-stdin",
        action="store_true",
        help="Read the password from the first line of stdin instead of prompting",
    )
    revoke = commands.add_parser(
        "revoke-tokens", help="Revoke every personal access token of an account"
    )
    revoke.add_argument("username")
    commands.add_parser("db-upgrade", help="Apply the pending database migrations")
    return parser


def _read_password(args: argparse.Namespace) -> str:
    """Read the password of ``create-admin``: stdin, or a prompt asked twice."""
    if args.password_stdin:
        return sys.stdin.readline().rstrip("\r\n")
    password = getpass.getpass("Password: ")
    if getpass.getpass("Confirm password: ") != password:
        raise CommandError("The two passwords differ")
    return password


def main(argv: Sequence[str] | None = None) -> int:
    """Entry point: run the command given by ``argv`` and return the exit code."""
    args = _parser().parse_args(argv)
    logging.basicConfig(level=logging.WARNING, format="%(levelname)s %(name)s: %(message)s")
    try:
        if args.command == "create-admin":
            args.password = _read_password(args)
        output = asyncio.run(_run(args))
    except CommandError as exc:
        print(f"Error: {exc}", file=sys.stderr)
        return 1
    print(output)
    return 0


if __name__ == "__main__":
    sys.exit(main())
