import { TestBed } from '@angular/core/testing';

import { LargestMailboxesCard } from './largest-mailboxes-card';

describe('LargestMailboxesCard', () => {
  it('keeps the five heaviest mailboxes, in the order of the API', () => {
    const mailboxes = Array.from({ length: 8 }, (_, i) => ({
      email: `u${i}@example.com`,
      used_bytes: 100 - i,
      limit_bytes: null,
      percent: null,
      message_count: 1,
    }));
    const fixture = TestBed.createComponent(LargestMailboxesCard);
    fixture.componentRef.setInput('tile', {
      loading: false,
      error: null,
      data: { mailboxes, total_used_bytes: 0, total_limit_bytes: null },
    });
    fixture.detectChanges();
    const page = fixture.componentInstance as unknown as Record<string, () => { email: string }[]>;

    expect(page['topMailboxes']().map(m => m.email)).toEqual(
      mailboxes.slice(0, 5).map(m => m.email)
    );
  });
});
