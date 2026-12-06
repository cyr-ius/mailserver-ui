import { describeHttpContracts } from '../../testing/http-contract';
import { UsersService } from './users.service';

describeHttpContracts(UsersService, {
  'list users': { call: (s) => s.list(), method: 'GET', url: '/api/users' },
  'reset a password': {
    call: (s) => s.changePassword(7, 'N3w-password!'),
    method: 'PATCH',
    url: '/api/users/7/password',
    body: { new_password: 'N3w-password!' },
  },
  'deactivate an account': {
    call: (s) => s.setActive(7, false),
    method: 'PATCH',
    url: '/api/users/7/status',
    body: { is_active: false },
  },
  'delete a user': { call: (s) => s.delete(7), method: 'DELETE', url: '/api/users/7' },
});
