# Docker Mailserver UI

![licence] ![python] ![angular] [![ci::status]][ci::github] [![docker::pulls]][docker::hub] [![documentation::badge]][documentation::web]

[licence]: https://img.shields.io/github/license/cyr-ius/mailserver-ui?label=Licence&color=blue
[python]: https://img.shields.io/badge/Python-3.12%2B-blue?logo=python
[angular]: https://img.shields.io/badge/Angular-22-blue?logo=angular
[ci::status]: https://img.shields.io/github/actions/workflow/status/cyr-ius/mailserver-ui/docker-publish.yml?logo=github
[ci::github]: https://github.com/cyr-ius/mailserver-ui/actions
[docker::pulls]: https://img.shields.io/docker/pulls/cyrius44/mailserver-ui.svg?logo=docker
[docker::hub]: https://hub.docker.com/r/cyrius44/mailserver-ui
[documentation::badge]: https://img.shields.io/badge/Documentation-Wiki-green?logo=helpdesk
[documentation::web]: https://cyr-ius.github.io/mailserver-ui/

A web interface for [docker-mailserver](https://github.com/docker-mailserver/docker-mailserver).
Single container serving an Angular SPA and a FastAPI backend, with local and
OIDC/SSO authentication.

| Layer    | Tech                                       |
| -------- | ------------------------------------------ |
| Frontend | Angular 22 (signals, zoneless, standalone) |
| Backend  | FastAPI 0.139 (async, Pydantic v2)         |
| Database | SQLite via SQLModel                        |
| UI       | Bootstrap 5.3 / Bootstrap Icons            |
| Runtimes | Python 3.15 / Node.js 18+                  |

## Features

- **Local authentication** — a default admin is seeded on first startup
  (no password until one is set with the administration CLI, which prints it once).
- **OIDC / SSO** — Keycloak, Authentik, etc. **Configured entirely from the web
  UI** (Settings → OIDC / SSO) and stored in the database. No redeploy needed to
  change the SSO configuration.
- **User management** — list local & OIDC accounts, create and delete local ones,
  deactivate any of them (a deactivated account keeps its data but can no longer
  sign in, and its sessions and tokens stop working at once), reset local
  passwords (admin only), personal access tokens issued from the profile page. The
  last active administrator can neither be deleted nor deactivated, and an OIDC
  identity can never take over a local account of the same name.
- **Audit log** — every sign-in, sign-out, account or group change, settings change,
  token operation and change to the mailserver (mailboxes, configuration, queue,
  fail2ban) is appended to an immutable trail, browsable under
  Settings → Audit log with filters on the actor, the category and the outcome.
- **Mail connector** — an SMTP server configured from the web UI (Settings → Mail
  connector), notifying on sign-in/sign-out alone or on every audit event, with a
  test button to check the configuration.
- **Mailbox management** — create, reset the password of, and delete
  docker-mailserver accounts, with per-mailbox quotas. With several domains, the
  list is grouped by domain, in collapsible sections. The
  list shows the size of each mailbox. With `MAILBOX_CONTENT_ENABLED=true`,
  administrators can also read the messages, as plain text; every access is
  audited.
- **Mailserver administration** — aliases (system & regex), relay hosts and
  exclusions, DKIM keys, DNS records, Postfix/Dovecot overrides, Sieve scripts,
  custom SpamAssassin rules and Postgrey whitelists, Rspamd overrides, Postfix
  LDAP maps, TLS certificates, access restrictions, Dovecot master accounts and
  mail queue actions.
- **Dashboard** — real mailbox disk usage (from Dovecot, not the configured
  quota), TLS certificate expiry, DKIM coverage per hosted domain, supervised
  service health, the mail queue backlog, banned IPs per jail, the spam/virus and
  delivery counters of the last 24 hours, and any contradiction between the
  mailserver's environment variables.
- **Fail2ban** — inspect jails, ban and unban IPs, read the fail2ban log.
- **Disabled features are called out** — docker-mailserver only reads a config
  file when the matching `ENABLE_*` toggle is on. Pages guarded by a toggle that
  is off (quotas, fail2ban, SpamAssassin, Postgrey, Amavis) say so, instead of
  silently saving a file nothing will ever read.
- Group-based role mapping and optional group-restricted access for OIDC users.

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

## Quick start (production)

A ready-to-use [`docker-compose.yml`](docker-compose.yml) is provided at the
root of the repository. It starts both docker-mailserver and the UI, pulling
the published image from GHCR — no local build required.

```bash
cp backend/.env.example .env   # sensible defaults
echo "DOCKER_GID=$(stat -c %g /var/run/docker.sock)" >> .env
sudo install -d -o 10001 -g 10001 -m 0750 /var/lib/mailserver-ui
docker compose up -d
```

The UI keeps its data (SQLite database, generated `SECRET_KEY`) in the host
folder `/var/lib/mailserver-ui`, which must belong to the image user
`10001:10001`. On a folder that already exists, run
`sudo chown -R 10001:10001 /var/lib/mailserver-ui` once.

The UI is available on <http://localhost:8000>. The administrator account
(`ADMIN_USERNAME`, `admin` by default) is created without a password: set it
with the administration CLI, which prints it once on your terminal:

```bash
docker compose exec mailserver-ui mailserver-ui-cli reset-password admin
```

At the first sign-in, the application asks for a new password: a password
printed on a terminal, or set by an administrator, is replaced by its owner
before anything else.

### Docker run (one-liner)

If you already have a running `docker-mailserver` container (here named
`mailserver`), you can start the UI alone:

```bash
docker run -d \
  --name mailserver-ui \
  -p 8000:8000 \
  -e MAILSERVER_CONTAINER=mailserver \
  -v /var/lib/mailserver-ui:/var/lib/mailserver-ui \
  -v /var/run/docker.sock:/var/run/docker.sock:ro \
  --group-add "$(stat -c %g /var/run/docker.sock)" \
  --restart unless-stopped \
  ghcr.io/cyr-ius/mailserver-ui:latest
```

- `-v /var/run/docker.sock:/var/run/docker.sock:ro` gives the UI the Docker
  access it needs to drive docker-mailserver through `docker exec` (see
  [How it talks to docker-mailserver](#how-it-talks-to-docker-mailserver)), but also root-equivalent control of the
  host. On a host running other containers, prefer the `docker-compose.yml`
  setup, where the UI only reaches Docker through a filtering socket proxy.
- `-e MAILSERVER_CONTAINER=mailserver` must match the name (or ID) of your
  docker-mailserver container.
- `--group-add "$(stat -c %g /var/run/docker.sock)"`: the UI runs as an
  unprivileged user (UID/GID `10001`), which needs the group owning the Docker
  socket to use it.
- `-v /var/lib/mailserver-ui:/var/lib/mailserver-ui` persists the SQLite
  database (users, settings, audit log) across restarts. Create the host folder
  first, owned by the image user:
  `sudo install -d -o 10001 -g 10001 -m 0750 /var/lib/mailserver-ui`.

The UI is then available on <http://localhost:8000>; set the administrator
password with:

```bash
docker exec -it mailserver-ui mailserver-ui-cli reset-password admin
```

The same CLI also revokes every personal access token of an account
(`revoke-tokens <username>`) and applies the database migrations
(`db-upgrade`). To create another local administrator, run
`mailserver-ui-cli create-admin <username>`: it asks for the password twice (or
reads it from the first line of stdin with `--password-stdin`), checks it against
the password policy, refuses an existing username and, like `reset-password`,
requires the owner to change it at the first sign-in.

### Upgrading from a release that ran as root

The image now runs as the unprivileged user `10001:10001`. A data volume
created by an older release belongs to root: hand it over once before starting
the new image, otherwise the database cannot be written.

```bash
sudo chown -R 10001:10001 /var/lib/mailserver-ui
```

### Moving from the `mailserver-ui` named volume

Earlier versions of the `docker-compose.yml` kept the data in a named volume.
Copy it once to the host folder before starting the new file:

```bash
docker compose down
sudo install -d -o 10001 -g 10001 -m 0750 /var/lib/mailserver-ui
docker run --rm -v <project>_mailserver-ui:/from:ro -v /var/lib/mailserver-ui:/to \
  alpine sh -c 'cp -a /from/. /to/ && chown -R 10001:10001 /to'
```

`<project>` is the Compose project name (the folder name by default):
`docker volume ls` lists the volume.

## Configuration

All settings are provided through environment variables (see
[`backend/.env.example`](backend/.env.example) for the annotated list).

### Core

| Variable               | Default                   | Description                                                                                                                                                        |
| ---------------------- | ------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `SECRET_KEY`           | _(auto-generated)_        | Signs session cookies. If unset, a random key is generated and persisted to `DATA_DIR/secret_key` on first boot. Set it explicitly when running multiple replicas. |
| `ADMIN_USERNAME`       | `admin`                   | Default admin account seeded on first boot.                                                                                                                        |
| `DATA_DIR`             | `/var/lib/mailserver-ui`  | Persistent directory for the SQLite database.                                                                                                                      |
| `DATABASE_URL`         | _(file under `DATA_DIR`)_ | SQLite connection string.                                                                                                                                          |
| `DATABASE_ECHO`        | `false`                   | Echo SQL statements to the logs (debug only).                                                                                                                      |
| `LOG_LEVEL`            | `INFO`                    | `DEBUG` \| `INFO` \| `WARNING` \| `ERROR`                                                                                                                          |
| `SWAGGER_ENABLED`      | `false`                   | Expose the Swagger UI at `/api/docs`.                                                                                                                              |
| `UPDATE_CHECK_ENABLED` | `true`                    | Let the About page look up the latest release on GitHub.                                                                                                           |

### Mailserver (`docker exec`)

Mailserver management is always on: all it needs is a reachable Docker socket.

| Variable                     | Default      | Description                                                                                                                                     |
| ---------------------------- | ------------ | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| `MAILSERVER_CONTAINER`       | `mailserver` | Name (or ID) of the docker-mailserver container.                                                                                                |
| `MAILSERVER_COMMAND_TIMEOUT` | `30`         | Timeout (s) of a single `docker exec` command.                                                                                                  |
| `MAILSERVER_LOG_LINES`       | `200`        | Trailing mail log lines returned by the log view.                                                                                               |
| `MAILSERVER_STATS_HOURS`     | `24`         | Time window covered by the dashboard statistics.                                                                                                |
| `MAILSERVER_STATS_LOG_LINES` | `20000`      | Log lines scanned to build those statistics.                                                                                                    |
| `MAILBOX_CONTENT_ENABLED`    | `false`      | Let administrators read the messages in the mailboxes (read-only, every access is audited). Private mail: enable it only if you are allowed to. |

The docker CLI (`docker`) and the config directory inside the mailserver
container (`/tmp/docker-mailserver`) are constants, not settings.

### Fail2ban

The fail2ban views follow the mailserver's own `ENABLE_FAIL2BAN` toggle: when the
container starts with it off, no daemon runs and the UI says so instead of
offering actions that would do nothing. Nothing to enable on this side.

| Variable                   | Default | Description                                     |
| -------------------------- | ------- | ----------------------------------------------- |
| `FAIL2BAN_COMMAND_TIMEOUT` | `15`    | Timeout (s) of a single fail2ban command.       |
| `FAIL2BAN_LOG_LINES`       | `200`   | Trailing fail2ban log lines returned to the UI. |

### Authentication & personal access tokens

| Variable               | Default    | Description                                                                                                                                                       |
| ---------------------- | ---------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `AUTH_COOKIE_NAME`     | `pc_token` | Name of the session cookie.                                                                                                                                       |
| `TOKEN_EXPIRE_MINUTES` | `480`      | Session lifetime in minutes (8 h).                                                                                                                                |
| `API_KEYS_ENABLED`     | `true`     | Let users issue personal access tokens from their profile. Set to `false` and the backend rejects every token, while the profile page hides the section entirely. |
| `PAT_MAX_PER_USER`     | `10`       | Upper bound on live tokens per account.                                                                                                                           |

> The auth cookie `Secure` flag is detected automatically from the request
> scheme (HTTPS), honouring `X-Forwarded-Proto` when the request comes through a
> trusted proxy. No manual `COOKIE_SECURE` toggle is needed.

A personal access token (PAT) is a single secret — `pat_` followed by 43 random
characters — shown once at creation and never again. It authenticates a REST
call as `Authorization: Bearer <token>`; the `pat_` prefix is what tells it
apart from a session JWT sent the same way. The scheme is declared in the
OpenAPI schema, so the Swagger UI's _Authorize_ dialog offers it when
`SWAGGER_ENABLED=true`.

```bash
curl -H "Authorization: Bearer pat_…" https://mail.example.com/api/mailboxes
```

> Tokens replace the API keys of earlier versions. The `api_key` table is
> dropped on the first startup that follows the upgrade — a token cannot be
> derived from the digest of an existing key — so their owners reissue a token
> from the profile page.

### Mail connector

Edited from the UI (Settings → Mail connector). A defined `SMTP_*` variable
wins over the value stored in the database: the field is shown locked, with the
name of the variable, and cannot be changed from the UI. Remove the variable to
edit the field again.

| Variable                   | Default    | Description                                                                      |
| -------------------------- | ---------- | -------------------------------------------------------------------------------- |
| `SMTP_ENABLED`             | `false`    | Master switch for the connector.                                                 |
| `SMTP_HOST`                | _(empty)_  | SMTP server.                                                                     |
| `SMTP_PORT`                | `587`      | 587 (STARTTLS), 465 (implicit TLS) or 25 (plaintext).                            |
| `SMTP_USERNAME`            | _(empty)_  | Leave empty for a server that needs no authentication.                           |
| `SMTP_PASSWORD`            | _(empty)_  | Stored in the database; never returned by the API.                               |
| `SMTP_SECURITY`            | `starttls` | `none`, `starttls` (STARTTLS, usually 587) or `tls` (implicit TLS, usually 465). |
| `SMTP_FROM`                | _(empty)_  | Sender address.                                                                  |
| `SMTP_RECIPIENTS`          | _(empty)_  | Comma-separated notification recipients.                                         |
| `SMTP_NOTIFY_AUTH_EVENTS`  | `false`    | Notify on sign-in and sign-out only.                                             |
| `SMTP_NOTIFY_AUDIT_EVENTS` | `false`    | Notify on every audit event (sign-in and sign-out included).                     |

### Audit trail

| Variable               | Default   | Description                                                                                                                                                                                                                                                                                                                               |
| ---------------------- | --------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `AUDIT_RETENTION_DAYS` | `0`       | Purge entries older than this on startup. `0` keeps them forever.                                                                                                                                                                                                                                                                         |
| `AUDIT_MAX_EVENTS`     | `0`       | Keep only the most recent entries on startup. `0` keeps them all.                                                                                                                                                                                                                                                                         |
| `AUDIT_SYSLOG_ADDRESS` | _(empty)_ | Also send each entry to syslog as one JSON line (facility `authpriv`): `udp://host:514`, `tcp://host:514`, `tls://host:6514` or a socket such as `/dev/log`. UDP and TCP travel in clear text: across an untrusted network, use `tls://` (RFC 5425, octet-counted framing; the certificate and host name are verified, TLS 1.2 or later). |
| `AUDIT_SYSLOG_CA_FILE` | _(empty)_ | CA file (PEM) that signs the certificate of a `tls://` receiver. Empty: the system trust store.                                                                                                                                                                                                                                           |

### Reverse proxy & rate limiting

| Variable                         | Default           | Description                                       |
| -------------------------------- | ----------------- | ------------------------------------------------- |
| `TRUSTED_PROXIES`                | _(empty)_         | Trusted proxy IPs/CIDRs; enables `X-Forwarded-*`. |
| `RATE_LIMIT_ENABLED`             | `true`            | Master switch for rate limiting.                  |
| `RATE_LIMIT_WINDOW_SECONDS`      | `60`              | Sliding window applied to all `/api/*` routes.    |
| `RATE_LIMIT_MAX_REQUESTS`        | `100`             | Requests per IP per window.                       |
| `RATE_LIMIT_AUTH_MAX_REQUESTS`   | `5`               | Login attempts before throttling.                 |
| `RATE_LIMIT_AUTH_WINDOW_SECONDS` | `300`             | Window for those attempts.                        |
| `RATE_LIMIT_AUTH_PATH`           | `/api/auth/login` | Path the stricter login budget applies to.        |

The counters are kept in the database, so every Uvicorn worker shares them: the
limits apply to the whole application, not to each worker. Once the login
budget is spent, the address is blocked until its window ends (`Retry-After`).

### Renamed variables

Earlier names are still read, with a deprecation warning in the log; the new
name wins when both are set.

| Earlier name                      | New name                         |
| --------------------------------- | -------------------------------- |
| `ACCESS_TOKEN_EXPIRE_MINUTES`     | `TOKEN_EXPIRE_MINUTES`           |
| `PATS_ENABLED`                    | `API_KEYS_ENABLED`               |
| `SMTP_USE_TLS=true`               | `SMTP_SECURITY=starttls`         |
| `SMTP_USE_SSL=true`               | `SMTP_SECURITY=tls`              |
| `SMTP_USE_TLS=false` (and no SSL) | `SMTP_SECURITY=none`             |
| `RATE_LIMIT_LOGIN_MAX_ATTEMPTS`   | `RATE_LIMIT_AUTH_MAX_REQUESTS`   |
| `RATE_LIMIT_LOGIN_WINDOW_SECONDS` | `RATE_LIMIT_AUTH_WINDOW_SECONDS` |
| `RATE_LIMIT_LOGIN_PATH`           | `RATE_LIMIT_AUTH_PATH`           |

### Outbound HTTP proxy

The backend's own outbound calls (OIDC discovery, JWKS and token requests, and
the update check of the About page) honour the standard proxy variables, read by
`httpx` (`trust_env`, its default, is enabled on these clients):

| Variable      | Description                                                              |
| ------------- | ------------------------------------------------------------------------ |
| `HTTP_PROXY`  | Proxy URL for `http://` destinations.                                    |
| `HTTPS_PROXY` | Proxy URL for `https://` destinations (identity provider, GitHub).       |
| `NO_PROXY`    | Comma-separated hosts that bypass the proxy (e.g. an internal OIDC IdP). |

### OIDC / SSO

OIDC is managed from **Settings → OIDC / SSO** in the UI and stored in the
database. A defined `OIDC_*` environment variable **wins over the stored
value**: the field is shown locked, with the name of the variable, and cannot be
changed from the UI. Leave a variable unset to manage its field from the
interface (issuer URL, client ID/secret, redirect URI, scopes, group mappings).

> **Upgrade note.** Earlier versions read these variables only on the first
> startup. If your deployment still defines them, they now override what was
> edited in the UI since: remove the ones you manage from the interface.

| Variable                        | Default                       |
| ------------------------------- | ----------------------------- |
| `OIDC_ENABLED`                  | `false`                       |
| `OIDC_ISSUER`                   | _(empty)_                     |
| `OIDC_CLIENT_ID`                | _(empty)_                     |
| `OIDC_CLIENT_SECRET`            | _(empty)_                     |
| `OIDC_REDIRECT_URI`             | _(empty)_                     |
| `OIDC_POST_LOGOUT_REDIRECT_URI` | _(empty)_                     |
| `OIDC_SCOPE`                    | `openid profile email groups` |
| `OIDC_ONLY`                     | `false`                       |
| `OIDC_ADMIN_GROUP_CLAIM`        | _(empty)_                     |
| `OIDC_ADMIN_GROUP`              | _(empty)_                     |
| `OIDC_MANAGER_GROUP_CLAIM`      | _(empty)_                     |
| `OIDC_MANAGER_GROUP`            | _(empty)_                     |
| `OIDC_RESTRICT_TO_GROUPS`       | `false`                       |

Members of `OIDC_ADMIN_GROUP` sign in as administrators, members of
`OIDC_MANAGER_GROUP` as mailbox managers. Anyone in neither group signs in as a
guest (dashboard only), unless `OIDC_RESTRICT_TO_GROUPS` denies them access
altogether.

## Development

### Backend (FastAPI)

```bash
uv sync --all-extras
uv run uvicorn backend.app.main:app --reload   # http://localhost:8000
```

Over plain HTTP the auth cookie is issued without the `Secure` flag
automatically, so local development works without any extra configuration.

A throwaway docker-mailserver instance for end-to-end testing is available with
`.devcontainer/scripts/mailserver-up.sh` (see
[`.devcontainer/compose.yaml`](.devcontainer/compose.yaml)).

### Frontend (Angular)

```bash
cd frontend
npm install
npm start                               # http://localhost:4200 (proxied to :8000)
```

### Building the Docker image locally

`docker-compose.yml` targets the published image, so it never rebuilds on its
own. To test packaging changes (Dockerfile, dependency bumps) before they land
on GHCR, build and run the image directly:

```bash
docker build -t mailserver-ui:dev .
docker run -d \
  --name mailserver-ui-dev \
  -p 8000:8000 \
  -e MAILSERVER_CONTAINER=mailserver \
  -v mailserver-ui-dev:/var/lib/mailserver-ui \
  -v /var/run/docker.sock:/var/run/docker.sock:ro \
  --group-add "$(stat -c %g /var/run/docker.sock)" \
  mailserver-ui:dev
```

### Linting

```bash
# Backend
uv run ruff check backend/ && uv run ruff format --check backend/
# Frontend
cd frontend && npx prettier --check "src/app/**/*.{ts,html,css}"
```

## License

MIT — see the container labels and repository for details.
