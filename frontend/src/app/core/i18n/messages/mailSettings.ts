import { defineMessages } from '../catalog';

export const mailSettings = defineMessages({
  en: {
    'mailSettings.enableTheOutgoingMailConnector': 'Enable the outgoing mail connector',
    'mailSettings.smtpServer': 'SMTP server',
    'mailSettings.host': 'Host',
    'mailSettings.587ForStarttls465For':
      '587 for STARTTLS, 465 for implicit TLS, 25 for plaintext.',
    'mailSettings.encryption': 'Encryption',
    'mailSettings.encryptionMode': 'Encryption mode',
    'mailSettings.implicitTlsSsl': 'Implicit TLS (SSL)',
    'mailSettings.none': 'None',
    'mailSettings.leaveEmptyForAServer':
      'Leave empty for a server that does not require authentication.',
    'mailSettings.leaveEmptyToKeepThe': 'Leave empty to keep the current password.',
    'mailSettings.messages': 'Messages',
    'mailSettings.senderAddress': 'Sender address',
    'mailSettings.commaSeparatedList': 'Comma-separated list.',
    'mailSettings.notifyOn': 'Notify on',
    'mailSettings.signInAndSignOut': 'Sign-in and sign-out',
    'mailSettings.successfulAndRefusedSignIns': 'Successful and refused sign-ins, and sign-outs.',
    'mailSettings.auditEvents': 'Audit events',
    'mailSettings.everyEntryOfTheAudit':
      'Every entry of the audit trail, sign-in and sign-out included.',
    'mailSettings.test': 'Test',
    'mailSettings.recipientOptional': 'Recipient (optional)',
    'mailSettings.defaultsToTheConfiguredRecipients': 'Defaults to the configured recipients',
    'mailSettings.sendATestMessage': 'Send a test message',
    'mailSettings.enableAndSaveTheConnector':
      'Enable and save the connector to send a test message.',
    'mailSettings.passwordUnchanged': '•••••••• (unchanged)',
    'mailSettings.enterSmtpPassword': 'Enter SMTP password',
    'mailSettings.loadFailed': 'Unable to load the mail configuration.',
    'mailSettings.hostRequired': 'An SMTP host is required when the connector is enabled.',
    'mailSettings.senderRequired': 'A sender address is required when the connector is enabled.',
    'mailSettings.tlsExclusive': 'Choose either implicit TLS (SSL) or STARTTLS, not both.',
    'mailSettings.saveSucceeded': 'Mail configuration saved.',
    'mailSettings.configurationInvalid': 'The configuration is invalid.',
    'mailSettings.testHint':
      'Sends a test message using the saved configuration. Save your changes first.',
    'mailSettings.portInvalid': 'The port must be between 1 and 65535.',
  },
  fr: {
    'mailSettings.enableTheOutgoingMailConnector': 'Activer le connecteur de messagerie sortante',
    'mailSettings.smtpServer': 'Serveur SMTP',
    'mailSettings.host': 'Hôte',
    'mailSettings.587ForStarttls465For':
      '587 pour STARTTLS, 465 pour TLS implicite, 25 pour le mode non chiffré.',
    'mailSettings.encryption': 'Chiffrement',
    'mailSettings.encryptionMode': 'Mode de chiffrement',
    'mailSettings.implicitTlsSsl': 'TLS implicite (SSL)',
    'mailSettings.none': 'Aucun',
    'mailSettings.leaveEmptyForAServer':
      "Laissez vide pour un serveur qui n'exige pas d'authentification.",
    'mailSettings.leaveEmptyToKeepThe': 'Laissez vide pour conserver le mot de passe actuel.',
    'mailSettings.messages': 'Messages',
    'mailSettings.senderAddress': "Adresse de l'expéditeur",
    'mailSettings.commaSeparatedList': 'Liste séparée par des virgules.',
    'mailSettings.notifyOn': 'Notifier sur',
    'mailSettings.signInAndSignOut': 'Connexion et déconnexion',
    'mailSettings.successfulAndRefusedSignIns': 'Connexions réussies ou refusées, et déconnexions.',
    'mailSettings.auditEvents': "Événements d'audit",
    'mailSettings.everyEntryOfTheAudit':
      "Chaque entrée du journal d'audit, connexions et déconnexions comprises.",
    'mailSettings.test': 'Test',
    'mailSettings.recipientOptional': 'Destinataire (facultatif)',
    'mailSettings.defaultsToTheConfiguredRecipients': 'Par défaut, les destinataires configurés',
    'mailSettings.sendATestMessage': 'Envoyer un message de test',
    'mailSettings.enableAndSaveTheConnector':
      'Activez et enregistrez le connecteur pour envoyer un message de test.',
    'mailSettings.passwordUnchanged': '•••••••• (inchangé)',
    'mailSettings.enterSmtpPassword': 'Saisissez le mot de passe SMTP',
    'mailSettings.loadFailed': 'Impossible de charger la configuration de la messagerie.',
    'mailSettings.hostRequired': 'Un hôte SMTP est requis lorsque le connecteur est activé.',
    'mailSettings.senderRequired':
      "Une adresse d'expéditeur est requise lorsque le connecteur est activé.",
    'mailSettings.tlsExclusive': 'Choisissez TLS implicite (SSL) ou STARTTLS, pas les deux.',
    'mailSettings.saveSucceeded': 'Configuration de la messagerie enregistrée.',
    'mailSettings.configurationInvalid': 'La configuration est invalide.',
    'mailSettings.testHint':
      "Envoie un message de test avec la configuration enregistrée. Enregistrez d'abord vos modifications.",
    'mailSettings.portInvalid': 'Le port doit être compris entre 1 et 65535.',
  },
});
