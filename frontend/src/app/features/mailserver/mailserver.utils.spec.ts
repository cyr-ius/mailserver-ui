import { parseTargets } from './mailserver.utils';

describe('mailserver helpers', () => {
  it('splits a destination list into clean addresses', () => {
    expect(parseTargets(' a@x.example, ,b@x.example ,')).toEqual(['a@x.example', 'b@x.example']);
  });
});
