import { describeHttpContracts } from '../../testing/http-contract';
import { Fail2banService } from './fail2ban.service';

describeHttpContracts(Fail2banService, {
  'ban an address': {
    call: (s) => s.banIp('192.0.2.1'),
    method: 'POST',
    url: '/api/fail2ban/ban',
    body: { ip: '192.0.2.1' },
  },
  'unban an IPv6 network, encoded': {
    call: (s) => s.unbanIp('2001:db8::/32'),
    method: 'DELETE',
    url: '/api/fail2ban/banned/2001%3Adb8%3A%3A%2F32',
  },
});
