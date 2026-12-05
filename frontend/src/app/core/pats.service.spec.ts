import { describeHttpContracts } from '../../testing/http-contract';
import { PatsService } from './pats.service';

describeHttpContracts(PatsService, {
  'list own tokens': { call: (s) => s.list(), method: 'GET', url: '/api/users/me/pats' },
  'issue a token that never expires': {
    call: (s) => s.create('ci', null),
    method: 'POST',
    url: '/api/users/me/pats',
    body: { name: 'ci', expires_in_days: null },
  },
  'revoke a token': { call: (s) => s.revoke(4), method: 'DELETE', url: '/api/users/me/pats/4' },
});
