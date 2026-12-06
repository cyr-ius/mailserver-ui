import { describeHttpContracts } from '../../testing/http-contract';
import { SettingsService } from './settings.service';

describeHttpContracts(SettingsService, {
  'read OIDC settings': { call: (s) => s.getOidc(), method: 'GET', url: '/api/settings/oidc' },
  'read mail settings': { call: (s) => s.getMail(), method: 'GET', url: '/api/settings/mail' },
  'send a test mail': {
    call: (s) => s.testMail('admin@example.com'),
    method: 'POST',
    url: '/api/settings/mail/test',
    body: { recipient: 'admin@example.com' },
  },
});
