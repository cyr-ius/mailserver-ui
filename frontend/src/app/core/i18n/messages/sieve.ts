import { defineMessages } from '../catalog';

export const sieve = defineMessages({
  en: {
    'sieve.sieveScope': 'Sieve scope',
    'sieve.beforeUserScripts': 'Before user scripts',
    'sieve.afterUserScripts': 'After user scripts',
    'sieve.loadingTheSieveScript': 'Loading the Sieve script…',
    'sieve.globalSieveScript': 'Global Sieve script',
    'sieve.saveScript': 'Save script',
    'sieve.intro':
      "Global Sieve scripts applied to every mailbox, before or after the user's own filters",
    'sieve.introRestart':
      'They are compiled when the mailserver starts: restart the container to apply a change.',
    'sieve.unableToLoad': 'Unable to load the Sieve script.',
    'sieve.saved': 'The "{scope}" script was saved. Restart the mailserver to compile it.',
  },
  fr: {
    'sieve.sieveScope': 'Portée du script Sieve',
    'sieve.beforeUserScripts': 'Avant les scripts des utilisateurs',
    'sieve.afterUserScripts': 'Après les scripts des utilisateurs',
    'sieve.loadingTheSieveScript': 'Chargement du script Sieve…',
    'sieve.globalSieveScript': 'Script Sieve global',
    'sieve.saveScript': 'Enregistrer le script',
    'sieve.intro':
      "Scripts Sieve globaux appliqués à chaque boîte aux lettres, avant ou après les filtres propres à l'utilisateur",
    'sieve.introRestart':
      'Ils sont compilés au démarrage du serveur de messagerie : redémarrez le conteneur pour appliquer une modification.',
    'sieve.unableToLoad': 'Impossible de charger le script Sieve.',
    'sieve.saved':
      'Le script « {scope} » a été enregistré. Redémarrez le serveur de messagerie pour le compiler.',
  },
});
