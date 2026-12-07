import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import { QueueCard } from './queue-card';

const message = (arrival: string | null) => ({
  queue_id: 'X',
  queue_name: 'deferred',
  sender: 's',
  recipients: [],
  message_size: 1,
  arrival_time: arrival,
  delay_reason: '',
});

function render(messages: ReturnType<typeof message>[], counts: Record<string, number>) {
  TestBed.configureTestingModule({ providers: [provideRouter([])] });
  const fixture = TestBed.createComponent(QueueCard);
  fixture.componentRef.setInput('tile', {
    loading: false,
    error: null,
    data: { messages, counts },
  });
  fixture.detectChanges();
  return fixture.componentInstance as unknown as Record<string, () => unknown>;
}

describe('QueueCard', () => {
  it('counts the deferred messages and finds the oldest arrival', () => {
    const page = render(
      [message('2026-01-02T00:00:00Z'), message(null), message('2026-01-01T00:00:00Z')],
      { deferred: 2, active: 1 }
    );

    expect(page['deferredCount']()).toBe(2);
    expect(page['oldestQueued']()).toBe('2026-01-01T00:00:00Z');
    expect(page['queueCountEntries']()).toEqual([
      ['deferred', 2],
      ['active', 1],
    ]);
  });

  it('has no backlog age when the queue is empty', () => {
    const page = render([], {});

    expect(page['deferredCount']()).toBe(0);
    expect(page['oldestQueued']()).toBeNull();
  });
});
