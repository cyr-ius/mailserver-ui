import { describeHttpContracts } from '../../testing/http-contract';
import { MailserverService } from './mailserver.service';

describeHttpContracts(MailserverService, {
  'delete a relay, sender encoded': {
    call: (s) => s.deleteRelay('@example.com'),
    method: 'DELETE',
    url: '/api/mailserver/relays/%40example.com',
  },
  'add a send restriction': {
    call: (s) => s.addRestriction('send', 'spam@example.com'),
    method: 'POST',
    url: '/api/mailserver/restrictions/send',
    body: { address: 'spam@example.com' },
  },
  'delete a queued message': {
    call: (s) => s.deleteQueuedMessage('4ABC12'),
    method: 'DELETE',
    url: '/api/mailserver/queue/4ABC12',
  },
});
