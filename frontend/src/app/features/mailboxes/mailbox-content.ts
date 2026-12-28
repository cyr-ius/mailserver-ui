import {
  ChangeDetectionStrategy,
  Component,
  OnInit,
  computed,
  inject,
  input,
  signal,
} from '@angular/core';

import { Message, msg } from '../../core/i18n/i18n.service';
import { LocalDatePipe, TranslatePipe } from '../../core/i18n/translate.pipe';
import { MailboxFolder, MailboxMessage, MailboxMessageSummary } from '../../core/mailbox.models';
import { MailboxesService } from '../../core/mailboxes.service';
import { eventValue } from '../../shared/event-value';
import { formatBytes } from '../../shared/format';

/** Messages listed at once. */
const PAGE_SIZE = 25;

/**
 * Read-only view of the messages of one mailbox. Every read is audited, so this
 * component is created only when the user opens its tab.
 */
@Component({
  selector: 'app-mailbox-content',
  imports: [TranslatePipe, LocalDatePipe],
  templateUrl: './mailbox-content.html',
  styleUrl: './mailbox-content.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MailboxContent implements OnInit {
  private readonly mailboxesService = inject(MailboxesService);

  readonly email = input.required<string>();

  protected readonly formatBytes = formatBytes;
  protected readonly folders = signal<MailboxFolder[]>([]);
  protected readonly folder = signal('INBOX');
  protected readonly messages = signal<MailboxMessageSummary[]>([]);
  protected readonly total = signal(0);
  protected readonly page = signal(0);
  protected readonly pageCount = computed(() => Math.max(1, Math.ceil(this.total() / PAGE_SIZE)));
  /** The message being read, or null when the list shows. */
  protected readonly message = signal<MailboxMessage | null>(null);
  protected readonly loading = signal(false);
  protected readonly error = signal<Message | null>(null);

  ngOnInit(): void {
    void this.refresh();
  }

  /** Reload the folders and the first page of the current one. */
  protected refresh(): Promise<void> {
    return this.load(async () => {
      const folders = await this.mailboxesService.listFolders(this.email());
      this.folders.set(folders);
      if (!folders.some(folder => folder.name === this.folder())) {
        this.folder.set(folders[0]?.name ?? 'INBOX');
      }
      // An account that never received anything has no folder at all.
      if (folders.length > 0) {
        await this.fetchPage(0);
      }
    });
  }

  protected onFolder(event: Event): void {
    this.folder.set(eventValue(event));
    this.messages.set([]);
    this.goToPage(0);
  }

  protected goToPage(page: number): void {
    void this.load(() => this.fetchPage(page));
  }

  protected openMessage(uid: number): void {
    void this.load(async () => {
      this.message.set(await this.mailboxesService.getMessage(this.email(), this.folder(), uid));
    });
  }

  private async fetchPage(page: number): Promise<void> {
    const result = await this.mailboxesService.listMessages(
      this.email(),
      this.folder(),
      PAGE_SIZE,
      page * PAGE_SIZE
    );
    this.messages.set(result.messages);
    this.total.set(result.total);
    this.page.set(page);
  }

  /** Run one request at a time: the controls are disabled meanwhile. */
  private async load(request: () => Promise<void>): Promise<void> {
    this.loading.set(true);
    this.error.set(null);
    try {
      await request();
    } catch {
      this.error.set(msg('mailboxes.contentLoadFailed'));
    } finally {
      this.loading.set(false);
    }
  }
}
