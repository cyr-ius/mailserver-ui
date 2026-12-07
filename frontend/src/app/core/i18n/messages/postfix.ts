import { defineMessages } from '../catalog';

export const postfix = defineMessages({
  en: {
    'postfix.loadingOverrides': 'Loading overrides…',
    'postfix.mainCfParameters': 'main.cf parameters',
    'postfix.noOverrideDefinedYet': 'No override defined yet.',
    'postfix.parameter': 'Parameter',
    'postfix.addParameter': 'Add parameter',
    'postfix.masterCfServiceParameters': 'master.cf service parameters',
    'postfix.noServiceOverrideDefinedYet': 'No service override defined yet.',
    'postfix.serviceParameter': 'Service parameter',
    'postfix.intro': 'Extra Postfix parameters.',
    'postfix.introAppends': 'appends to',
    'postfix.introAnd': 'and',
    'postfix.introAdjusts': 'adjusts the services of',
    'postfix.introRestart':
      'Both are read only when the mailserver starts: restart the container to apply a change.',
    'postfix.masterIntro': 'Each parameter targets one service of',
    'postfix.masterIntroWritten': 'and is written as',
    'postfix.masterIntroExample': 'for instance',
    'postfix.unableToLoad': 'Unable to load the Postfix overrides.',
    'postfix.invalidParameter': 'Invalid Postfix parameter name: "{name}".',
    'postfix.saved': 'Postfix overrides saved. Restart the mailserver to apply them.',
    'postfix.invalidMasterParameter':
      'Invalid master parameter: "{name}". Expected service/type/parameter.',
    'postfix.masterSaved': 'Postfix master overrides saved. Restart the mailserver to apply them.',
  },
  fr: {
    'postfix.loadingOverrides': 'Chargement des surcharges…',
    'postfix.mainCfParameters': 'Paramètres de main.cf',
    'postfix.noOverrideDefinedYet': "Aucune surcharge définie pour l'instant.",
    'postfix.parameter': 'Paramètre',
    'postfix.addParameter': 'Ajouter un paramètre',
    'postfix.masterCfServiceParameters': 'Paramètres de service de master.cf',
    'postfix.noServiceOverrideDefinedYet': "Aucune surcharge de service définie pour l'instant.",
    'postfix.serviceParameter': 'Paramètre de service',
    'postfix.intro': 'Paramètres Postfix supplémentaires.',
    'postfix.introAppends': 'est ajouté à',
    'postfix.introAnd': 'et',
    'postfix.introAdjusts': 'ajuste les services de',
    'postfix.introRestart':
      "Les deux ne sont lus qu'au démarrage du serveur de messagerie : redémarrez le conteneur pour appliquer une modification.",
    'postfix.masterIntro': 'Chaque paramètre cible un service de',
    'postfix.masterIntroWritten': "et s'écrit",
    'postfix.masterIntroExample': 'par exemple',
    'postfix.unableToLoad': 'Impossible de charger les surcharges Postfix.',
    'postfix.invalidParameter': 'Nom de paramètre Postfix invalide : « {name} ».',
    'postfix.saved':
      'Surcharges Postfix enregistrées. Redémarrez le serveur de messagerie pour les appliquer.',
    'postfix.invalidMasterParameter':
      'Paramètre master invalide : « {name} ». Format attendu : service/type/paramètre.',
    'postfix.masterSaved':
      'Surcharges master de Postfix enregistrées. Redémarrez le serveur de messagerie pour les appliquer.',
  },
});
