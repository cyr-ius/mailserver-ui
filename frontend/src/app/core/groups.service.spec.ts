import { describeHttpContracts } from '../../testing/http-contract';
import { GroupsService } from './groups.service';

describeHttpContracts(GroupsService, {
  'list groups': { call: (s) => s.list(), method: 'GET', url: '/api/groups' },
  'add several members': {
    call: (s) => s.addMembers(3, [1, 2]),
    method: 'POST',
    url: '/api/groups/3/members/batch',
    body: { user_ids: [1, 2] },
  },
  'remove a member': {
    call: (s) => s.removeMember(3, 1),
    method: 'DELETE',
    url: '/api/groups/3/members/1',
  },
});
