# Développement

## Backend (FastAPI)

```bash
uv sync --all-extras
uv run uvicorn backend.app.main:app --reload   # http://localhost:8000
```

En HTTP simple, le cookie d'authentification est délivré sans l'attribut
`Secure` automatiquement : le développement local fonctionne sans configuration
supplémentaire.

Une instance docker-mailserver jetable pour les tests de bout en bout se lance
avec `.devcontainer/scripts/mailserver-up.sh` (voir
[`.devcontainer/compose.yaml`](https://github.com/cyr-ius/mailserver-ui/blob/master/.devcontainer/compose.yaml)).

### CLI d'administration

```bash
uv run python -m backend.app.cli reset-password admin   # nouveau mot de passe aléatoire, affiché une fois
uv run python -m backend.app.cli create-admin alice      # nouvel administrateur, mot de passe demandé deux fois
uv run python -m backend.app.cli revoke-tokens alice    # révoque tous les jetons d'alice
uv run python -m backend.app.cli db-upgrade             # applique les migrations en attente
```

Dans le conteneur, les mêmes commandes s'écrivent `mailserver-ui-cli <commande>`.

### Tests

```bash
uv run pytest            # en parallèle (pytest-xdist), SQLite en mémoire, sans réseau
```

`tests/conftest.py` ignore votre `.env` et les variables de l'application
présentes dans votre shell : un test qui a besoin d'un réglage le définit
lui-même.

### Migrations de la base

Le schéma est géré par [Alembic](https://alembic.sqlalchemy.org/)
(`backend/app/migrations`). L'application applique les révisions en attente au
démarrage, un worker à la fois. Toute modification d'une table s'accompagne d'une
révision :

```bash
uv run alembic revision --autogenerate -m "Describe the change"
```

Relisez le fichier généré (SQLite exige le mode batch, déjà activé), et ne
modifiez jamais une révision publiée. `tests/test_database.py` échoue quand un
modèle et les révisions divergent.

## Frontend (Angular)

```bash
cd frontend
npm install
npm start                               # http://localhost:4200 (proxy vers :8000)
npx ng test --watch=false               # specs Vitest, accessibilité comprise
```

`src/app/accessibility.spec.ts` affiche les pages principales et échoue à la
moindre violation [axe-core](https://github.com/dequelabs/axe-core). jsdom ne
calcule pas la mise en page : le contraste des couleurs se vérifie encore à la
main dans un navigateur.

### Traductions

L'interface est en anglais et en français, sans bibliothèque d'i18n. Chaque
écran déclare ses messages dans `src/app/core/i18n/messages/<écran>.ts` avec
`defineMessages({ en: {...}, fr: {...} })`, ses clés préfixées par le nom de
l'écran ; `messages/index.ts` réunit les catalogues. Une clé utilisée dans un
template ou un composant et absente du catalogue, ou absente en français, fait
échouer la compilation.

- Template : `{{ 'relay.title' | t }}`, avec paramètres
  `{{ 'users.created' | t: { name: username } }}` (`{name}` dans le message).
- Composant : garder un `Message` dans le signal (`msg('relay.saved')`) et
  l'afficher avec `| t`, pour qu'un message déjà affiché suive un changement de
  langue. Le détail d'une erreur renvoyé par l'API s'affiche tel quel avec
  `serverDetail(detail)`.
- Signal Forms : `required(path.name, fieldMessage('users.nameRequired'))`,
  affiché avec `| tField`.
- Les titres des routes sont des clés de message (`title: 'nav.users'`).

La langue suit le navigateur à la première visite, puis le choix fait dans le
menu utilisateur ou sur la page de connexion (gardé dans le `localStorage`).

## Construire l'image Docker en local

Le `docker-compose.yml` du dépôt utilise l'image publiée
(`ghcr.io/cyr-ius/mailserver-ui:latest`) : il ne reconstruit jamais l'image de
lui-même. Pour tester un changement d'empaquetage (Dockerfile, mise à jour de
dépendances) avant sa publication sur GHCR, construisez et lancez l'image
directement :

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

## Lint

```bash
# Backend
uv run ruff check backend/ && uv run ruff format --check backend/
# Frontend
cd frontend && npx prettier --check "src/app/**/*.{ts,html,css}"
```

## Construire ce site de documentation

Ce site est construit avec [MkDocs](https://www.mkdocs.org/) et le
[thème Material](https://squidfunk.github.io/mkdocs-material/), en anglais et en
français grâce à [mkdocs-static-i18n](https://github.com/ultrabug/mkdocs-static-i18n) :
chaque page `page.md` a sa traduction `page.fr.md` à côté d'elle.

```bash
uv run --extra docs mkdocs serve   # http://localhost:8000
```

Il est construit et publié automatiquement sur GitHub Pages à chaque push sur
`master` qui touche `docs/**` ou `mkdocs.yml`.
