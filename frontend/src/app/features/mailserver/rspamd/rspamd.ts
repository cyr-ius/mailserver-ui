import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';

import { I18nService, Message, msg } from '../../../core/i18n/i18n.service';
import { MessageKey } from '../../../core/i18n/messages';
import { MailserverService } from '../../../core/mailserver.service';
import {
  RspamdCommand,
  RspamdCommandKind,
  RspamdOverrideFile,
} from '../../../core/mailserver.models';
import { Keyed, withRowId, withRowIds, withoutRowId } from '../../../shared/row-id';
import { mailserverErrorMessage } from '../../../shared/mailserver-error';
import { TranslatePipe } from '../../../core/i18n/translate.pipe';

/** Which arguments a directive takes, and how to label them in the table. */
interface KindDescriptor {
  kind: RspamdCommandKind;
  /** What the directive writes into, shown as a hint under the table. */
  hint: string;
  target?: { label: MessageKey; placeholder: string };
  option?: { placeholder: string };
  value?: { placeholder: string };
}

const KINDS: readonly KindDescriptor[] = [
  {
    kind: 'set-common-option',
    hint: 'options.inc',
    option: { placeholder: 'dns' },
    value: { placeholder: '{ nameserver = ["127.0.0.11"]; }' },
  },
  {
    kind: 'set-option-for-controller',
    hint: 'worker-controller.inc',
    option: { placeholder: 'password' },
    value: { placeholder: '$2$abc…' },
  },
  {
    kind: 'set-option-for-proxy',
    hint: 'worker-proxy.inc',
    option: { placeholder: 'timeout' },
    value: { placeholder: '30s' },
  },
  {
    kind: 'enable-module',
    hint: '<module>.conf',
    target: { label: 'rspamd.targetModule', placeholder: 'dkim_signing' },
  },
  {
    kind: 'disable-module',
    hint: '<module>.conf',
    target: { label: 'rspamd.targetModule', placeholder: 'clickhouse' },
  },
  {
    kind: 'set-option-for-module',
    hint: '<module>.conf',
    target: { label: 'rspamd.targetModule', placeholder: 'greylisting' },
    option: { placeholder: 'whitelisted_ip' },
    value: { placeholder: '127.0.0.0/8' },
  },
  {
    kind: 'add-line',
    hint: '<file>, verbatim',
    target: { label: 'rspamd.targetFile', placeholder: 'logging.inc' },
    value: { placeholder: 'level = "silly";' },
  },
];

/** An Rspamd module or option name, and an override file name. */
const NAME_RE = /^[A-Za-z0-9_-]+$/;
const FILENAME_RE = /^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/;

/** An empty command of the given kind, ready to be filled in. */
function emptyCommand(kind: RspamdCommandKind): RspamdCommand {
  return { kind, target: '', option: '', value: '' };
}

/** The simplified Rspamd overrides of rspamd/custom-commands.conf. */
@Component({
  selector: 'app-mailserver-rspamd',
  imports: [TranslatePipe],
  templateUrl: './rspamd.html',
  styleUrl: './rspamd.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Rspamd {
  private readonly mailserver = inject(MailserverService);
  private readonly i18n = inject(I18nService);

  protected readonly kinds = KINDS;
  protected readonly commands = signal<Keyed<RspamdCommand>[]>([]);
  protected readonly overrideFiles = signal<RspamdOverrideFile[]>([]);
  protected readonly rspamdEnabled = signal(true);
  protected readonly loading = signal(false);
  protected readonly saving = signal(false);
  protected readonly error = signal<Message | null>(null);
  protected readonly success = signal<Message | null>(null);

  protected readonly hasCommands = computed(() => this.commands().length > 0);

  protected readonly savingFile = signal<string | null>(null);
  protected readonly deletingFile = signal<string | null>(null);
  protected readonly newFileName = signal('');
  protected readonly newFileContent = signal('');
  protected readonly creatingFile = signal(false);

  constructor() {
    void this.load();
  }

  private async load(): Promise<void> {
    this.loading.set(true);
    this.error.set(null);
    try {
      const overrides = await this.mailserver.getRspamdOverrides();
      this.commands.set(withRowIds(overrides.commands));
      this.overrideFiles.set(overrides.override_files);
      this.rspamdEnabled.set(overrides.rspamd_enabled);
    } catch (err) {
      this.error.set(mailserverErrorMessage(err));
    } finally {
      this.loading.set(false);
    }
  }

  /** The descriptor of a command's kind; KINDS always holds every kind. */
  protected descriptor(command: RspamdCommand): KindDescriptor {
    return KINDS.find(entry => entry.kind === command.kind) ?? KINDS[0];
  }

  protected addCommand(): void {
    this.commands.update(list => [...list, withRowId(emptyCommand('set-option-for-module'))]);
  }

  protected removeCommand(index: number): void {
    this.commands.update(list => list.filter((_, i) => i !== index));
  }

  /** Change a row's directive, clearing the arguments the new one does not take. */
  protected onKind(index: number, event: Event): void {
    const kind = (event.target as HTMLSelectElement).value as RspamdCommandKind;
    this.commands.update(list =>
      list.map((c, i) => (i === index ? { ...emptyCommand(kind), rowId: c.rowId } : c))
    );
  }

  protected onField(index: number, field: 'target' | 'option' | 'value', event: Event): void {
    const text = (event.target as HTMLInputElement).value;
    this.commands.update(list => list.map((c, i) => (i === index ? { ...c, [field]: text } : c)));
  }

  /** Return the first reason a command would be rejected, or null when valid. */
  private invalidReason(command: RspamdCommand): Message | null {
    const descriptor = this.descriptor(command);
    if (descriptor.target && !command.target) {
      return msg('rspamd.requiresTarget', {
        kind: command.kind,
        target: this.i18n.translate(descriptor.target.label).toLowerCase(),
      });
    }
    if (descriptor.option && !command.option) {
      return msg('rspamd.requiresOption', { kind: command.kind });
    }
    if (descriptor.value && !command.value) {
      return msg('rspamd.requiresValue', { kind: command.kind });
    }
    if (command.option && !NAME_RE.test(command.option)) {
      return msg('rspamd.invalidOption', { name: command.option });
    }
    if (command.target) {
      const pattern = command.kind === 'add-line' ? FILENAME_RE : NAME_RE;
      if (!pattern.test(command.target)) {
        return msg(
          command.kind === 'add-line' ? 'rspamd.invalidFileName' : 'rspamd.invalidModuleName',
          {
            name: command.target,
          }
        );
      }
    }
    return null;
  }

  protected async onSave(): Promise<void> {
    this.error.set(null);
    this.success.set(null);

    const cleaned = this.commands().map(command => ({
      ...withoutRowId(command),
      target: command.target.trim(),
      option: command.option.trim(),
      value: command.value.trim(),
    }));
    for (const command of cleaned) {
      const reason = this.invalidReason(command);
      if (reason) {
        this.error.set(reason);
        return;
      }
    }

    this.saving.set(true);
    try {
      const overrides = await this.mailserver.setRspamdOverrides(cleaned);
      this.commands.set(withRowIds(overrides.commands));
      this.overrideFiles.set(overrides.override_files);
      this.success.set(msg('rspamd.saved'));
    } catch (err) {
      this.error.set(mailserverErrorMessage(err));
    } finally {
      this.saving.set(false);
    }
  }

  /** Update a file's content in place as the user types in its textarea. */
  protected onFileContent(name: string, event: Event): void {
    const text = (event.target as HTMLTextAreaElement).value;
    this.overrideFiles.update(files =>
      files.map(file => (file.name === name ? { ...file, content: text } : file))
    );
  }

  protected async saveFile(name: string): Promise<void> {
    const file = this.overrideFiles().find(f => f.name === name);
    if (!file) {
      return;
    }
    this.error.set(null);
    this.success.set(null);
    this.savingFile.set(name);
    try {
      const saved = await this.mailserver.setRspamdOverrideFile(name, file.content);
      this.overrideFiles.update(files => files.map(f => (f.name === name ? saved : f)));
      this.success.set(msg('rspamd.fileSaved', { name }));
    } catch (err) {
      this.error.set(mailserverErrorMessage(err));
    } finally {
      this.savingFile.set(null);
    }
  }

  protected async deleteFile(name: string): Promise<void> {
    if (!confirm(this.i18n.translate('rspamd.confirmDeleteFile', { name }))) {
      return;
    }
    this.error.set(null);
    this.success.set(null);
    this.deletingFile.set(name);
    try {
      await this.mailserver.deleteRspamdOverrideFile(name);
      this.overrideFiles.update(files => files.filter(f => f.name !== name));
      this.success.set(msg('rspamd.fileDeleted', { name }));
    } catch (err) {
      this.error.set(mailserverErrorMessage(err));
    } finally {
      this.deletingFile.set(null);
    }
  }

  protected onNewFileName(event: Event): void {
    this.newFileName.set((event.target as HTMLInputElement).value);
  }

  protected onNewFileContent(event: Event): void {
    this.newFileContent.set((event.target as HTMLTextAreaElement).value);
  }

  protected async createFile(): Promise<void> {
    const name = this.newFileName().trim();
    this.error.set(null);
    this.success.set(null);

    if (!FILENAME_RE.test(name)) {
      this.error.set(msg('rspamd.invalidFileName', { name }));
      return;
    }
    if (this.overrideFiles().some(f => f.name === name)) {
      this.error.set(msg('rspamd.fileExists', { name }));
      return;
    }

    this.creatingFile.set(true);
    try {
      const created = await this.mailserver.setRspamdOverrideFile(name, this.newFileContent());
      this.overrideFiles.update(files =>
        [...files, created].sort((a, b) => a.name.localeCompare(b.name))
      );
      this.newFileName.set('');
      this.newFileContent.set('');
      this.success.set(msg('rspamd.fileCreated', { name }));
    } catch (err) {
      this.error.set(mailserverErrorMessage(err));
    } finally {
      this.creatingFile.set(false);
    }
  }
}
