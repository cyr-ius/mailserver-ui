# Architecture

## How it talks to docker-mailserver

Everything — mailboxes, aliases, relays, DKIM, mail log, queue, fail2ban — is
driven **through the Docker socket** with `docker exec` inside the mailserver
container. Config files are read and written there directly; **no config
directory is bind-mounted** into the UI container.

This means:

- the UI needs access to the Docker API, but only to `exec` into and `restart`
  the mailserver container;
- `MAILSERVER_CONTAINER` must name the docker-mailserver container. With the
  provided `docker-compose.yml`, set it in `.env`, not in a service's
  `environment:`: the proxy builds its allowlist from it, and a name the
  proxy does not know is refused (403, every mailserver page returns 502);
- the provided `docker-compose.yml` never mounts the Docker socket into the UI:
  the UI reaches Docker through
  [`wollomatic/socket-proxy`](https://github.com/wollomatic/socket-proxy)
  (`DOCKER_HOST=tcp://docker-socket-proxy:2375`), on an internal network, with
  an allowlist limited to that container. A compromised UI cannot start a
  container, list the others or exec into them;
- set `DOCKER_GID` to the group owning `/var/run/docker.sock` on the host
  (`stat -c %g /var/run/docker.sock`) so the proxy can read the socket;
- mounting `/var/run/docker.sock` directly into the UI still works but grants
  root-equivalent control of the host (`:ro` does not restrict the API): avoid
  it on a host running other containers.

Mailbox management requires the mailserver to run with
`ACCOUNT_PROVISIONER=FILE`, because the UI edits `postfix-accounts.cf` and
`dovecot-quotas.cf`, which only the FILE provisioner reads.

The rest adapts to whatever the container was started with: DKIM keys are read
from `opendkim/keys` or from Rspamd's own directory depending on
`ENABLE_OPENDKIM` and `ENABLE_RSPAMD` (from both when both run), and any page whose feature is off (`ENABLE_QUOTAS`,
`ENABLE_FAIL2BAN`, `ENABLE_SPAMASSASSIN`, `ENABLE_POSTGREY`, `ENABLE_AMAVIS`)
warns that its file is stored but never read.

## Components

| Layer    | Tech                                       |
| -------- | ------------------------------------------ |
| Frontend | Angular 22 (signals, zoneless, standalone) |
| Backend  | FastAPI 0.139 (async, Pydantic v2)         |
| Database | SQLite via SQLModel                        |
| UI       | Bootstrap 5.3 / Bootstrap Icons            |
| Runtimes | Python 3.15 / Node.js 18+                  |

The backend and the built frontend are served from a **single container**:
FastAPI serves the compiled Angular SPA as static files alongside the `/api/*`
REST endpoints.

## Backend layout

```
backend/app/
├── routers/    # FastAPI routers (one per resource: users, mailboxes, mailserver, ...)
├── services/   # Business logic, docker exec orchestration, database access
├── models/     # SQLModel / Pydantic models
├── auth.py     # Session & token authentication
├── security.py # Password hashing, JWT
├── config.py   # Settings (environment variables)
└── main.py     # FastAPI app factory
```

## Frontend layout

```
frontend/src/app/
├── core/       # Services, guards, interceptors — one service per API resource
├── features/   # Route-level feature components (dashboard, mailboxes, users, mailserver/*, settings/*, ...)
└── shared/     # Reusable components (theme toggle, pending-actions bell, ...)
```

The Content-Security-Policy allows no inline code and no third-party script or
style: everything is served by the backend. The `<style>` elements Angular adds
carry a nonce drawn for each page (`ngCspNonce` on `<app-root>`), and so does the
start-up script of Swagger UI. A template therefore never uses a `style="..."`
attribute: use a class.

## Authentication

Two schemes are supported side by side:

- **Session cookie** — issued on local or OIDC sign-in, used by the SPA
  (`HttpOnly`, `SameSite=Lax`). State-changing requests made with it also carry
  a CSRF token: the backend hands out an `XSRF-TOKEN` cookie that Angular echoes
  in the `X-XSRF-TOKEN` header, and refuses a request whose header is missing or
  differs (double-submit cookie). The login form is checked the same way.
- **Personal access token (PAT)** — `pat_` followed by 43 random characters,
  shown once at creation, sent as `Authorization: Bearer <token>` for
  programmatic REST access. Declared in the OpenAPI schema so the Swagger UI's
  _Authorize_ dialog offers it when `SWAGGER_ENABLED=true`.

```bash
curl -H "Authorization: Bearer pat_…" https://mail.example.com/api/mailboxes
```
