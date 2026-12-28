# Configuration

All settings are provided through environment variables (see
[`backend/.env.example`](https://github.com/cyr-ius/mailserver-ui/blob/master/backend/.env.example)
for the annotated list).

## Core

| Variable               | Default                   | Description                                                                                                                                                                                                                          |
| ---------------------- | ------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `SECRET_KEY`           | _(auto-generated)_        | Signs session cookies. If unset, a random key is generated and persisted to `DATA_DIR/secret_key` on first boot. Startup stops when the key can be neither read nor written there. Set it explicitly when running multiple replicas. |
| `ADMIN_USERNAME`       | `admin`                   | Default admin account seeded on first boot.                                                                                                                                                                                          |
| `DATA_DIR`             | `/var/lib/mailserver-ui`  | Persistent directory for the SQLite database.                                                                                                                                                                                        |
| `SECRET_KEY_FILE`      | `DATA_DIR/secret_key`     | File holding the generated `SECRET_KEY` (created `0600`, once, even with several workers).                                                                                                                                           |
| `DATABASE_URL`         | _(file under `DATA_DIR`)_ | SQLite connection string.                                                                                                                                                                                                            |
| `DATABASE_ECHO`        | `false`                   | Echo SQL statements to the logs (debug only).                                                                                                                                                                                        |
| `LOG_LEVEL`            | `INFO`                    | `DEBUG` \| `INFO` \| `WARNING` \| `ERROR`                                                                                                                                                                                            |
| `SWAGGER_ENABLED`      | `false`                   | Expose the Swagger UI at `/api/docs`.                                                                                                                                                                                                |
| `UPDATE_CHECK_ENABLED` | `true`                    | Let the About page look up the latest release on GitHub.                                                                                                                                                                             |
| `APP_VERSION`          | _(set by the image)_      | Version shown by the API and the About page. Set at build time; do not override.                                                                                                                                                     |

## Mailserver (`docker exec`)

Mailserver management is always on: all it needs is a reachable Docker socket.

| Variable                     | Default      | Description                                                                                                                                     |
| ---------------------------- | ------------ | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| `MAILSERVER_CONTAINER`       | `mailserver` | Name (or ID) of the docker-mailserver container.                                                                                                |
| `MAILSERVER_COMMAND_TIMEOUT` | `30`         | Timeout (s) of a single `docker exec` command.                                                                                                  |
| `MAILSERVER_RESTART_TIMEOUT` | `120`        | Timeout (s) of a `docker restart` of the mailserver.                                                                                            |
| `MAILSERVER_LOG_LINES`       | `200`        | Trailing mail log lines returned by the log view.                                                                                               |
| `MAILSERVER_STATS_HOURS`     | `24`         | Time window covered by the dashboard statistics.                                                                                                |
| `MAILSERVER_STATS_LOG_LINES` | `20000`      | Log lines scanned to build those statistics.                                                                                                    |
| `MAILBOX_CONTENT_ENABLED`    | `false`      | Let administrators read the messages in the mailboxes (read-only, every access is audited). Private mail: enable it only if you are allowed to. |

The docker CLI (`docker`) and the config directory inside the mailserver
container (`/tmp/docker-mailserver`) are constants, not settings.

`docker-compose.yml` also reads `DOCKER_GID` (default `999`): the group owning
`/var/run/docker.sock` on the host, given to the Docker socket proxy so that it
can reach the socket. It is a Compose variable, not an application setting:
set it with `echo "DOCKER_GID=$(stat -c %g /var/run/docker.sock)" >> .env`.

With that file, `MAILSERVER_CONTAINER` is read by Compose too: the proxy only
allows exec into and restart of the container it names. Set it in `.env`
(`echo "MAILSERVER_CONTAINER=mail" >> .env`), never in the `environment:` of
`mailserver-ui` alone: the proxy would keep allowing `mailserver`, refuse the
UI's requests (`blocked request ... path not allowed` in its log) and every
mailserver page would return 502. Recreate both services after a change.

## Fail2ban

The fail2ban views follow the mailserver's own `ENABLE_FAIL2BAN` toggle: when
the container starts with it off, no daemon runs and the UI says so instead of
offering actions that would do nothing. Nothing to enable on this side.

| Variable                   | Default | Description                                     |
| -------------------------- | ------- | ----------------------------------------------- |
| `FAIL2BAN_COMMAND_TIMEOUT` | `15`    | Timeout (s) of a single fail2ban command.       |
| `FAIL2BAN_LOG_LINES`       | `200`   | Trailing fail2ban log lines returned to the UI. |

## Authentication & personal access tokens

| Variable               | Default    | Description                                                                                                                                                       |
| ---------------------- | ---------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `AUTH_COOKIE_NAME`     | `pc_token` | Name of the session cookie.                                                                                                                                       |
| `TOKEN_EXPIRE_MINUTES` | `480`      | Session lifetime in minutes (8 h).                                                                                                                                |
| `API_KEYS_ENABLED`     | `true`     | Let users issue personal access tokens from their profile. Set to `false` and the backend rejects every token, while the profile page hides the section entirely. |
| `PAT_MAX_PER_USER`     | `10`       | Upper bound on live tokens per account.                                                                                                                           |

**Note:** the auth cookie `Secure` flag is detected automatically from the
request scheme (HTTPS), honouring `X-Forwarded-Proto` when the request comes
through a trusted proxy. No manual `COOKIE_SECURE` toggle is needed.

A personal access token (PAT) is a single secret — `pat_` followed by 43 random
characters — shown once at creation and never again. It authenticates a REST
call as `Authorization: Bearer <token>`; the `pat_` prefix is what tells it
apart from a session JWT sent the same way. The scheme is declared in the
OpenAPI schema, so the Swagger UI's _Authorize_ dialog offers it when
`SWAGGER_ENABLED=true`.

```bash
curl -H "Authorization: Bearer pat_…" https://mail.example.com/api/mailboxes
```

**Note:** tokens replace the API keys of earlier versions. The `api_key` table
is dropped on the first startup that follows the upgrade — a token cannot be
derived from the digest of an existing key — so their owners reissue a token
from the profile page.

## Mail connector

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

## Audit trail

| Variable               | Default   | Description                                                                                                                                                                                                                                                                                                                               |
| ---------------------- | --------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `AUDIT_RETENTION_DAYS` | `0`       | Purge entries older than this on startup. `0` keeps them forever.                                                                                                                                                                                                                                                                         |
| `AUDIT_MAX_EVENTS`     | `0`       | Keep only the most recent entries on startup. `0` keeps them all.                                                                                                                                                                                                                                                                         |
| `AUDIT_SYSLOG_ADDRESS` | _(empty)_ | Also send each entry to syslog as one JSON line (facility `authpriv`): `udp://host:514`, `tcp://host:514`, `tls://host:6514` or a socket such as `/dev/log`. UDP and TCP travel in clear text: across an untrusted network, use `tls://` (RFC 5425, octet-counted framing; the certificate and host name are verified, TLS 1.2 or later). |
| `AUDIT_SYSLOG_CA_FILE` | _(empty)_ | CA file (PEM) that signs the certificate of a `tls://` receiver. Empty: the system trust store.                                                                                                                                                                                                                                           |

## Reverse proxy & rate limiting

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

## Outbound HTTP proxy

The backend's own outbound calls (OIDC discovery, JWKS and token requests, and
the update check of the About page) honour the standard proxy variables, read by
`httpx` (`trust_env`, its default, is enabled on these clients):

| Variable      | Description                                                              |
| ------------- | ------------------------------------------------------------------------ |
| `HTTP_PROXY`  | Proxy URL for `http://` destinations.                                    |
| `HTTPS_PROXY` | Proxy URL for `https://` destinations (identity provider, GitHub).       |
| `NO_PROXY`    | Comma-separated hosts that bypass the proxy (e.g. an internal OIDC IdP). |

## Renamed variables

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

## OIDC / SSO

OIDC is managed from **Settings → OIDC / SSO** in the UI and stored in the
database. A defined `OIDC_*` environment variable **wins over the stored
value**: the field is shown locked, with the name of the variable, and cannot be
changed from the UI. Leave a variable unset to manage its field from the
interface (issuer URL, client ID/secret, redirect URI, scopes, group mappings).

> **Upgrade note.** Earlier versions read these variables only on the first
> startup. If your deployment still defines them, they now override what was
> edited in the UI since: remove the ones you manage from the interface.

The flow is always the **authorization code flow with PKCE** (`S256`); the
`state` is checked, and the ID token must be signed by a key of the provider's
JWKS and carry the expected `nonce`, issuer and audience. An OIDC account is bound to
the `iss` and `sub` claims of its ID token, never to its username or email: an
account created by an older release is bound at its next sign-in. A username
already bound to another identity, or held by a local account, is refused.
`OIDC_RESPONSE_TYPE` is no longer read (a warning is logged when it is set).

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
