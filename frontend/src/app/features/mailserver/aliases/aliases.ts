import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { form, FormField, required, submit, validate } from '@angular/forms/signals';

import { I18nService, Message, fieldMessage, msg } from '../../../core/i18n/i18n.service';
import { MailserverService } from '../../../core/mailserver.service';
import { RegexAlias, SystemAlias } from '../../../core/mailserver.models';
import { mailserverErrorMessage } from '../../../shared/mailserver-error';
import { parseTargets } from '../mailserver.utils';
import { FieldError } from '../../../shared/field-error/field-error';
import { TranslatePipe } from '../../../core/i18n/translate.pipe';

/** Local system aliases and PCRE aliases, which mailbox forwarding cannot express. */
@Component({
  selector: 'app-mailserver-aliases',
  imports: [FieldError, FormField, TranslatePipe],
  templateUrl: './aliases.html',
  styleUrl: './aliases.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Aliases {
  private readonly mailserver = inject(MailserverService);
  private readonly i18n = inject(I18nService);

  protected readonly systemAliases = signal<SystemAlias[]>([]);
  protected readonly regexAliases = signal<RegexAlias[]>([]);
  protected readonly loading = signal(false);
  protected readonly error = signal<Message | null>(null);
  protected readonly success = signal<Message | null>(null);
  protected readonly addingSystemAlias = signal(false);
  protected readonly addingRegexAlias = signal(false);
  protected readonly deletingAlias = signal<string | null>(null);

  protected readonly systemAliasModel = signal({ name: '', targets: '' });
  protected readonly systemAliasForm = form(this.systemAliasModel, path => {
    required(path.name, fieldMessage('aliases.nameRequired'));
    required(path.targets, fieldMessage('aliases.targetsRequired'));
  });
  protected readonly regexAliasModel = signal({ pattern: '', targets: '' });
  protected readonly regexAliasForm = form(this.regexAliasModel, path => {
    required(path.pattern, fieldMessage('aliases.patternRequired'));
    validate(path.pattern, ctx => {
      const pattern = ctx.value().trim();
      return !pattern || /^\/.+\/[imxs]*$/.test(pattern)
        ? undefined
        : { kind: 'regexNotDelimited', ...fieldMessage('aliases.regexNotDelimited') };
    });
    required(path.targets, fieldMessage('aliases.targetsRequired'));
  });

  constructor() {
    void this.load();
  }

  private async load(): Promise<void> {
    this.loading.set(true);
    this.error.set(null);
    try {
      const [system, regex] = await Promise.all([
        this.mailserver.listSystemAliases(),
        this.mailserver.listRegexAliases(),
      ]);
      this.systemAliases.set(system);
      this.regexAliases.set(regex);
    } catch {
      this.error.set(msg('aliases.unableToLoad'));
    } finally {
      this.loading.set(false);
    }
  }

  protected onAddSystemAlias(): void {
    this.error.set(null);
    this.success.set(null);
    submit(this.systemAliasForm, async () => {
      const value = this.systemAliasModel();
      const name = value.name.trim().toLowerCase();
      if (name.includes('@')) {
        this.error.set(msg('aliases.systemAliasWithDomain'));
        return;
      }
      const targets = parseTargets(value.targets);
      if (targets.length === 0) {
        this.error.set(msg('aliases.targetsNeeded'));
        return;
      }
      this.addingSystemAlias.set(true);
      try {
        await this.mailserver.createSystemAlias(name, targets);
        this.success.set(msg('aliases.systemCreated', { name }));
        this.systemAliasForm().reset({ name: '', targets: '' });
        await this.load();
      } catch (err) {
        this.error.set(mailserverErrorMessage(err));
      } finally {
        this.addingSystemAlias.set(false);
      }
    });
  }

  protected async onDeleteSystemAlias(alias: SystemAlias): Promise<void> {
    if (!confirm(this.i18n.translate('aliases.confirmDeleteSystem', { name: alias.name }))) {
      return;
    }
    this.error.set(null);
    this.success.set(null);
    this.deletingAlias.set(alias.name);
    try {
      await this.mailserver.deleteSystemAlias(alias.name);
      this.success.set(msg('aliases.systemDeleted', { name: alias.name }));
      await this.load();
    } catch (err) {
      this.error.set(mailserverErrorMessage(err));
    } finally {
      this.deletingAlias.set(null);
    }
  }

  protected onAddRegexAlias(): void {
    this.error.set(null);
    this.success.set(null);
    submit(this.regexAliasForm, async () => {
      const value = this.regexAliasModel();
      const pattern = value.pattern.trim();
      const targets = parseTargets(value.targets);
      if (targets.length === 0) {
        this.error.set(msg('aliases.targetsNeeded'));
        return;
      }
      this.addingRegexAlias.set(true);
      try {
        await this.mailserver.createRegexAlias(pattern, targets);
        this.success.set(msg('aliases.regexCreated'));
        this.regexAliasForm().reset({ pattern: '', targets: '' });
        await this.load();
      } catch (err) {
        this.error.set(mailserverErrorMessage(err));
      } finally {
        this.addingRegexAlias.set(false);
      }
    });
  }

  protected async onDeleteRegexAlias(alias: RegexAlias): Promise<void> {
    if (!confirm(this.i18n.translate('aliases.confirmDeleteRegex', { pattern: alias.pattern }))) {
      return;
    }
    this.error.set(null);
    this.success.set(null);
    this.deletingAlias.set(alias.pattern);
    try {
      await this.mailserver.deleteRegexAlias(alias.pattern);
      this.success.set(msg('aliases.regexDeleted'));
      await this.load();
    } catch (err) {
      this.error.set(mailserverErrorMessage(err));
    } finally {
      this.deletingAlias.set(null);
    }
  }
}
