# Installation

## Quick start (production)

A ready-to-use [`docker-compose.yml`](https://github.com/cyr-ius/mailserver-ui/blob/master/docker-compose.yml)
is provided at the root of the repository. It starts both docker-mailserver and
the UI, pulling the published image from GHCR — no local build required.

```bash
cp backend/.env.example .env   # sensible defaults
echo "DOCKER_GID=$(stat -c %g /var/run/docker.sock)" >> .env
docker compose up -d
```

The UI is available on <http://localhost:8000>. The administrator account
(`ADMIN_USERNAME`, `admin` by default) is created without a password: set it
with the administration CLI, which prints it once on your terminal:

```bash
docker compose exec mailserver-ui mailserver-ui-cli reset-password admin
```

At the first sign-in, the application asks for a new password: a password
printed on a terminal, or set by an administrator, is replaced by its owner
before anything else.

## Docker run (one-liner)

If you already have a running `docker-mailserver` container (here named
`mailserver`), you can start the UI alone:

```bash
docker run -d \
  --name mailserver-ui \
  -p 8000:8000 \
  -e MAILSERVER_CONTAINER=mailserver \
  -v mailserver-ui:/var/lib/mailserver-ui \
  -v /var/run/docker.sock:/var/run/docker.sock:ro \
  --group-add "$(stat -c %g /var/run/docker.sock)" \
  --restart unless-stopped \
  ghcr.io/cyr-ius/mailserver-ui:latest
```

- `-v /var/run/docker.sock:/var/run/docker.sock:ro` gives the UI the Docker
  access it needs to drive docker-mailserver through `docker exec` (see
  [Architecture](../architecture.md)), but also root-equivalent control of the
  host. On a host running other containers, prefer the `docker-compose.yml`
  setup, where the UI only reaches Docker through a filtering socket proxy.
- `-e MAILSERVER_CONTAINER=mailserver` must match the name (or ID) of your
  docker-mailserver container.
- `--group-add "$(stat -c %g /var/run/docker.sock)"`: the UI runs as an
  unprivileged user (UID/GID `10001`), which needs the group owning the Docker
  socket to use it.
- `-v mailserver-ui:/var/lib/mailserver-ui` persists the SQLite database
  (users, settings, audit log) across restarts.

The UI is then available on <http://localhost:8000>; set the administrator
password with:

```bash
docker exec -it mailserver-ui mailserver-ui-cli reset-password admin
```

The same CLI also revokes every personal access token of an account
(`revoke-tokens <username>`) and applies the database migrations
(`db-upgrade`).

### Upgrading from a release that ran as root

The image now runs as the unprivileged user `10001:10001`. A data volume
created by an older release belongs to root: hand it over once before starting
the new image, otherwise the database cannot be written.

```bash
docker run --rm -v mailserver-ui:/data alpine chown -R 10001:10001 /data
```

## Running from source

Building from source — either the backend/frontend directly or the Docker
image itself — is a development workflow. See
[Development](../development.md) for the local run and Docker build
instructions.
