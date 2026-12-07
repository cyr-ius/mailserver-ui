import { defineMessages } from '../catalog';

export const environment = defineMessages({
  en: {
    'environment.intro':
      "The environment the mailserver container started with. These values cannot be changed from here: edit the container's environment and restart it.",
    'environment.loading': 'Loading the environment…',
    'environment.dependsOn': 'What this UI depends on',
    'environment.dkimBackend': 'DKIM backend',
    'environment.keysAreReadFrom': 'Keys are read from',
    'environment.ratherThan': 'rather than',
    'environment.globalRelayHost': 'Global relay host',
    'environment.accountProvisioner': 'Account provisioner',
    'environment.tlsProvisioning': 'TLS provisioning',
    'environment.unknown': 'unknown',
    'environment.unset': 'unset',
    'environment.spamVirus': 'Spam and virus filtering',
    'environment.contentFilter': 'Content filter',
    'environment.notScanned': 'Incoming mail is not scanned for spam.',
    'environment.rulesEditable': 'Rules and scores are editable under',
    'environment.clamavNeeds':
      'Needs about 1 GB of RAM, and stays down while freshclam downloads its signatures.',
    'environment.whitelistsEditable': 'Whitelists are editable under',
    'environment.updateCheck': 'Update check',
    'environment.noticesMailed': 'Notices are mailed to the postmaster address above.',
    'environment.allVariables': 'All variables',
  },
  fr: {
    'environment.intro':
      "L'environnement avec lequel le conteneur du serveur de messagerie a démarré. Ces valeurs ne peuvent pas être modifiées d'ici : modifiez l'environnement du conteneur et redémarrez-le.",
    'environment.loading': "Chargement de l'environnement…",
    'environment.dependsOn': 'Ce dont dépend cette interface',
    'environment.dkimBackend': 'Moteur DKIM',
    'environment.keysAreReadFrom': 'Les clés sont lues depuis',
    'environment.ratherThan': 'plutôt que depuis',
    'environment.globalRelayHost': 'Hôte de relais global',
    'environment.accountProvisioner': 'Provisionneur de comptes',
    'environment.tlsProvisioning': 'Provisionnement TLS',
    'environment.unknown': 'inconnu',
    'environment.unset': 'non défini',
    'environment.spamVirus': 'Filtrage des spams et des virus',
    'environment.contentFilter': 'Filtre de contenu',
    'environment.notScanned': "Le courrier entrant n'est pas analysé à la recherche de spam.",
    'environment.rulesEditable': 'Les règles et les scores sont modifiables sous',
    'environment.clamavNeeds':
      'Nécessite environ 1 Go de RAM et reste arrêté pendant que freshclam télécharge ses signatures.',
    'environment.whitelistsEditable': 'Les listes blanches sont modifiables sous',
    'environment.updateCheck': 'Vérification des mises à jour',
    'environment.noticesMailed':
      "Les avis sont envoyés par courrier à l'adresse du postmaster ci-dessus.",
    'environment.allVariables': 'Toutes les variables',
  },
});
