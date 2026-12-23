import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import { DkimCard } from './dkim-card';

const tile = <T>(data: T | null) => ({ loading: false, error: null, data });
const key = (domain: string, signing_configured = true) => ({
  domain,
  selector: 'mail',
  record_name: '',
  public_key: '',
  txt_value: '',
  signing_configured,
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
  it('reports which hosted domains do not sign their mail', () => {
    const page = render(
      [key('a.test'), key('c.test', false)],
      [mailbox('x@a.test'), mailbox('y@a.test'), mailbox('z@b.test'), mailbox('z@c.test')]
    );

    expect(page['dkimCoverage']()).toEqual({ signed: 1, total: 3, missing: ['b.test', 'c.test'] });
  });

  it('gives no coverage while a tile has not loaded', () => {
    expect(render(null, [mailbox('x@a.test')])['dkimCoverage']()).toBeNull();
    TestBed.resetTestingModule();
    expect(render([key('a.test')], [])['dkimCoverage']()).toBeNull();
  });
});
