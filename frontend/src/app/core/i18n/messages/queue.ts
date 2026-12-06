import { defineMessages } from '../catalog';

export const queue = defineMessages({
  en: {
    'queue.flush': 'Flush',
    'queue.deleteAll': 'Delete all',
    'queue.intro':
      'Messages Postfix has accepted but not yet delivered. Deferred mail is retried automatically; flushing only asks Postfix to try again now.',
    'queue.loading': 'Loading the queue…',
    'queue.empty': 'The mail queue is empty.',
    'queue.search': 'Search the queue',
    'queue.filterByQueue': 'Filter by queue',
    'queue.allQueues': 'All queues',
    'queue.queueId': 'Queue ID',
    'queue.arrived': 'Arrived',
    'queue.reason': 'Reason',
    'queue.noMatch': 'No message matches.',
    'queue.flushed': 'Delivery attempted for every deferred message.',
    'queue.confirmDelete': 'Delete the queued message {id}? This cannot be undone.',
    'queue.deleted': 'Message {id} deleted.',
    'queue.confirmDeleteAll': 'Delete every message in the queue? This cannot be undone.',
    'queue.emptied': 'The queue was emptied.',
    'queue.deleteMessage': 'Delete the message {id}',
  },
  fr: {
    'queue.flush': 'Relancer',
    'queue.deleteAll': 'Tout supprimer',
    'queue.intro':
      'Messages que Postfix a acceptés mais pas encore remis. Le courrier différé est réessayé automatiquement ; la relance demande seulement à Postfix de réessayer maintenant.',
    'queue.loading': "Chargement de la file d'attente…",
    'queue.empty': "La file d'attente est vide.",
    'queue.search': "Rechercher dans la file d'attente",
    'queue.filterByQueue': 'Filtrer par file',
    'queue.allQueues': 'Toutes les files',
    'queue.queueId': 'ID de file',
    'queue.arrived': 'Arrivé',
    'queue.reason': 'Motif',
    'queue.noMatch': 'Aucun message ne correspond.',
    'queue.flushed': 'Remise tentée pour chaque message différé.',
    'queue.confirmDelete':
      "Supprimer le message en file d'attente {id} ? Cette action est irréversible.",
    'queue.deleted': 'Message {id} supprimé.',
    'queue.confirmDeleteAll':
      "Supprimer tous les messages de la file d'attente ? Cette action est irréversible.",
    'queue.emptied': "La file d'attente a été vidée.",
    'queue.deleteMessage': 'Supprimer le message {id}',
  },
});
