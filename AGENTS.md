# AGENTS.md

Instructions for AI agents operating in this repository.

## Project

- Project name for the `security-review` MCP server: `mailserver-ui`.
- Always use this name in `save_security_report`.

## Session start

At the start of every session, before answering the first message
(even a question), call `get_development_standards` with the technology
`agents` on the `security-review` MCP server and apply it.

## Purpose

This document defines the rules and workflow that AI agents must follow when analyzing, modifying, testing, or deploying this repository.

The objective is to:

- quickly understand the project structure;
- prepare a consistent local development environment;
- apply the required development standards;
- run the appropriate validation checks;
- avoid common dependency and implementation mistakes.

## Agent behavior

Before making any change, AI agents **must**:

1. Read and understand the relevant source files.
2. Identify existing architectural patterns and conventions.
3. Get the development standards of the technologies you touch from the `security-review`
   MCP server (see [Before writing code](#before-writing-code)) and apply them.
4. Make the smallest possible change required.
5. Run the appropriate verification commands.
6. Clearly report performed changes and validation results.

AI agents **must not**:

- introduce new dependencies without justification;
- replace existing technologies or patterns without approval;
- manually modify generated files;
- ignore existing conventions;
- bypass failing validation checks;
- create duplicated implementations when an existing component can be extended.

## Security invariants

Each invariant is tested once, next to the module that guarantees it. A change
that breaks one must not weaken its test: fix the change.

| Invariant                                                                                                                                      | Test                               |
| ---------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------- |
| Every API route outside the public list rejects an anonymous caller (401).                                                                     | `tests/test_depends.py`            |
| Admin routes reject guests and mailbox managers, manager routes reject guests (403).                                                           | `tests/test_depends.py`            |
| Token management refuses personal access tokens: a stolen PAT cannot mint or revoke tokens.                                                    | `tests/test_depends.py`            |
| A deactivated account loses its sessions at once.                                                                                              | `tests/test_depends.py`            |
| A password change ends every other session of the account.                                                                                     | `tests/test_depends.py`            |
| A failed login does not tell whether the account exists or is deactivated.                                                                     | `tests/test_auth.py`               |
| A session token is accepted only when signed with `SECRET_KEY` in HS256 and not expired.                                                       | `tests/test_auth.py`               |
| The session cookie is `HttpOnly`.                                                                                                              | `tests/test_auth.py`               |
| State-changing requests with the session cookie, and the login, require the CSRF header.                                                       | `tests/test_security.py`           |
| The Content-Security-Policy allows no inline code: inline elements carry a per-response nonce.                                                 | `tests/test_security.py`           |
| Rate limits, login block included, are shared by every worker and per client address.                                                          | `tests/test_security.py`           |
| `X-Forwarded-*` headers are honoured only when the direct peer is in `TRUSTED_PROXIES`.                                                        | `tests/test_client_ip.py`          |
| Secrets (`SECRET_KEY`, OIDC client secret, SMTP password, `DATABASE_URL`) never show in a repr or a log.                                       | `tests/test_config.py`             |
| A generated `SECRET_KEY` is written once, `0600`, and shared by the workers; startup stops if it cannot be stored.                             | `tests/test_config.py`             |
| OIDC sign-in sends a PKCE `S256` challenge and accepts an ID token only signed by a provider key, with its nonce, issuer, audience and expiry. | `tests/test_oidc.py`               |
| An OIDC account is bound to its (issuer, `sub`) pair: another identity or a local account's name is refused.                                   | `tests/test_user_service.py`       |
| An OIDC sign-in never removes the role of the last active administrator.                                                                       | `tests/test_user_service.py`       |
| A group change never removes the last active administrator.                                                                                    | `tests/test_group_service.py`      |
| A password set by someone else (CLI, administrator) must be changed before any other API call.                                                 | `tests/test_depends.py`            |
| An unexpected error returns a neutral message; its trace stays in the server log.                                                              | `tests/test_exceptions.py`         |
| Every new password meets the policy (12 characters, four character classes).                                                                   | `tests/test_password_policy.py`    |
| Every state-changing route is recorded in the audit trail, without any secret.                                                                 | `tests/test_routers.py`            |
| A value cannot forge another line of a mailserver configuration file.                                                                          | `tests/test_mailserver_service.py` |
| The initial administrator password is never generated at startup nor logged; only the CLI sets it.                                             | `tests/test_cli.py`                |
| Mailbox messages are served only when `MAILBOX_CONTENT_ENABLED` is set, to administrators, and each access is audited.                         | `tests/test_mailboxes.py`          |
| Services do not depend on FastAPI.                                                                                                             | `tests/test_audit_service.py`      |
| An async route never calls a blocking service on the event loop.                                                                               | `tests/test_routers.py`            |
| The Alembic revisions build exactly the schema of the models.                                                                                  | `tests/test_database.py`           |
| The password of `DATABASE_URL` never shows in a log.                                                                                           | `tests/test_database.py`           |

Run them with `uv run pytest`.

## Before writing code

- Call `get_development_standards` with the files you are going to change
  (or the technologies of the change).
- Apply these standards. Report any deviation with its reason.
- Do not copy the standards here: the server provides them up to date.
- In case of conflict with the standards of the server, this file wins.
