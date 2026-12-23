# Docker Mailserver UI

Une interface web pour [docker-mailserver](https://github.com/docker-mailserver/docker-mailserver).
Un seul conteneur sert une SPA Angular et un backend FastAPI, avec une
authentification locale et OIDC/SSO.

| Couche          | Technologie                                |
| --------------- | ------------------------------------------ |
| Frontend        | Angular 22 (signals, zoneless, standalone) |
| Backend         | FastAPI 0.139 (async, Pydantic v2)         |
| Base de données | SQLite via SQLModel                        |
| Interface       | Bootstrap 5.3 / Bootstrap Icons            |
| Environnements  | Python 3.15 / Node.js 18+                  |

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

Voir [Architecture](architecture.md) pour la vue d'ensemble,
[Installation](getting-started/installation.md) pour démarrer, et
[Fonctionnalités](features.md) pour le tour de ce que fait l'interface.

## Licence

MIT : voir le [dépôt](https://github.com/cyr-ius/mailserver-ui) pour le détail.
