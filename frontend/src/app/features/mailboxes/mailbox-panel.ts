import { ChangeDetectionStrategy, Component, computed, input, output, signal } from '@angular/core';

import { Message } from '../../core/i18n/i18n.service';
import { MessageKey } from '../../core/i18n/messages';
import { TranslatePipe } from '../../core/i18n/translate.pipe';
import { MailboxAliases } from './mailbox-aliases';
import { MailboxContent } from './mailbox-content';
import { MailboxCredentials } from './mailbox-credentials';
import { MailboxSieve } from './mailbox-sieve';

type PanelTab = 'account' | 'aliases' | 'sieve' | 'content';

/** Management panel of one mailbox, opened under its row: one tab per topic. */
@Component({
  selector: 'app-mailbox-panel',
  imports: [TranslatePipe, MailboxCredentials, MailboxAliases, MailboxSieve, MailboxContent],
  templateUrl: './mailbox-panel.html',
  styleUrl: './mailbox-panel.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MailboxPanel {
  readonly email = input.required<string>();
  /** Current quota of the mailbox, null when unlimited. */
  readonly quota = input<string | null>(null);
  /** Whether the user may read the messages of the mailbox. */
  readonly contentEnabled = input(false);
  /** Success message to show on the page; null clears it. */
  readonly notify = output<Message | null>();
  /** Emitted when the quota was stored, so the list reloads. */
  readonly quotaSaved = output<void>();
  /** Emitted when the user folds the panel back. */
  readonly closed = output<void>();

  private readonly allTabs: readonly { id: PanelTab; icon: string; label: MessageKey }[] = [
    { id: 'account', icon: 'bi-key', label: 'mailboxes.passwordAndQuota' },
    { id: 'aliases', icon: 'bi-signpost-split', label: 'nav.aliases' },
    { id: 'sieve', icon: 'bi-filter', label: 'mailboxes.sieveFilter' },
    { id: 'content', icon: 'bi-envelope-open', label: 'mailboxes.content' },
  ];
  protected readonly tabs = computed(() =>
    this.allTabs.filter(tab => tab.id !== 'content' || this.contentEnabled())
  );
  protected readonly activeTab = signal<PanelTab>('account');
  /** Set once the content tab was opened: reading messages is audited, so nothing loads before. */
  protected readonly contentOpened = signal(false);

  protected openTab(tab: PanelTab): void {
    this.activeTab.set(tab);
    if (tab === 'content') {
      this.contentOpened.set(true);
    }
  }
}
