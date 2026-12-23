# Docker Mailserver UI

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

See [Architecture](architecture.md) for the full picture, [Installation](getting-started/installation.md)
to get running, and [Features](features.md) for the tour of what the UI can do.

## License

MIT — see the [repository](https://github.com/cyr-ius/mailserver-ui) for details.
