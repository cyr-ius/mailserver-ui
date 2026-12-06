# Development

## Backend (FastAPI)

```bash
uv sync --all-extras
uv run uvicorn backend.app.main:app --reload   # http://localhost:8000
```

Over plain HTTP the auth cookie is issued without the `Secure` flag
automatically, so local development works without any extra configuration.

A throwaway docker-mailserver instance for end-to-end testing is available with
`.devcontainer/scripts/mailserver-up.sh` (see
[`.devcontainer/compose.yaml`](https://github.com/cyr-ius/mailserver-ui/blob/master/.devcontainer/compose.yaml)).

### Administration CLI

```bash
uv run python -m backend.app.cli reset-password admin   # new random password, printed once
uv run python -m backend.app.cli revoke-tokens alice    # revoke every token of alice
uv run python -m backend.app.cli db-upgrade             # apply the pending migrations
```

In the container the same commands are `mailserver-ui-cli <command>`.

### Tests

```bash
uv run pytest            # in parallel (pytest-xdist), in-memory SQLite, no network
```

`tests/conftest.py` ignores your `.env` and the application variables of your
shell: a test that needs a setting defines it itself.

### Database migrations

The schema is managed by [Alembic](https://alembic.sqlalchemy.org/)
(`backend/app/migrations`). The application applies the pending revisions on
startup, one worker at a time. Every change to a table comes with a revision:

```bash
uv run alembic revision --autogenerate -m "Describe the change"
```

Review the generated file (SQLite needs batch mode, already enabled), and never
edit a revision that has been released. `tests/test_database.py` fails when a
model and the revisions disagree.

## Frontend (Angular)

```bash
cd frontend
npm install
npm start                               # http://localhost:4200 (proxied to :8000)
npx ng test --watch=false               # Vitest specs, accessibility included
```

`src/app/accessibility.spec.ts` renders the main pages and fails on any
[axe-core](https://github.com/dequelabs/axe-core) violation. jsdom computes no
layout, so colour contrast is still checked by hand in a browser.

## Building the Docker image locally

The repository's `docker-compose.yml` targets the published image
(`ghcr.io/cyr-ius/mailserver-ui:latest`), so it never rebuilds on its own. To
test packaging changes (Dockerfile, dependency bumps) before they land on
GHCR, build and run the image directly:

```bash
docker build -t mailserver-ui:dev .
docker run -d \
  --name mailserver-ui-dev \
  -p 8000:8000 \
  -e MAILSERVER_CONTAINER=mailserver \
  -v mailserver-ui-dev:/var/lib/mailserver-ui \
  -v /var/run/docker.sock:/var/run/docker.sock:ro \
  mailserver-ui:dev
```

## Linting

```bash
# Backend
uv run ruff check backend/ && uv run ruff format --check backend/
# Frontend
cd frontend && npx prettier --check "src/app/**/*.{ts,html,css}"
```

## Building this documentation site

This site is built with [MkDocs](https://www.mkdocs.org/) and the
[Material theme](https://squidfunk.github.io/mkdocs-material/), in English and
French with [mkdocs-static-i18n](https://github.com/ultrabug/mkdocs-static-i18n):
each `page.md` has its translation `page.fr.md` next to it.

```bash
uv run --extra docs mkdocs serve   # http://localhost:8000
```

It is automatically built and published to GitHub Pages on every push to
`master` that touches `docs/**` or `mkdocs.yml`.
