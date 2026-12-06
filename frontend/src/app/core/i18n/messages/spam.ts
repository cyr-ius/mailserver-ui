import { defineMessages } from '../catalog';

export const spam = defineMessages({
  en: {
    'spam.customSpamassassinRulesThePostgrey':
      'Custom SpamAssassin rules, the Postgrey whitelists exempting a client or a recipient from greylisting, and the Amavis overrides. docker-mailserver copies these files into place when it starts: restart the container to apply a change.',
    'spam.spamConfigurationFile': 'Spam configuration file',
    'spam.loadingTheFile': 'Loading the file…',
    'spam.saveFile': 'Save file',
    'spam.disabled': '{feature} is disabled on this container',
    'spam.disabledEnd': 'This file is stored but never read.',
    'spam.rulesNote': 'SpamAssassin only validates these rules when it starts.',
    'spam.clientsNote': 'one per line: a client host name, a domain, or a',
    'spam.recipientsNote': 'one per line: a recipient address, a domain, or a',
    'spam.amavisNote': 'Perl, replacing',
    'spam.amavisEnd': 'it must end with',
    'spam.scopeRules': 'SpamAssassin rules',
    'spam.scopeClients': 'Postgrey clients',
    'spam.scopeRecipients': 'Postgrey recipients',
    'spam.scopeAmavis': 'Amavis',
    'spam.saved': '{filename} was saved. Restart the mailserver to apply it.',
  },
  fr: {
    'spam.customSpamassassinRulesThePostgrey':
      "Règles SpamAssassin personnalisées, listes blanches Postgrey exemptant un client ou un destinataire de la liste grise, et surcharges d'Amavis. docker-mailserver copie ces fichiers à leur place au démarrage : redémarrez le conteneur pour appliquer une modification.",
    'spam.spamConfigurationFile': 'Fichier de configuration anti-spam',
    'spam.loadingTheFile': 'Chargement du fichier…',
    'spam.saveFile': 'Enregistrer le fichier',
    'spam.disabled': '{feature} est désactivé sur ce conteneur',
    'spam.disabledEnd': 'Ce fichier est conservé mais jamais lu.',
    'spam.rulesNote': "SpamAssassin ne valide ces règles qu'à son démarrage.",
    'spam.clientsNote': "un par ligne : un nom d'hôte de client, un domaine ou une expression",
    'spam.recipientsNote':
      'un par ligne : une adresse de destinataire, un domaine ou une expression',
    'spam.amavisNote': 'Perl, remplace',
    'spam.amavisEnd': 'il doit se terminer par',
    'spam.scopeRules': 'Règles SpamAssassin',
    'spam.scopeClients': 'Clients Postgrey',
    'spam.scopeRecipients': 'Destinataires Postgrey',
    'spam.scopeAmavis': 'Amavis',
    'spam.saved':
      "{filename} a été enregistré. Redémarrez le serveur de messagerie pour l'appliquer.",
  },
});
