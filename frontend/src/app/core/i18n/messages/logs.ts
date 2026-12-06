import { defineMessages } from '../catalog';

export const logs = defineMessages({
  en: {
    'logs.intro': 'Latest lines of the mailserver mail log (',
    'logs.introTail': '). Requires a mounted Docker socket.',
    'logs.loading': 'Loading mail log…',
    'logs.empty': 'The mail log is empty.',
    'logs.search': 'Search the mail log',
    'logs.lines': '{filtered} / {entries} lines',
    'logs.process': 'Process',
  },
  fr: {
    'logs.intro': 'Dernières lignes du journal de messagerie du serveur (',
    'logs.introTail': '). Nécessite un socket Docker monté.',
    'logs.loading': 'Chargement du journal de messagerie…',
    'logs.empty': 'Le journal de messagerie est vide.',
    'logs.search': 'Rechercher dans le journal de messagerie',
    'logs.lines': '{filtered} / {entries} lignes',
    'logs.process': 'Processus',
  },
});
