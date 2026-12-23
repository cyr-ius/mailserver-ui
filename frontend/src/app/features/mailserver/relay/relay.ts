import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { form, FormField, required, submit, validate } from '@angular/forms/signals';

import { I18nService, Message, fieldMessage, msg } from '../../../core/i18n/i18n.service';
import { MailserverService } from '../../../core/mailserver.service';
import { RelayExclusion, RelayHost } from '../../../core/mailserver.models';
import { mailserverErrorMessage } from '../../../shared/mailserver-error';
import { SortHeader } from '../../../shared/sort-header/sort-header';
import { TableSearch } from '../../../shared/table-search/table-search';
import { TableSort, compareText, matchesQuery } from '../../../shared/table-sort';
import { FieldError } from '../../../shared/field-error/field-error';
import { TranslatePipe } from '../../../core/i18n/translate.pipe';

type RelayColumn = 'sender' | 'relay' | 'auth';

/** Compare two relays on a column, ascending. Relays without credentials sort first. */
function compareRelays(column: RelayColumn, a: RelayHost, b: RelayHost): number {
  switch (column) {
    case 'sender':
      return compareText(a.sender, b.sender);
    case 'relay':
      return compareText(a.host, b.host) || a.port - b.port;
    case 'auth':
      return (
        Number(a.has_credentials) - Number(b.has_credentials) || compareText(a.username, b.username)
      );
  }
}

/** Outgoing mail routed through an external smarthost, per sender domain. */
/** Error of a sender that is neither a domain nor an address; empty values are left to `required`. */
function senderError(value: string) {
  const sender = value.trim();
  return !sender || sender.includes('@')
    ? undefined
    : { kind: 'senderDomain', ...fieldMessage('relay.senderMustBeDomain') };
}

@Component({
  selector: 'app-mailserver-relay',
  imports: [FieldError, FormField, SortHeader, TableSearch, TranslatePipe],
  templateUrl: './relay.html',
  styleUrl: './relay.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Relay {
  private readonly mailserver = inject(MailserverService);
  private readonly i18n = inject(I18nService);

  protected readonly relays = signal<RelayHost[]>([]);
  protected readonly relayQuery = signal('');
  protected readonly authFilter = signal<'' | 'auth' | 'none'>('');
  protected readonly relaySort = new TableSort<RelayColumn>({
    key: 'smtp-relays',
    columns: ['sender', 'relay', 'auth'],
    column: 'sender',
  });
  protected readonly visibleRelays = computed(() => {
    const auth = this.authFilter();
    const rows = this.relays().filter(
      r =>
        (!auth || r.has_credentials === (auth === 'auth')) &&
        matchesQuery(this.relayQuery(), r.sender, `${r.host}:${r.port}`, r.username)
    );
    return this.relaySort.apply(rows, compareRelays);
  });
  protected readonly exclusions = signal<RelayExclusion[]>([]);
  protected readonly loading = signal(false);
  protected readonly error = signal<Message | null>(null);
  protected readonly success = signal<Message | null>(null);

  protected readonly creatingRelay = signal(false);
  protected readonly createRelayError = signal<Message | null>(null);
  protected readonly deletingSender = signal<string | null>(null);
  protected readonly relayModel = signal({
    sender: '',
    host: '',
    port: 587,
    username: '',
    password: '',
  });
  protected readonly relayForm = form(this.relayModel, path => {
    required(path.sender, fieldMessage('relay.senderRequired'));
    validate(path.sender, ctx => senderError(ctx.value()));
    required(path.host, fieldMessage('relay.hostRequired'));
    validate(path.port, ctx => {
      const port = Number(ctx.value());
      return Number.isInteger(port) && port >= 1 && port <= 65535
        ? undefined
        : { kind: 'portRange', ...fieldMessage('relay.portRange') };
    });
  });

  protected readonly addingExclusion = signal(false);
  protected readonly deletingExclusion = signal<string | null>(null);
  protected readonly exclusionModel = signal({ sender: '' });
  protected readonly exclusionForm = form(this.exclusionModel, path => {
    required(path.sender, fieldMessage('relay.senderRequired'));
    validate(path.sender, ctx => senderError(ctx.value()));
  });

  constructor() {
    void this.load();
  }

  private async load(): Promise<void> {
    this.loading.set(true);
    this.error.set(null);
    try {
      const [relays, exclusions] = await Promise.all([
        this.mailserver.listRelays(),
        this.mailserver.listRelayExclusions(),
      ]);
      this.relays.set(relays);
      this.exclusions.set(exclusions);
    } catch {
      this.error.set(msg('relay.unableToLoad'));
    } finally {
      this.loading.set(false);
    }
  }

  protected onCreateRelay(): void {
    this.createRelayError.set(null);
    this.success.set(null);
    submit(this.relayForm, async () => {
      const value = this.relayModel();
      const sender = value.sender.trim().toLowerCase();
      const port = Number(value.port);
      this.creatingRelay.set(true);
      try {
        await this.mailserver.createRelay({
          sender,
          host: value.host.trim(),
          port,
          username: value.username.trim() || null,
          password: value.password || null,
        });
        this.success.set(msg('relay.saved', { sender }));
        this.relayForm().reset({ sender: '', host: '', port: 587, username: '', password: '' });
        await this.load();
      } catch (err) {
        this.createRelayError.set(mailserverErrorMessage(err));
      } finally {
        this.creatingRelay.set(false);
      }
    });
  }

  protected async onDeleteRelay(relay: RelayHost): Promise<void> {
    if (!confirm(this.i18n.translate('relay.confirmDelete', { sender: relay.sender }))) {
      return;
    }
    this.error.set(null);
    this.success.set(null);
    this.deletingSender.set(relay.sender);
    try {
      await this.mailserver.deleteRelay(relay.sender);
      this.success.set(msg('relay.deleted', { sender: relay.sender }));
      await this.load();
    } catch (err) {
      this.error.set(mailserverErrorMessage(err));
    } finally {
      this.deletingSender.set(null);
    }
  }

  protected onAddExclusion(): void {
    this.error.set(null);
    this.success.set(null);
    submit(this.exclusionForm, async () => {
      const sender = this.exclusionModel().sender.trim().toLowerCase();
      this.addingExclusion.set(true);
      try {
        await this.mailserver.createRelayExclusion(sender);
        this.success.set(msg('relay.exclusionAdded', { sender }));
        this.exclusionForm().reset({ sender: '' });
        await this.load();
      } catch (err) {
        this.error.set(mailserverErrorMessage(err));
      } finally {
        this.addingExclusion.set(false);
      }
    });
  }

  protected async onDeleteExclusion(exclusion: RelayExclusion): Promise<void> {
    if (
      !confirm(this.i18n.translate('relay.confirmRemoveExclusion', { sender: exclusion.sender }))
    ) {
      return;
    }
    this.error.set(null);
    this.success.set(null);
    this.deletingExclusion.set(exclusion.sender);
    try {
      await this.mailserver.deleteRelayExclusion(exclusion.sender);
      this.success.set(msg('relay.exclusionRemoved', { sender: exclusion.sender }));
      await this.load();
    } catch (err) {
      this.error.set(mailserverErrorMessage(err));
    } finally {
      this.deletingExclusion.set(null);
    }
  }

  protected onAuthFilter(event: Event): void {
    this.authFilter.set((event.target as HTMLSelectElement).value as '' | 'auth' | 'none');
  }
}
