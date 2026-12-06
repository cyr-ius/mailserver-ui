import { defineMessages } from '../catalog';

export const dovecot = defineMessages({
  en: {
    'dovecot.addAMasterAccount': 'Add a master account',
    'dovecot.aBareNameWithout': 'A bare name without',
    'dovecot.loadingMasterAccounts': 'Loading master accounts…',
    'dovecot.noDovecotMasterAccount': 'No Dovecot master account.',
    'dovecot.noMasterAccountMatches': 'No master account matches.',
    'dovecot.configurationOverride': 'Configuration override',
    'dovecot.dovecotConfigurationOverride': 'Dovecot configuration override',
    'dovecot.intro':
      'Dovecot master accounts can log in to any mailbox for administration or migration',
    'dovecot.overrideIntro': 'The contents of',
    'dovecot.overrideCopied': 'copied verbatim to',
    'dovecot.overrideEnd':
      'when the mailserver starts. Nothing is validated here: a syntax error will only surface on restart, and may prevent Dovecot from starting.',
    'dovecot.nameRequired': 'A name is required',
    'dovecot.passwordRequired': 'A password is required',
    'dovecot.unableToLoad': 'Unable to load the Dovecot configuration.',
    'dovecot.nameWithAt': "A master name must not contain '@'.",
    'dovecot.created': 'Master account {name} created.',
    'dovecot.confirmDelete': 'Delete the Dovecot master account {name}?',
    'dovecot.deleted': 'Master account {name} deleted.',
    'dovecot.configSaved': 'Dovecot configuration saved. Restart the mailserver to apply it.',
    'dovecot.searchMasterAccounts': 'Search master accounts',
  },
  fr: {
    'dovecot.addAMasterAccount': 'Ajouter un compte maître',
    'dovecot.aBareNameWithout': 'Un nom simple, sans',
    'dovecot.loadingMasterAccounts': 'Chargement des comptes maîtres…',
    'dovecot.noDovecotMasterAccount': 'Aucun compte maître Dovecot.',
    'dovecot.noMasterAccountMatches': 'Aucun compte maître ne correspond.',
    'dovecot.configurationOverride': 'Surcharge de configuration',
    'dovecot.dovecotConfigurationOverride': 'Surcharge de configuration de Dovecot',
    'dovecot.intro':
      "Les comptes maîtres Dovecot peuvent se connecter à n'importe quelle boîte aux lettres pour l'administration ou la migration",
    'dovecot.overrideIntro': 'Le contenu de',
    'dovecot.overrideCopied': 'copié tel quel dans',
    'dovecot.overrideEnd':
      "au démarrage du serveur de messagerie. Rien n'est validé ici : une erreur de syntaxe n'apparaîtra qu'au redémarrage et peut empêcher Dovecot de démarrer.",
    'dovecot.nameRequired': 'Un nom est requis',
    'dovecot.passwordRequired': 'Un mot de passe est requis',
    'dovecot.unableToLoad': 'Impossible de charger la configuration de Dovecot.',
    'dovecot.nameWithAt': 'Un nom de compte maître ne doit pas contenir « @ ».',
    'dovecot.created': 'Compte maître {name} créé.',
    'dovecot.confirmDelete': 'Supprimer le compte maître Dovecot {name} ?',
    'dovecot.deleted': 'Compte maître {name} supprimé.',
    'dovecot.configSaved':
      "Configuration de Dovecot enregistrée. Redémarrez le serveur de messagerie pour l'appliquer.",
    'dovecot.searchMasterAccounts': 'Rechercher des comptes maîtres',
  },
});
