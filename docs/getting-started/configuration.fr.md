# Configuration

Tous les réglages passent par des variables d'environnement (voir
[`backend/.env.example`](https://github.com/cyr-ius/mailserver-ui/blob/master/backend/.env.example)
pour la liste commentée).

## Général

| Variable               | Défaut                      | Description                                                                                                                                                                                                                                        |
| ---------------------- | --------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `SECRET_KEY`           | _(générée)_                 | Signe les cookies de session. Absente, une clé aléatoire est générée au premier démarrage et conservée dans `DATA_DIR/secret_key`. Le démarrage s'arrête si la clé ne peut être ni lue ni écrite. Définissez-la si vous lancez plusieurs réplicas. |
| `ADMIN_USERNAME`       | `admin`                     | Compte administrateur créé au premier démarrage.                                                                                                                                                                                                   |
| `DATA_DIR`             | `/var/lib/mailserver-ui`    | Répertoire persistant de la base SQLite.                                                                                                                                                                                                           |
| `SECRET_KEY_FILE`      | `DATA_DIR/secret_key`       | Fichier de la `SECRET_KEY` générée (créé en `0600`, une seule fois, même avec plusieurs workers).                                                                                                                                                  |
| `DATABASE_URL`         | _(fichier sous `DATA_DIR`)_ | Chaîne de connexion SQLite.                                                                                                                                                                                                                        |
| `DATABASE_ECHO`        | `false`                     | Écrit les requêtes SQL dans les journaux (débogage uniquement).                                                                                                                                                                                    |
| `LOG_LEVEL`            | `INFO`                      | `DEBUG` \| `INFO` \| `WARNING` \| `ERROR`                                                                                                                                                                                                          |
| `SWAGGER_ENABLED`      | `false`                     | Expose Swagger UI sur `/api/docs`.                                                                                                                                                                                                                 |
| `UPDATE_CHECK_ENABLED` | `true`                      | Permet à la page À propos de chercher la dernière version sur GitHub.                                                                                                                                                                              |
| `APP_VERSION`          | _(fixée par l'image)_       | Version affichée par l'API et la page À propos. Fixée à la construction de l'image ; ne pas la modifier.                                                                                                                                           |

## Serveur de mail (`docker exec`)

La gestion du serveur de mail est toujours active : il lui suffit d'un socket
Docker joignable.

| Variable                     | Défaut       | Description                                                                                                                                                            |
| ---------------------------- | ------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `MAILSERVER_CONTAINER`       | `mailserver` | Nom (ou ID) du conteneur docker-mailserver.                                                                                                                            |
| `MAILSERVER_COMMAND_TIMEOUT` | `30`         | Délai maximal (s) d'une commande `docker exec`.                                                                                                                        |
| `MAILSERVER_RESTART_TIMEOUT` | `120`        | Délai maximal (s) d'un `docker restart` du serveur de mail.                                                                                                            |
| `MAILSERVER_LOG_LINES`       | `200`        | Dernières lignes du journal de mail renvoyées à l'interface.                                                                                                           |
| `MAILSERVER_STATS_HOURS`     | `24`         | Fenêtre de temps des statistiques du tableau de bord.                                                                                                                  |
| `MAILSERVER_STATS_LOG_LINES` | `20000`      | Lignes de journal lues pour établir ces statistiques.                                                                                                                  |
| `MAILBOX_CONTENT_ENABLED`    | `false`      | Autorise les administrateurs à lire les messages des boîtes (lecture seule, chaque accès est audité). Correspondance privée : à n'activer que si vous y êtes autorisé. |

Le client docker (`docker`) et le répertoire de configuration dans le conteneur
du serveur de mail (`/tmp/docker-mailserver`) sont des constantes, pas des
réglages.

`docker-compose.yml` lit aussi `DOCKER_GID` (défaut `999`) : le groupe
propriétaire de `/var/run/docker.sock` sur l'hôte, donné au proxy du socket
Docker pour qu'il puisse l'atteindre. C'est une variable de Compose, pas un
réglage de l'application : fixez-la avec
`echo "DOCKER_GID=$(stat -c %g /var/run/docker.sock)" >> .env`.

Avec ce fichier, Compose lit aussi `MAILSERVER_CONTAINER` : le proxy n'autorise
`exec` et `restart` que sur le conteneur qu'elle désigne. Fixez-la dans `.env`
(`echo "MAILSERVER_CONTAINER=mail" >> .env`), jamais dans l'`environment:` du
seul `mailserver-ui` : le proxy continuerait d'autoriser `mailserver`,
refuserait les requêtes de l'interface (`blocked request ... path not allowed`
dans son journal) et toutes les pages du serveur de mail renverraient 502.
Recréez les deux services après un changement.

## Fail2ban

Les vues fail2ban suivent l'option `ENABLE_FAIL2BAN` du serveur de mail : si le
conteneur démarre sans elle, aucun démon ne tourne et l'interface l'indique au
lieu de proposer des actions sans effet. Rien à activer de ce côté.

| Variable                   | Défaut | Description                                                   |
| -------------------------- | ------ | ------------------------------------------------------------- |
| `FAIL2BAN_COMMAND_TIMEOUT` | `15`   | Délai maximal (s) d'une commande fail2ban.                    |
| `FAIL2BAN_LOG_LINES`       | `200`  | Dernières lignes du journal fail2ban renvoyées à l'interface. |

## Authentification et jetons d'accès personnels

| Variable               | Défaut     | Description                                                                                                                                                                    |
| ---------------------- | ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `AUTH_COOKIE_NAME`     | `pc_token` | Nom du cookie de session.                                                                                                                                                      |
| `TOKEN_EXPIRE_MINUTES` | `480`      | Durée de vie d'une session en minutes (8 h).                                                                                                                                   |
| `API_KEYS_ENABLED`     | `true`     | Permet aux utilisateurs de créer des jetons d'accès personnels depuis leur profil. À `false`, le backend refuse tout jeton et la page de profil masque entièrement la section. |
| `PAT_MAX_PER_USER`     | `10`       | Nombre maximal de jetons valides par compte.                                                                                                                                   |

**Remarque :** l'attribut `Secure` du cookie d'authentification est déduit du
protocole de la requête (HTTPS), en tenant compte de `X-Forwarded-Proto` quand la
requête passe par un proxy de confiance. Aucune option `COOKIE_SECURE` n'est
nécessaire.

Un jeton d'accès personnel (PAT) est un secret unique (`pat_` suivi de 43
caractères aléatoires) affiché une fois à sa création, puis plus jamais. Il
authentifie un appel REST sous la forme `Authorization: Bearer <token>` ; le
préfixe `pat_` le distingue d'un JWT de session envoyé de la même façon. Le
mécanisme est déclaré dans le schéma OpenAPI : la boîte _Authorize_ de Swagger UI
le propose quand `SWAGGER_ENABLED=true`.

```bash
curl -H "Authorization: Bearer pat_…" https://mail.example.com/api/mailboxes
```

**Remarque :** les jetons remplacent les clés d'API des versions antérieures. La
table `api_key` est supprimée au premier démarrage qui suit la mise à jour (un
jeton ne peut pas être dérivé de l'empreinte d'une clé existante) : leurs
propriétaires recréent un jeton depuis la page de profil.

## Connecteur mail

Modifié depuis l'interface (Paramètres → Connecteur mail). Une variable
`SMTP_*` définie l'emporte sur la valeur enregistrée en base : le champ s'affiche
verrouillé, avec le nom de la variable, et ne peut pas être modifié depuis
l'interface. Retirez la variable pour pouvoir à nouveau modifier le champ.

| Variable                   | Défaut     | Description                                                                             |
| -------------------------- | ---------- | --------------------------------------------------------------------------------------- |
| `SMTP_ENABLED`             | `false`    | Interrupteur général du connecteur.                                                     |
| `SMTP_HOST`                | _(vide)_   | Serveur SMTP.                                                                           |
| `SMTP_PORT`                | `587`      | 587 (STARTTLS), 465 (TLS implicite) ou 25 (en clair).                                   |
| `SMTP_USERNAME`            | _(vide)_   | À laisser vide pour un serveur sans authentification.                                   |
| `SMTP_PASSWORD`            | _(vide)_   | Enregistré en base ; jamais renvoyé par l'API.                                          |
| `SMTP_SECURITY`            | `starttls` | `none`, `starttls` (STARTTLS, en général 587) ou `tls` (TLS implicite, en général 465). |
| `SMTP_FROM`                | _(vide)_   | Adresse de l'expéditeur.                                                                |
| `SMTP_RECIPIENTS`          | _(vide)_   | Destinataires des notifications, séparés par des virgules.                              |
| `SMTP_NOTIFY_AUTH_EVENTS`  | `false`    | Notifie uniquement les connexions et déconnexions.                                      |
| `SMTP_NOTIFY_AUDIT_EVENTS` | `false`    | Notifie chaque événement d'audit (connexions et déconnexions comprises).                |

## Journal d'audit

| Variable               | Défaut   | Description                                                                                                                                                                                                                                                                                                                                            |
| ---------------------- | -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `AUDIT_RETENTION_DAYS` | `0`      | Supprime au démarrage les entrées plus anciennes. `0` les conserve toujours.                                                                                                                                                                                                                                                                           |
| `AUDIT_MAX_EVENTS`     | `0`      | Ne garde au démarrage que les entrées les plus récentes. `0` les garde toutes.                                                                                                                                                                                                                                                                         |
| `AUDIT_SYSLOG_ADDRESS` | _(vide)_ | Envoie aussi chaque entrée à syslog, en une ligne JSON (facility `authpriv`) : `udp://hote:514`, `tcp://hote:514`, `tls://hote:6514` ou un socket comme `/dev/log`. UDP et TCP circulent en clair : sur un réseau non maîtrisé, utilisez `tls://` (RFC 5425, trames préfixées par leur longueur ; certificat et nom d'hôte vérifiés, TLS 1.2 minimum). |
| `AUDIT_SYSLOG_CA_FILE` | _(vide)_ | Fichier CA (PEM) qui signe le certificat d'un récepteur `tls://`. Vide : le magasin de confiance du système.                                                                                                                                                                                                                                           |

## Reverse proxy et limitation de débit

| Variable                         | Défaut            | Description                                                   |
| -------------------------------- | ----------------- | ------------------------------------------------------------- |
| `TRUSTED_PROXIES`                | _(vide)_          | IP/CIDR des proxies de confiance ; active `X-Forwarded-*`.    |
| `RATE_LIMIT_ENABLED`             | `true`            | Interrupteur général de la limitation de débit.               |
| `RATE_LIMIT_WINDOW_SECONDS`      | `60`              | Fenêtre glissante appliquée à toutes les routes `/api/*`.     |
| `RATE_LIMIT_MAX_REQUESTS`        | `100`             | Requêtes par IP et par fenêtre.                               |
| `RATE_LIMIT_AUTH_MAX_REQUESTS`   | `5`               | Tentatives de connexion avant blocage.                        |
| `RATE_LIMIT_AUTH_WINDOW_SECONDS` | `300`             | Fenêtre de ces tentatives.                                    |
| `RATE_LIMIT_AUTH_PATH`           | `/api/auth/login` | Chemin auquel s'applique la limite plus stricte de connexion. |

Les compteurs sont conservés en base : tous les workers Uvicorn les partagent, et
les limites s'appliquent à l'application entière, pas à chaque worker. Une fois
le budget de connexion épuisé, l'adresse est bloquée jusqu'à la fin de sa fenêtre
(`Retry-After`).

## Proxy HTTP sortant

Les appels sortants du backend (découverte OIDC, JWKS et requêtes de jeton, et
la vérification de mise à jour de la page À propos) respectent les variables de
proxy standard, lues par `httpx` (`trust_env`, activé par défaut, l'est sur ces
clients) :

| Variable      | Description                                                                     |
| ------------- | ------------------------------------------------------------------------------- |
| `HTTP_PROXY`  | URL du proxy pour les destinations `http://`.                                   |
| `HTTPS_PROXY` | URL du proxy pour les destinations `https://` (fournisseur d'identité, GitHub). |
| `NO_PROXY`    | Hôtes séparés par des virgules qui contournent le proxy (ex. un IdP interne).   |

## Variables renommées

Les anciens noms sont encore lus, avec un avertissement de dépréciation dans le
journal ; le nouveau nom l'emporte quand les deux sont définis.

| Ancien nom                          | Nouveau nom                      |
| ----------------------------------- | -------------------------------- |
| `ACCESS_TOKEN_EXPIRE_MINUTES`       | `TOKEN_EXPIRE_MINUTES`           |
| `PATS_ENABLED`                      | `API_KEYS_ENABLED`               |
| `SMTP_USE_TLS=true`                 | `SMTP_SECURITY=starttls`         |
| `SMTP_USE_SSL=true`                 | `SMTP_SECURITY=tls`              |
| `SMTP_USE_TLS=false` (et pas d'SSL) | `SMTP_SECURITY=none`             |
| `RATE_LIMIT_LOGIN_MAX_ATTEMPTS`     | `RATE_LIMIT_AUTH_MAX_REQUESTS`   |
| `RATE_LIMIT_LOGIN_WINDOW_SECONDS`   | `RATE_LIMIT_AUTH_WINDOW_SECONDS` |
| `RATE_LIMIT_LOGIN_PATH`             | `RATE_LIMIT_AUTH_PATH`           |

## OIDC / SSO

OIDC se gère dans l'interface, sous **Paramètres → OIDC / SSO**, et s'enregistre
en base. Une variable d'environnement `OIDC_*` définie **l'emporte sur la
valeur enregistrée** : le champ s'affiche verrouillé, avec le nom de la variable,
et ne peut pas être modifié depuis l'interface. Laissez une variable non définie
pour régler son champ dans l'interface (URL de l'émetteur, identifiant et secret
client, URI de redirection, scopes, attribution des groupes).

> **Mise à jour.** Les versions précédentes ne lisaient ces variables qu'au
> premier démarrage. Si votre déploiement les définit encore, elles remplacent
> désormais ce qui a été modifié depuis dans l'interface : retirez celles que
> vous gérez depuis l'interface.

Le flux est toujours le **flux authorization code avec PKCE** (`S256`) ; le
`state` est vérifié, et l'ID token doit être signé par une clé du JWKS du
fournisseur et porter le `nonce`, l'émetteur et l'audience attendus. Un compte OIDC est lié aux
claims `iss` et `sub` de son ID token, jamais à son nom d'utilisateur ni à son
email : un compte créé par une version antérieure est lié à sa prochaine
connexion. Un nom déjà lié à une autre identité, ou porté par un compte local,
est refusé. `OIDC_RESPONSE_TYPE` n'est plus lue (un avertissement est journalisé
si elle est définie).

| Variable                        | Défaut                        |
| ------------------------------- | ----------------------------- |
| `OIDC_ENABLED`                  | `false`                       |
| `OIDC_ISSUER`                   | _(vide)_                      |
| `OIDC_CLIENT_ID`                | _(vide)_                      |
| `OIDC_CLIENT_SECRET`            | _(vide)_                      |
| `OIDC_REDIRECT_URI`             | _(vide)_                      |
| `OIDC_POST_LOGOUT_REDIRECT_URI` | _(vide)_                      |
| `OIDC_SCOPE`                    | `openid profile email groups` |
| `OIDC_ONLY`                     | `false`                       |
| `OIDC_ADMIN_GROUP_CLAIM`        | _(vide)_                      |
| `OIDC_ADMIN_GROUP`              | _(vide)_                      |
| `OIDC_MANAGER_GROUP_CLAIM`      | _(vide)_                      |
| `OIDC_MANAGER_GROUP`            | _(vide)_                      |
| `OIDC_RESTRICT_TO_GROUPS`       | `false`                       |

Les membres de `OIDC_ADMIN_GROUP` se connectent en administrateurs, ceux de
`OIDC_MANAGER_GROUP` en gestionnaires de boîtes aux lettres. Les autres se
connectent en invités (tableau de bord uniquement), sauf si
`OIDC_RESTRICT_TO_GROUPS` leur refuse tout accès.
