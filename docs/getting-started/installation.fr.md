# Installation

## Démarrage rapide (production)

Un [`docker-compose.yml`](https://github.com/cyr-ius/mailserver-ui/blob/master/docker-compose.yml)
prêt à l'emploi est fourni à la racine du dépôt. Il démarre docker-mailserver et
l'interface, avec l'image publiée sur GHCR : aucune compilation locale n'est
nécessaire.

```bash
cp backend/.env.example .env   # valeurs par défaut raisonnables
echo "DOCKER_GID=$(stat -c %g /var/run/docker.sock)" >> .env
docker compose up -d
```

L'interface est disponible sur <http://localhost:8000>. Le compte administrateur
(`ADMIN_USERNAME`, `admin` par défaut) est créé sans mot de passe : définissez-le
avec la CLI d'administration, qui l'affiche une seule fois dans votre terminal :

```bash
docker compose exec mailserver-ui mailserver-ui-cli reset-password admin
```

À la première connexion, l'application demande un nouveau mot de passe : un mot
de passe affiché dans un terminal, ou défini par un administrateur, est remplacé
par son propriétaire avant toute autre action.

## Docker run (une seule commande)

Si un conteneur `docker-mailserver` tourne déjà (ici nommé `mailserver`), vous
pouvez démarrer l'interface seule :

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

- `-v /var/run/docker.sock:/var/run/docker.sock:ro` donne à l'interface l'accès
  Docker dont elle a besoin pour piloter docker-mailserver par `docker exec` (voir
  [Architecture](../architecture.md)), mais aussi un contrôle équivalent à root
  sur l'hôte. Sur un hôte qui fait tourner d'autres conteneurs, préférez le
  `docker-compose.yml`, où l'interface ne joint Docker qu'à travers un proxy de
  socket filtrant.
- `-e MAILSERVER_CONTAINER=mailserver` doit correspondre au nom (ou à l'ID) de
  votre conteneur docker-mailserver.
- `--group-add "$(stat -c %g /var/run/docker.sock)"` : l'interface tourne sous
  un utilisateur non privilégié (UID/GID `10001`), qui a besoin du groupe
  propriétaire du socket Docker pour s'en servir.
- `-v mailserver-ui:/var/lib/mailserver-ui` conserve la base SQLite
  (utilisateurs, paramètres, journal d'audit) d'un redémarrage à l'autre.

L'interface est alors disponible sur <http://localhost:8000> ; définissez le mot
de passe de l'administrateur avec :

```bash
docker exec -it mailserver-ui mailserver-ui-cli reset-password admin
```

La même CLI révoque aussi tous les jetons d'accès personnels d'un compte
(`revoke-tokens <username>`) et applique les migrations de la base
(`db-upgrade`).

### Mise à jour depuis une version qui tournait en root

L'image tourne désormais sous l'utilisateur non privilégié `10001:10001`. Un
volume de données créé par une version antérieure appartient à root : cédez-le
une fois avant de démarrer la nouvelle image, sinon la base ne peut pas être
écrite.

```bash
docker run --rm -v mailserver-ui:/data alpine chown -R 10001:10001 /data
```

## Exécution depuis les sources

Compiler depuis les sources (le backend et le frontend directement, ou l'image
Docker elle-même) relève du développement. Voir [Développement](../development.md)
pour l'exécution locale et la construction de l'image Docker.
