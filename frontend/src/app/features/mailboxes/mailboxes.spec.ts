import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';

import { axeViolations } from '../../../testing/axe';
import { Mailbox } from '../../core/mailbox.models';
import { MailboxesService } from '../../core/mailboxes.service';
import { Mailboxes } from './mailboxes';
import { MailboxCredentials } from './mailbox-credentials';
import { MailboxAliases } from './mailbox-aliases';
import { MailboxPanel } from './mailbox-panel';

const MAILBOXES: Mailbox[] = [
  { email: 'zoe@b.example', domain: 'b.example', quota: '5G' },
  { email: 'ann@a.example', domain: 'a.example', quota: null },
  { email: 'bob@a.example', domain: 'a.example', quota: '512M' },
];

const USAGE = {
  mailboxes: [
    ['zoe@b.example', 10],
    ['bob@a.example', 2048],
  ].map(([email, used_bytes]) => ({
    email,
    used_bytes,
    limit_bytes: null,
    percent: null,
    message_count: 1,
  })),
  total_used_bytes: 2058,
  total_limit_bytes: null,
};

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
          features: vi.fn(async () => ({ quotas_enabled: true, content_enabled: false })),
          usage: vi.fn(async () => USAGE),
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

describe('Mailboxes size', () => {
  it('sorts by stored size, an unknown one last', async () => {
    const page = await render();
    page['sort'].toggle('size');
    expect(emails(page['visibleMailboxes']())).toEqual([
      'zoe@b.example',
      'bob@a.example',
      'ann@a.example',
    ]);
  });
});

describe('Mailboxes by domain', () => {
  /** The rendered page, listing the given mailboxes. */
  async function renderPage(rows: Mailbox[]) {
    localStorage.clear();
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
        {
          provide: MailboxesService,
          useValue: {
            list: vi.fn(async () => rows),
            features: vi.fn(async () => ({ quotas_enabled: true, content_enabled: false })),
            usage: vi.fn(async () => USAGE),
          },
        },
      ],
    });
    const fixture = TestBed.createComponent(Mailboxes);
    await fixture.whenStable();
    const root = fixture.nativeElement as HTMLElement;
    return {
      fixture,
      page: fixture.componentInstance,
      header: (domain: string) =>
        root.querySelector<HTMLButtonElement>(`[aria-controls="domain-${domain}"]`),
      section: (domain: string) => root.querySelector<HTMLElement>(`[id="domain-${domain}"]`),
    };
  }

  it('groups the mailboxes by domain, sorted inside each one', async () => {
    const { page } = await renderPage(MAILBOXES);
    page['sort'].toggle('quota');
    expect(page['groups']().map(g => [g.domain, emails(g.mailboxes)])).toEqual([
      ['a.example', ['bob@a.example', 'ann@a.example']],
      ['b.example', ['zoe@b.example']],
    ]);
  });

  it('collapses one domain, and shows its matches again during a search', async () => {
    const { fixture, page, header, section } = await renderPage(MAILBOXES);
    header('a.example')!.click();
    await fixture.whenStable();
    expect(header('a.example')!.getAttribute('aria-expanded')).toBe('false');
    expect(section('a.example')!.hidden).toBe(true);
    expect(section('b.example')!.hidden).toBe(false);

    page['query'].set('ann');
    await fixture.whenStable();
    expect(section('a.example')!.hidden).toBe(false);
    expect(section('b.example')).toBeNull();
  });

  it('folds the open mailbox back with the close button of its panel', async () => {
    const { fixture, section } = await renderPage(MAILBOXES);
    const manage = section('b.example')!.querySelector<HTMLButtonElement>('[aria-expanded]')!;
    manage.click();
    await fixture.whenStable();
    expect(manage.getAttribute('aria-expanded')).toBe('true');

    section('b.example')!.querySelector<HTMLButtonElement>('app-mailbox-panel .btn-close')!.click();
    await fixture.whenStable();
    expect(section('b.example')!.querySelector('app-mailbox-panel')).toBeNull();
    expect(manage.getAttribute('aria-expanded')).toBe('false');
    expect(document.activeElement).toBe(manage);
  });

  it('shows no domain header when there is a single domain', async () => {
    const { header, section } = await renderPage([MAILBOXES[0]]);
    expect(header('b.example')).toBeNull();
    expect(section('b.example')!.hidden).toBe(false);
  });
});

/** Focus then blur a field: Signal Forms marks it touched, so its error shows. */
function touch(root: HTMLElement, selector: string): void {
  const input = root.querySelector<HTMLInputElement>(selector)!;
  input.dispatchEvent(new Event('focus'));
  input.dispatchEvent(new Event('blur'));
}

describe('Mailboxes field errors', () => {
  const providers = () => [
    provideHttpClient(),
    provideHttpClientTesting(),
    provideRouter([]),
    {
      provide: MailboxesService,
      useValue: {
        list: vi.fn(async () => MAILBOXES),
        features: vi.fn(async () => ({ quotas_enabled: true, content_enabled: false })),
        usage: vi.fn(async () => USAGE),
        listAliases: vi.fn(async () => []),
        getSieveScript: vi.fn(async () => ({ content: '', configured: false })),
      },
    },
  ];

  it('shows the error under the required email of the create form', async () => {
    localStorage.clear();
    TestBed.configureTestingModule({ providers: providers() });
    const fixture = TestBed.createComponent(Mailboxes);
    await fixture.whenStable();
    const root = fixture.nativeElement as HTMLElement;
    touch(root, '#mb-email');
    await fixture.whenStable();
    expect(root.querySelector('#mb-email')?.getAttribute('aria-describedby')).toBe(
      'mb-email-error'
    );
    expect(root.querySelector('#mb-email-error')?.textContent?.trim()).toBeTruthy();
  });

  it('shows the error under the required new password of the reset form', async () => {
    localStorage.clear();
    TestBed.configureTestingModule({ providers: providers() });
    const fixture = TestBed.createComponent(MailboxCredentials);
    fixture.componentRef.setInput('email', 'ann@a.example');
    await fixture.whenStable();
    const root = fixture.nativeElement as HTMLElement;
    touch(root, '[id="rpw-ann@a.example"]');
    await fixture.whenStable();
    expect(root.querySelector('[id="rpw-error-ann@a.example"]')?.textContent?.trim()).toBeTruthy();
  });

  it('shows the error under the required alias of the alias form', async () => {
    localStorage.clear();
    TestBed.configureTestingModule({ providers: providers() });
    const fixture = TestBed.createComponent(MailboxAliases);
    fixture.componentRef.setInput('email', 'ann@a.example');
    await fixture.whenStable();
    const root = fixture.nativeElement as HTMLElement;
    touch(root, '[id="al-ann@a.example"]');
    await fixture.whenStable();
    expect(root.querySelector('[id="al-error-ann@a.example"]')?.textContent?.trim()).toBeTruthy();
  });

  it.each([
    ['info', 'info@a.example'],
    ['Info@B.example', 'info@b.example'],
  ])('adds the alias %s as %s and shows no error once emptied', async (typed, sent) => {
    localStorage.clear();
    const addAlias = vi.fn(async () => ({ alias: sent }));
    TestBed.configureTestingModule({
      providers: [
        ...providers(),
        {
          provide: MailboxesService,
          useValue: { listAliases: vi.fn(async () => []), addAlias },
        },
      ],
    });
    const fixture = TestBed.createComponent(MailboxAliases);
    fixture.componentRef.setInput('email', 'ann@a.example');
    await fixture.whenStable();
    const root = fixture.nativeElement as HTMLElement;
    const field = root.querySelector<HTMLInputElement>('[id="al-ann@a.example"]')!;
    field.value = typed;
    field.dispatchEvent(new Event('input'));
    touch(root, '[id="al-ann@a.example"]');
    root.querySelector('form')!.dispatchEvent(new Event('submit'));
    await vi.waitFor(() => expect(addAlias).toHaveBeenCalledWith('ann@a.example', sent));
    await new Promise(resolve => setTimeout(resolve));
    fixture.detectChanges();

    expect(field.classList).not.toContain('is-invalid');
    expect(root.querySelector('[id="al-error-ann@a.example"]')?.textContent?.trim()).toBe('');
    expect(field.value).toBe('');
  });
});

describe('Mailboxes refresh', () => {
  it('keeps the open panel and what is typed in it when the list reloads', async () => {
    localStorage.clear();
    // The reload stays pending until `release` is called, so the page renders
    // while it is in flight.
    let release: () => void = () => undefined;
    const list = vi
      .fn()
      .mockResolvedValueOnce(MAILBOXES)
      .mockImplementationOnce(
        () => new Promise<Mailbox[]>(resolve => (release = () => resolve([...MAILBOXES])))
      );
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
        {
          provide: MailboxesService,
          useValue: {
            list,
            features: vi.fn(async () => ({ quotas_enabled: true, content_enabled: false })),
            usage: vi.fn(async () => USAGE),
            listAliases: vi.fn(async () => []),
            getSieveScript: vi.fn(async () => ({ content: '', configured: false })),
          },
        },
      ],
    });
    const fixture = TestBed.createComponent(Mailboxes);
    await fixture.whenStable();
    const page = fixture.componentInstance;
    page['toggleManage'](MAILBOXES[1]);
    await fixture.whenStable();
    const root = fixture.nativeElement as HTMLElement;
    const password = root.querySelector<HTMLInputElement>('[id="rpw-ann@a.example"]')!;
    password.value = 'typed-but-not-saved';
    password.dispatchEvent(new Event('input'));

    const reload = page['loadMailboxes']();
    fixture.detectChanges();
    release();
    await reload;
    await fixture.whenStable();

    const after = root.querySelector<HTMLInputElement>('[id="rpw-ann@a.example"]');
    expect(after).toBe(password);
    expect(after?.value).toBe('typed-but-not-saved');
  });
});

describe('Mailbox panel', () => {
  it('shows one tab at a time and keeps what is typed in the others', async () => {
    TestBed.configureTestingModule({
      providers: [
        {
          provide: MailboxesService,
          useValue: {
            listAliases: vi.fn(async () => []),
            getSieveScript: vi.fn(async () => ({ content: '', configured: false })),
          },
        },
      ],
    });
    const fixture = TestBed.createComponent(MailboxPanel);
    fixture.componentRef.setInput('email', 'ann@a.example');
    await fixture.whenStable();
    const root = fixture.nativeElement as HTMLElement;
    const shown = () =>
      [...root.querySelectorAll<HTMLElement>('[role="tabpanel"]')]
        .filter(panel => !panel.hidden)
        .map(panel => panel.id);
    const tab = (id: string) =>
      root.querySelector<HTMLButtonElement>(`[id="tab-${id}-ann@a.example"]`)!;
    expect(shown()).toEqual(['panel-account-ann@a.example']);
    expect(await axeViolations(root)).toEqual([]);

    const password = root.querySelector<HTMLInputElement>('[id="rpw-ann@a.example"]')!;
    password.value = 'typed-but-not-saved';
    password.dispatchEvent(new Event('input'));
    tab('sieve').click();
    await fixture.whenStable();
    expect(shown()).toEqual(['panel-sieve-ann@a.example']);
    expect(tab('sieve').getAttribute('aria-selected')).toBe('true');

    tab('account').click();
    await fixture.whenStable();
    expect(root.querySelector('[id="rpw-ann@a.example"]')).toBe(password);
    expect(password.value).toBe('typed-but-not-saved');
  });
});

describe('Mailbox content', () => {
  async function renderPanel(contentEnabled: boolean) {
    const service = {
      listAliases: vi.fn(async () => []),
      getSieveScript: vi.fn(async () => ({ content: '', configured: false })),
      listFolders: vi.fn(async () => [
        { name: 'INBOX', message_count: 1, unseen_count: 1, size_bytes: 10 },
      ]),
      listMessages: vi.fn(async () => ({
        total: 1,
        messages: [
          { uid: 7, received_at: null, size_bytes: 10, seen: false, sender: 'x@y', subject: 'Hi' },
        ],
      })),
      getMessage: vi.fn(async () => ({
        uid: 7,
        received_at: null,
        sender: 'x@y',
        recipients: '',
        subject: 'Hi',
        body: '<img src=x onerror=alert(1)>',
        attachments: [],
        truncated: false,
      })),
    };
    TestBed.configureTestingModule({
      providers: [{ provide: MailboxesService, useValue: service }],
    });
    const fixture = TestBed.createComponent(MailboxPanel);
    fixture.componentRef.setInput('email', 'ann@a.example');
    fixture.componentRef.setInput('contentEnabled', contentEnabled);
    await fixture.whenStable();
    const root = fixture.nativeElement as HTMLElement;
    const tab = root.querySelector<HTMLButtonElement>('[id="tab-content-ann@a.example"]');
    return { fixture, root, service, tab };
  }

  it('has no tab unless reading messages is enabled', async () => {
    expect((await renderPanel(false)).tab).toBeNull();
  });

  it('reads nothing before its tab is opened, then shows a message as plain text', async () => {
    const { fixture, root, service, tab } = await renderPanel(true);
    expect(service.listFolders).not.toHaveBeenCalled();

    tab!.click();
    await vi.waitFor(async () => {
      await fixture.whenStable();
      expect(root.querySelector('.list-group-item-action:not(:disabled)')).not.toBeNull();
    });
    expect(service.listMessages).toHaveBeenCalledWith('ann@a.example', 'INBOX', 25, 0);
    expect(await axeViolations(root)).toEqual([]);

    root.querySelector<HTMLButtonElement>('.list-group-item-action')!.click();
    await vi.waitFor(async () => {
      await fixture.whenStable();
      expect(root.querySelector('pre')?.textContent).toBe('<img src=x onerror=alert(1)>');
    });
    expect(root.querySelector('img')).toBeNull();
    expect(await axeViolations(root)).toEqual([]);
  });
});
