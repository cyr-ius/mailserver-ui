import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';

import { Mailbox } from '../../core/mailbox.models';
import { MailboxesService } from '../../core/mailboxes.service';
import { Mailboxes } from './mailboxes';

const MAILBOXES: Mailbox[] = [
  { email: 'zoe@b.example', domain: 'b.example', quota: '5G' },
  { email: 'ann@a.example', domain: 'a.example', quota: null },
  { email: 'bob@a.example', domain: 'a.example', quota: '512M' },
];

/** The mailbox list, loaded with MAILBOXES, and its protected state. */
async function render() {
  localStorage.clear();
  TestBed.configureTestingModule({
    providers: [
      provideHttpClient(),
      provideHttpClientTesting(),
      provideRouter([]),
      {
        provide: MailboxesService,
        useValue: {
          list: vi.fn(async () => MAILBOXES),
          features: vi.fn(async () => ({ quotas_enabled: true })),
        },
      },
    ],
  });
  const fixture = TestBed.createComponent(Mailboxes);
  await fixture.whenStable();
  return fixture.componentInstance;
}

const emails = (rows: Mailbox[]) => rows.map(row => row.email);

describe('Mailboxes list', () => {
  it('lists the domains once, sorted', async () => {
    const page = await render();
    expect(page['domains']()).toEqual(['a.example', 'b.example']);
  });

  it('filters on the domain, the quota and the search text together', async () => {
    const page = await render();
    page['domainFilter'].set('a.example');
    expect(emails(page['visibleMailboxes']())).toEqual(['ann@a.example', 'bob@a.example']);

    page['quotaFilter'].set('limited');
    expect(emails(page['visibleMailboxes']())).toEqual(['bob@a.example']);

    page['domainFilter'].set('');
    page['quotaFilter'].set('unlimited');
    expect(emails(page['visibleMailboxes']())).toEqual(['ann@a.example']);

    page['quotaFilter'].set('all');
    page['query'].set('zoe');
    expect(emails(page['visibleMailboxes']())).toEqual(['zoe@b.example']);
  });

  it('sorts quotas by size, an unlimited one last', async () => {
    const page = await render();
    page['sort'].toggle('quota');
    expect(emails(page['visibleMailboxes']())).toEqual([
      'bob@a.example',
      'zoe@b.example',
      'ann@a.example',
    ]);
  });
});
