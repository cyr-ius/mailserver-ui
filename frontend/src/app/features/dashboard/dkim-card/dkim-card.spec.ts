import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import { DkimCard } from './dkim-card';

const tile = <T>(data: T | null) => ({ loading: false, error: null, data });
const key = (domain: string) => ({
  domain,
  selector: 'mail',
  record_name: '',
  public_key: '',
  txt_value: '',
});
const mailbox = (email: string) => ({ email, domain: email.split('@')[1], quota: null });

function render(keys: ReturnType<typeof key>[] | null, mailboxes: ReturnType<typeof mailbox>[]) {
  TestBed.configureTestingModule({ providers: [provideRouter([])] });
  const fixture = TestBed.createComponent(DkimCard);
  fixture.componentRef.setInput('dkim', tile(keys));
  fixture.componentRef.setInput('mailboxes', tile(mailboxes));
  fixture.detectChanges();
  return fixture.componentInstance as unknown as Record<string, () => unknown>;
}

describe('DkimCard', () => {
  it('reports which hosted domains have no DKIM key', () => {
    const page = render(
      [key('a.test')],
      [mailbox('x@a.test'), mailbox('y@a.test'), mailbox('z@b.test')]
    );

    expect(page['dkimCoverage']()).toEqual({ signed: 1, total: 2, missing: ['b.test'] });
  });

  it('gives no coverage while a tile has not loaded', () => {
    expect(render(null, [mailbox('x@a.test')])['dkimCoverage']()).toBeNull();
    TestBed.resetTestingModule();
    expect(render([key('a.test')], [])['dkimCoverage']()).toBeNull();
  });
});
