# Architecture

## Comment l'interface pilote docker-mailserver

Tout (boîtes aux lettres, alias, relais, DKIM, journal de mail, file d'attente,
fail2ban) passe **par le socket Docker**, avec `docker exec` dans le conteneur
du serveur de mail. Les fichiers de configuration y sont lus et écrits
directement ; **aucun répertoire de configuration n'est monté** dans le
conteneur de l'interface.

Concrètement :

- l'interface a besoin de l'API Docker, mais seulement pour faire `exec` dans le
  conteneur du serveur de mail et le redémarrer (`restart`) ;
- `MAILSERVER_CONTAINER` doit désigner le conteneur docker-mailserver. Avec le
  `docker-compose.yml` fourni, fixez-la dans `.env`, pas dans l'`environment:`
  d'un service : le proxy en tire sa liste d'autorisations, et un nom qu'il ne
  connaît pas est refusé (403, toutes les pages du serveur de mail renvoient 502) ;
- le `docker-compose.yml` fourni ne monte jamais le socket Docker dans
  l'interface : elle joint Docker par
  [`wollomatic/socket-proxy`](https://github.com/wollomatic/socket-proxy)
  (`DOCKER_HOST=tcp://docker-socket-proxy:2375`), sur un réseau interne, avec une
  liste d'autorisations limitée à ce conteneur. Une interface compromise ne peut
  ni lancer un conteneur, ni lister les autres, ni exécuter de commande dedans ;
- donnez à `DOCKER_GID` le groupe propriétaire de `/var/run/docker.sock` sur
  l'hôte (`stat -c %g /var/run/docker.sock`) pour que le proxy puisse lire le
  socket ;
- monter `/var/run/docker.sock` directement dans l'interface fonctionne encore,
  mais donne un contrôle équivalent à root sur l'hôte (`:ro` ne restreint pas
  l'API) : à éviter sur un hôte qui fait tourner d'autres conteneurs.

La gestion des boîtes aux lettres exige que le serveur de mail tourne avec
`ACCOUNT_PROVISIONER=FILE`, car l'interface modifie `postfix-accounts.cf` et
`dovecot-quotas.cf`, que seul le provisioner FILE lit.

Le reste s'adapte aux options de démarrage du conteneur : les clés DKIM sont lues
dans `opendkim/keys` ou dans le répertoire propre à Rspamd selon `ENABLE_OPENDKIM`
et `ENABLE_RSPAMD` (dans les deux si les deux sont actifs), et toute page dont la fonctionnalité est désactivée (`ENABLE_QUOTAS`,
`ENABLE_FAIL2BAN`, `ENABLE_SPAMASSASSIN`, `ENABLE_POSTGREY`, `ENABLE_AMAVIS`)
prévient que son fichier est enregistré mais jamais lu.

## Composants

| Couche          | Technologie                                |
| --------------- | ------------------------------------------ |
| Frontend        | Angular 22 (signals, zoneless, standalone) |
| Backend         | FastAPI 0.139 (async, Pydantic v2)         |
| Base de données | SQLite via SQLModel                        |
| Interface       | Bootstrap 5.3 / Bootstrap Icons            |
| Environnements  | Python 3.15 / Node.js 18+                  |

Le backend et le frontend compilé sont servis par **un seul conteneur** : FastAPI
sert la SPA Angular compilée en fichiers statiques, à côté des points de
terminaison REST `/api/*`.

## Organisation du backend

```
backend/app/
├── routers/    # Routers FastAPI (un par ressource : users, mailboxes, mailserver, ...)
├── services/   # Logique métier, orchestration de docker exec, accès à la base
├── models/     # Modèles SQLModel / Pydantic
├── auth.py     # Authentification par session et par jeton
├── security.py # Hachage des mots de passe, JWT
├── config.py   # Paramètres (variables d'environnement)
└── main.py     # Création de l'application FastAPI
```

## Organisation du frontend

```
frontend/src/app/
├── core/       # Services, guards, intercepteurs : un service par ressource de l'API
├── features/   # Composants de page (dashboard, mailboxes, users, mailserver/*, settings/*, ...)
└── shared/     # Composants réutilisables (sélecteur de thème, cloche des actions en attente, ...)
```

La Content-Security-Policy n'autorise aucun code en ligne, ni script ni style
tiers : tout est servi par le backend. Les éléments `<style>` qu'ajoute Angular
portent un nonce tiré pour chaque page (`ngCspNonce` sur `<app-root>`), comme le
script de démarrage de Swagger UI. Un template n'utilise donc jamais d'attribut
`style="..."` : utilisez une classe.

## Authentification

Deux mécanismes coexistent :

- **Cookie de session** : délivré à la connexion locale ou OIDC, utilisé par la
  SPA (`HttpOnly`, `SameSite=Lax`). Les requêtes qui modifient l'état avec ce
  cookie portent aussi un jeton CSRF : le backend délivre un cookie `XSRF-TOKEN`
  qu'Angular renvoie dans l'en-tête `X-XSRF-TOKEN`, et refuse une requête dont
  l'en-tête manque ou diffère (double-submit cookie). Le formulaire de connexion
  est vérifié de la même façon.
- **Jeton d'accès personnel (PAT)** : `pat_` suivi de 43 caractères aléatoires,
  affiché une seule fois à sa création, envoyé en
  `Authorization: Bearer <token>` pour un accès programmatique à l'API REST.
  Déclaré dans le schéma OpenAPI : la boîte _Authorize_ de Swagger UI le propose
  quand `SWAGGER_ENABLED=true`.

```bash
curl -H "Authorization: Bearer pat_…" https://mail.example.com/api/mailboxes
```
