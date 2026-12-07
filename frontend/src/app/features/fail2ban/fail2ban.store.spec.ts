import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';

import { Fail2banStore } from './fail2ban.store';

const JAILS = [
  {
    name: 'postfix',
    currently_failed: 0,
    total_failed: 3,
    currently_banned: 2,
    total_banned: 5,
    banned_ips: ['10.0.0.2', '10.0.0.1'],
    file_list: [],
  },
  {
    name: 'dovecot',
    currently_failed: 0,
    total_failed: 1,
    currently_banned: 1,
    total_banned: 1,
    banned_ips: ['10.0.0.9'],
    file_list: [],
  },
];

function setup() {
  localStorage.clear();
  TestBed.configureTestingModule({
    providers: [Fail2banStore, provideHttpClient(), provideHttpClientTesting()],
  });
  return { store: TestBed.inject(Fail2banStore), httpMock: TestBed.inject(HttpTestingController) };
}

async function loaded() {
  const ctx = setup();
  const loading = ctx.store.loadStatus();
  ctx.httpMock.expectOne('/api/fail2ban/status').flush({ jails: JAILS, fail2ban_enabled: true });
  await loading;
  return ctx;
}

describe('Fail2banStore', () => {
  afterEach(() => vi.restoreAllMocks());

  it('flattens the jails into one banned list, filtered by jail and search text', async () => {
    const { store } = await loaded();

    expect(store.totalBanned()).toBe(3);
    expect(store.visibleBanned().map(b => b.ip)).toEqual(['10.0.0.1', '10.0.0.2', '10.0.0.9']);

    store.jailFilter.set('dovecot');
    expect(store.visibleBanned().map(b => b.ip)).toEqual(['10.0.0.9']);

    store.jailFilter.set('');
    store.bannedQuery.set('0.0.2');
    expect(store.visibleBanned().map(b => b.ip)).toEqual(['10.0.0.2']);
  });

  it('keeps an error message when the status cannot be read', async () => {
    const { store, httpMock } = setup();
    const loading = store.loadStatus();
    httpMock
      .expectOne('/api/fail2ban/status')
      .flush({ detail: 'down' }, { status: 502, statusText: 'Bad Gateway' });
    await loading;

    expect(store.statusError()).not.toBeNull();
    expect(store.statusLoading()).toBe(false);
  });

  it('loads a tab on first visit only', async () => {
    const { store, httpMock } = setup();

    store.setTab('policy');
    httpMock
      .expectOne('/api/fail2ban/policy')
      .flush({ bantime: 120, findtime: 60, maxretry: 3, configured: true });
    httpMock
      .expectOne('/api/fail2ban/config')
      .flush({ content: '[Definition]', restart_required: false });
    await vi.waitFor(() => expect(store.policyLoaded()).toBe(true));

    expect(store.policyModel()).toEqual({ bantime: 120, findtime: 60, maxretry: 3 });
    expect(store.daemonConfig()).toBe('[Definition]');
    store.setTab('policy');
    httpMock.expectNone('/api/fail2ban/policy');
  });

  it('refuses a ban window under a minute without calling the API', async () => {
    const { store, httpMock } = setup();
    store.policyModel.set({ bantime: 30, findtime: 600, maxretry: 3 });

    store.onSavePolicy();
    await vi.waitFor(() => expect(store.policyError()).not.toBeNull());

    httpMock.expectNone(r => r.method === 'PUT');
  });

  it('bans an IP, announces it and reloads the status', async () => {
    const { store, httpMock } = await loaded();
    store.banModel.set({ ip: ' 192.0.2.1 ' });

    store.onBan();
    const req = httpMock.expectOne('/api/fail2ban/ban');
    expect(req.request.body).toEqual({ ip: '192.0.2.1' });
    req.flush({ output: '' });
    await vi.waitFor(() => httpMock.expectOne('/api/fail2ban/status'));

    expect(store.actionSuccess()).not.toBeNull();
    expect(store.banModel().ip).toBe('');
  });

  it('does not unban when the confirmation is declined', async () => {
    const { store, httpMock } = await loaded();
    vi.spyOn(window, 'confirm').mockReturnValue(false);

    await store.onUnban('10.0.0.1');

    httpMock.expectNone(r => r.method === 'DELETE');
  });
});
