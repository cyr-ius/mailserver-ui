# Fonctionnalités

- **Authentification locale** : un administrateur par défaut est créé au premier
  démarrage (sans mot de passe tant que la CLI d'administration ne l'a pas
  défini ; elle l'affiche une seule fois).
- **Politique de mot de passe** : tout mot de passe défini par l'application
  (comptes et boîtes aux lettres) compte au moins 12 caractères, avec une
  minuscule, une majuscule, un chiffre et un caractère spécial. Les formulaires
  cochent chaque règle et vérifient la confirmation pendant la saisie ; l'API
  applique les mêmes règles.
- **OIDC / SSO** : Keycloak, Authentik, etc. **Entièrement configuré depuis
  l'interface web** (Paramètres → OIDC / SSO) et enregistré en base. Pas de
  redéploiement pour modifier la configuration SSO.
- **Gestion des utilisateurs** : liste des comptes locaux et OIDC, création et
  suppression des comptes locaux, désactivation de n'importe lequel (un compte
  désactivé garde ses données mais ne peut plus se connecter, et ses sessions et
  jetons cessent aussitôt de fonctionner), réinitialisation des mots de passe
  locaux (administrateur uniquement), jetons d'accès personnels créés depuis la
  page de profil. Le dernier administrateur actif ne peut être ni supprimé ni
  désactivé, et une identité OIDC ne peut jamais prendre la place d'un compte
  local du même nom.
- **API REST** : chaque route de liste accepte les paramètres facultatifs
  `limit` (1000 au plus) et `offset` ; sans `limit`, toute la liste est renvoyée.
  La taille de la liste complète est envoyée dans l'en-tête `X-Total-Count`.
- **Journal d'audit** : chaque connexion, déconnexion, modification de compte ou de
  groupe, modification de paramètre, opération sur un jeton et action sur le
  serveur mail (boîtes, configuration, file d'attente, fail2ban) est ajoutée à un journal
  immuable, consultable dans Paramètres → Journal d'audit avec des filtres sur
  l'auteur, la catégorie et le résultat.
- **Connecteur mail** : un serveur SMTP configuré depuis l'interface web
  (Paramètres → Connecteur mail), qui notifie les seules connexions et
  déconnexions ou chaque événement d'audit, avec un bouton de test pour vérifier
  la configuration.
- **Gestion des boîtes aux lettres** : création, réinitialisation du mot de passe
  et suppression des comptes docker-mailserver, avec quotas par boîte.
  Avec plusieurs domaines, la liste est groupée par domaine, en sections repliables.
  La liste indique la taille de chaque boîte. Avec `MAILBOX_CONTENT_ENABLED=true`,
  les administrateurs peuvent aussi lire les messages, en texte brut ; chaque accès
  est audité.
- **Administration du serveur de mail** : alias (système et regex), relais et
  exclusions, clés DKIM, enregistrements DNS, surcharges Postfix/Dovecot, scripts
  Sieve, règles SpamAssassin personnalisées et listes blanches Postgrey,
  surcharges Rspamd, tables LDAP de Postfix, certificats TLS, restrictions
  d'accès, comptes maîtres Dovecot et actions sur la file d'attente.
- **Tableau de bord** : occupation disque réelle des boîtes (vue par Dovecot, pas
  le quota configuré), expiration des certificats TLS, couverture DKIM par
  domaine hébergé, état des services supervisés, file d'attente, IP bannies par
  jail, compteurs spam/virus et de distribution des dernières 24 heures, et toute
  contradiction entre les variables d'environnement du serveur de mail.
- **Fail2ban** : consultation des jails, bannissement et débannissement d'IP,
  lecture du journal fail2ban.
- **Fonctionnalités désactivées signalées** : docker-mailserver ne lit un fichier
  de configuration que si l'option `ENABLE_*` correspondante est active. Les pages
  dont l'option est désactivée (quotas, fail2ban, SpamAssassin, Postgrey, Amavis)
  le signalent, au lieu d'enregistrer en silence un fichier que rien ne lira.
- Attribution des rôles par groupe et accès optionnellement réservé à certains
  groupes pour les utilisateurs OIDC.
