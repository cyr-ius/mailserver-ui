import { describeHttpContracts } from '../../testing/http-contract';
import { MailboxesService } from './mailboxes.service';

describeHttpContracts(MailboxesService, {
  'create a mailbox without quota': {
    call: (s) => s.create('bob@example.com', 'S3cret-password!', ''),
    method: 'POST',
    url: '/api/mailboxes',
    body: { email: 'bob@example.com', password: 'S3cret-password!', quota: null },
  },
  'set a quota': {
    call: (s) => s.setQuota('bob@example.com', '5G'),
    method: 'PUT',
    url: '/api/mailboxes/bob%40example.com/quota',
    body: { quota: '5G' },
  },
  'delete an alias, both addresses encoded': {
    call: (s) => s.deleteAlias('bob@example.com', 'b+news@example.com'),
    method: 'DELETE',
    url: '/api/mailboxes/bob%40example.com/aliases/b%2Bnews%40example.com',
  },
});
