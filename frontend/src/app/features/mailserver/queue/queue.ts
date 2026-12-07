import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';

import { I18nService, Message, msg } from '../../../core/i18n/i18n.service';
import { TranslatePipe } from '../../../core/i18n/translate.pipe';
import { MailserverService } from '../../../core/mailserver.service';
import { QueueMessage } from '../../../core/mailserver.models';
import { mailserverErrorMessage } from '../../../shared/mailserver-error';
import { SortHeader } from '../../../shared/sort-header/sort-header';
import { TableSearch } from '../../../shared/table-search/table-search';
import { TableSort, compareDates, compareText, matchesQuery } from '../../../shared/table-sort';

type QueueColumn = 'queue_id' | 'sender' | 'recipients' | 'arrived' | 'reason';

/** Compare two queued messages on a column, ascending. */
function compareMessages(column: QueueColumn, a: QueueMessage, b: QueueMessage): number {
  switch (column) {
    case 'queue_id':
      return compareText(a.queue_id, b.queue_id);
    case 'sender':
      return compareText(a.sender, b.sender);
    case 'recipients':
      return compareText(a.recipients.join(','), b.recipients.join(','));
    case 'arrived':
      return compareDates(a.arrival_time, b.arrival_time);
    case 'reason':
      return compareText(a.delay_reason, b.delay_reason);
  }
}

/** Messages Postfix has accepted but not yet delivered. */
@Component({
  selector: 'app-mailserver-queue',
  imports: [SortHeader, TableSearch, TranslatePipe],
  templateUrl: './queue.html',
  styleUrl: './queue.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Queue {
  private readonly mailserver = inject(MailserverService);
  private readonly i18n = inject(I18nService);

  protected readonly queue = signal<QueueMessage[]>([]);
  protected readonly counts = signal<Record<string, number>>({});
  protected readonly loading = signal(false);
  protected readonly error = signal<Message | null>(null);
  protected readonly success = signal<Message | null>(null);
  protected readonly flushing = signal(false);
  protected readonly deletingQueueId = signal<string | null>(null);

  protected readonly countEntries = computed(() => Object.entries(this.counts()));

  protected readonly query = signal('');
  protected readonly queueFilter = signal('');
  protected readonly sort = new TableSort<QueueColumn>({
    key: 'mail-queue',
    columns: ['queue_id', 'sender', 'recipients', 'arrived', 'reason'],
    column: 'arrived',
  });
  protected readonly queueNames = computed(() =>
    [...new Set(this.queue().map(m => m.queue_name))].sort(compareText)
  );
  protected readonly visibleQueue = computed(() => {
    const name = this.queueFilter();
    const rows = this.queue().filter(
      m =>
        (!name || m.queue_name === name) &&
        matchesQuery(this.query(), m.queue_id, m.sender, m.delay_reason, ...m.recipients)
    );
    return this.sort.apply(rows, compareMessages);
  });

  protected onQueueFilter(event: Event): void {
    this.queueFilter.set((event.target as HTMLSelectElement).value);
  }

  constructor() {
    void this.load();
  }

  private async load(): Promise<void> {
    this.loading.set(true);
    this.error.set(null);
    try {
      const summary = await this.mailserver.getQueue();
      this.queue.set(summary.messages);
      this.counts.set(summary.counts);
    } catch (err) {
      this.error.set(mailserverErrorMessage(err));
    } finally {
      this.loading.set(false);
    }
  }

  protected refresh(): void {
    this.success.set(null);
    void this.load();
  }

  protected async onFlush(): Promise<void> {
    this.error.set(null);
    this.success.set(null);
    this.flushing.set(true);
    try {
      await this.mailserver.flushQueue();
      this.success.set(msg('queue.flushed'));
      await this.load();
    } catch (err) {
      this.error.set(mailserverErrorMessage(err));
    } finally {
      this.flushing.set(false);
    }
  }

  protected async onDelete(message: QueueMessage): Promise<void> {
    if (!confirm(this.i18n.translate('queue.confirmDelete', { id: message.queue_id }))) {
      return;
    }
    this.error.set(null);
    this.success.set(null);
    this.deletingQueueId.set(message.queue_id);
    try {
      await this.mailserver.deleteQueuedMessage(message.queue_id);
      this.success.set(msg('queue.deleted', { id: message.queue_id }));
      await this.load();
    } catch (err) {
      this.error.set(mailserverErrorMessage(err));
    } finally {
      this.deletingQueueId.set(null);
    }
  }

  protected async onDeleteAll(): Promise<void> {
    if (!confirm(this.i18n.translate('queue.confirmDeleteAll'))) {
      return;
    }
    this.error.set(null);
    this.success.set(null);
    this.flushing.set(true);
    try {
      await this.mailserver.deleteAllQueued();
      this.success.set(msg('queue.emptied'));
      await this.load();
    } catch (err) {
      this.error.set(mailserverErrorMessage(err));
    } finally {
      this.flushing.set(false);
    }
  }
}
