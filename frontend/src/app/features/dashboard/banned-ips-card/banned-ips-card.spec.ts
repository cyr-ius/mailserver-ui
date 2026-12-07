import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import { BannedIpsCard } from './banned-ips-card';

const jail = (name: string, banned: number) => ({
  name,
  currently_failed: 0,
  total_failed: 0,
  currently_banned: banned,
  total_banned: banned,
  banned_ips: [],
  file_list: [],
});

describe('BannedIpsCard', () => {
  it('totals the banned IPs and lists the populated jails, busiest first', () => {
    TestBed.configureTestingModule({ providers: [provideRouter([])] });
    const fixture = TestBed.createComponent(BannedIpsCard);
    fixture.componentRef.setInput('tile', {
      loading: false,
      error: null,
      data: {
        fail2ban_enabled: true,
        jails: [jail('dovecot', 1), jail('empty', 0), jail('postfix', 4)],
      },
    });
    fixture.detectChanges();
    const page = fixture.componentInstance as unknown as Record<string, () => unknown>;

    expect(page['bannedIpsCount']()).toBe(5);
    expect((page['activeJails']() as { name: string }[]).map(j => j.name)).toEqual([
      'postfix',
      'dovecot',
    ]);
  });
});
