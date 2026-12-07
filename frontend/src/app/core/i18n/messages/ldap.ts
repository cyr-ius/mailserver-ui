import { defineMessages } from '../catalog';

export const ldap = defineMessages({
  en: {
    'ldap.intro':
      'The Postfix LDAP maps docker-mailserver reads when accounts come from a directory. Each file is copied to',
    'ldap.introTail':
      'when the container starts: restart it to apply a change. Deleting the contents of a map restores the default one docker-mailserver ships with.',
    'ldap.notLdap': 'Accounts are provisioned with',
    'ldap.notLdapTail': ', not LDAP. These maps are stored but never read.',
    'ldap.mapGroup': 'LDAP map',
    'ldap.loadingMap': 'Loading the map…',
    'ldap.noFile': 'No such file yet: docker-mailserver uses its own default map.',
    'ldap.overridden1': "The container's environment overwrites",
    'ldap.overriddenOne':
      'when the mailserver starts. Whatever this file says about that key is discarded — change the matching',
    'ldap.overriddenMany':
      'when the mailserver starts. Whatever this file says about those keys is discarded — change the matching',
    'ldap.overridden2': 'variable instead.',
    'ldap.format1': 'One',
    'ldap.format2': "per line, as Postfix's",
    'ldap.format3': 'expects. A',
    'ldap.format4': 'written here is stored in clear text in the config volume.',
    'ldap.saveMap': 'Save map',
    'ldap.users': 'Users',
    'ldap.groups': 'Groups',
    'ldap.aliases': 'Aliases',
    'ldap.domains': 'Domains',
    'ldap.purposeUsers': 'virtual_mailbox_maps — which addresses are mailboxes',
    'ldap.purposeGroups': 'virtual_alias_maps — distribution groups',
    'ldap.purposeAliases': 'virtual_alias_maps — one address forwarding to another',
    'ldap.purposeDomains': 'virtual_mailbox_domains — which domains are hosted',
    'ldap.saved': '{filename} was saved. Restart the mailserver to apply it.',
    'ldap.removed': '{filename} was removed; docker-mailserver falls back to its default map.',
  },
  fr: {
    'ldap.intro':
      "Les cartes LDAP de Postfix que docker-mailserver lit lorsque les comptes proviennent d'un annuaire. Chaque fichier est copié dans",
    'ldap.introTail':
      "au démarrage du conteneur : redémarrez-le pour appliquer une modification. Supprimer le contenu d'une carte rétablit celle par défaut fournie avec docker-mailserver.",
    'ldap.notLdap': 'Les comptes sont provisionnés avec',
    'ldap.notLdapTail': ', et non LDAP. Ces cartes sont enregistrées mais jamais lues.',
    'ldap.mapGroup': 'Carte LDAP',
    'ldap.loadingMap': 'Chargement de la carte…',
    'ldap.noFile':
      "Aucun fichier pour l'instant : docker-mailserver utilise sa propre carte par défaut.",
    'ldap.overridden1': "L'environnement du conteneur écrase",
    'ldap.overriddenOne':
      'au démarrage du serveur de messagerie. Tout ce que ce fichier indique sur cette clé est ignoré — modifiez plutôt la variable',
    'ldap.overriddenMany':
      'au démarrage du serveur de messagerie. Tout ce que ce fichier indique sur ces clés est ignoré — modifiez plutôt la variable',
    'ldap.overridden2': 'correspondante.',
    'ldap.format1': 'Un',
    'ldap.format2': "par ligne, comme l'attend",
    'ldap.format3': 'de Postfix. Un',
    'ldap.format4': 'écrit ici est stocké en clair dans le volume de configuration.',
    'ldap.saveMap': 'Enregistrer la carte',
    'ldap.users': 'Utilisateurs',
    'ldap.groups': 'Groupes',
    'ldap.aliases': 'Alias',
    'ldap.domains': 'Domaines',
    'ldap.purposeUsers': 'virtual_mailbox_maps — quelles adresses sont des boîtes aux lettres',
    'ldap.purposeGroups': 'virtual_alias_maps — groupes de distribution',
    'ldap.purposeAliases': 'virtual_alias_maps — une adresse qui redirige vers une autre',
    'ldap.purposeDomains': 'virtual_mailbox_domains — quels domaines sont hébergés',
    'ldap.saved':
      "{filename} a été enregistré. Redémarrez le serveur de messagerie pour l'appliquer.",
    'ldap.removed': '{filename} a été supprimé ; docker-mailserver revient à sa carte par défaut.',
  },
});
