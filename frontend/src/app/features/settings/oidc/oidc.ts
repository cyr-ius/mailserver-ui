import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { form, FormField, submit, validate } from '@angular/forms/signals';

import { SettingsService } from '../../../core/settings.service';
import { LockedFields, OidcSettings, OidcSettingsUpdate } from '../../../core/settings.models';
import { fieldMessage, Message, msg, serverDetail } from '../../../core/i18n/i18n.service';
import { TranslatePipe } from '../../../core/i18n/translate.pipe';
import { FieldError } from '../../../shared/field-error/field-error';
import { disableLockedFields } from '../locked-fields';

/** Form shape for the OIDC page (mirrors OidcSettingsUpdate). */
interface OidcForm {
  enabled: boolean;
  issuer: string;
  client_id: string;
  /** Left empty keeps the stored secret unchanged. */
  client_secret: string;
  redirect_uri: string;
  post_logout_redirect_uri: string;
  scope: string;
  oidc_only: boolean;
  admin_group_claim: string;
  admin_group: string;
  manager_group_claim: string;
  manager_group: string;
  restrict_to_groups: boolean;
}

const EMPTY_OIDC: OidcForm = {
  enabled: false,
  issuer: '',
  client_id: '',
  client_secret: '',
  redirect_uri: '',
  post_logout_redirect_uri: '',
  scope: 'openid profile email groups',
  oidc_only: false,
  admin_group_claim: '',
  admin_group: '',
  manager_group_claim: '',
  manager_group: '',
  restrict_to_groups: false,
};

/** Single sign-on against an external OpenID Connect provider. */
@Component({
  selector: 'app-settings-oidc',
  imports: [FormField, TranslatePipe, FieldError],
  templateUrl: './oidc.html',
  styleUrl: './oidc.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Oidc {
  private readonly settings = inject(SettingsService);

  protected readonly loading = signal(true);
  protected readonly loadError = signal<Message | null>(null);
  protected readonly saving = signal(false);
  protected readonly formError = signal<Message | null>(null);
  protected readonly successMessage = signal<Message | null>(null);

  /** Whether a client secret is already stored (drives the placeholder). */
  protected readonly secretStored = signal(false);

  /** Fields set by an environment variable, read-only here. */
  protected readonly locked = signal<LockedFields>({});

  protected readonly model = signal<OidcForm>({ ...EMPTY_OIDC });
  protected readonly oidcForm = form(this.model, schemaPath => {
    // The provider is only mandatory once single sign-on is enabled.
    validate(schemaPath.issuer, ({ value, valueOf }) =>
      valueOf(schemaPath.enabled) && !value().trim()
        ? { kind: 'required', ...fieldMessage('oidc.issuerRequired') }
        : undefined
    );
    validate(schemaPath.client_id, ({ value, valueOf }) =>
      valueOf(schemaPath.enabled) && !value().trim()
        ? { kind: 'required', ...fieldMessage('oidc.clientIdRequired') }
        : undefined
    );
    disableLockedFields(schemaPath, Object.keys(EMPTY_OIDC) as (keyof OidcForm)[], field =>
      this.lockedBy(field)
    );
  });

  constructor() {
    void this.load();
  }

  /** The environment variable that sets ``field``, if one does. */
  protected lockedBy(field: keyof OidcForm): string | undefined {
    return this.locked()[field];
  }

  private async load(): Promise<void> {
    this.loading.set(true);
    this.loadError.set(null);
    try {
      const cfg = await this.settings.getOidc();
      this.secretStored.set(cfg.client_secret_set);
      this.locked.set(cfg.locked_fields);
      this.model.set(this.toForm(cfg));
    } catch {
      this.loadError.set(msg('oidc.loadFailed'));
    } finally {
      this.loading.set(false);
    }
  }

  protected onSubmit(): Promise<boolean> {
    this.formError.set(null);
    this.successMessage.set(null);

    // `submit()` touches every field, so the field errors show under them.
    return submit(this.oidcForm, async () => {
      this.saving.set(true);
      try {
        const updated = await this.settings.updateOidc(this.toPayload(this.model()));
        this.secretStored.set(updated.client_secret_set);
        this.locked.set(updated.locked_fields);
        this.model.set(this.toForm(updated));
        this.successMessage.set(msg('oidc.saved'));
      } catch (err) {
        this.formError.set(this.messageFor(err));
      } finally {
        this.saving.set(false);
      }
    });
  }

  private toForm(cfg: OidcSettings): OidcForm {
    return {
      enabled: cfg.enabled,
      issuer: cfg.issuer,
      client_id: cfg.client_id,
      client_secret: '',
      redirect_uri: cfg.redirect_uri,
      post_logout_redirect_uri: cfg.post_logout_redirect_uri,
      scope: cfg.scope,
      oidc_only: cfg.oidc_only,
      admin_group_claim: cfg.admin_group_claim,
      admin_group: cfg.admin_group,
      manager_group_claim: cfg.manager_group_claim,
      manager_group: cfg.manager_group,
      restrict_to_groups: cfg.restrict_to_groups,
    };
  }

  private toPayload(value: OidcForm): OidcSettingsUpdate {
    const { client_secret, ...rest } = value;
    const payload: OidcSettingsUpdate = { ...rest };
    // Only send the secret when the admin typed a new one.
    if (client_secret.trim()) {
      payload.client_secret = client_secret;
    }
    return payload;
  }

  private messageFor(err: unknown): Message {
    if (err instanceof HttpErrorResponse && err.status === 400) {
      return typeof err.error?.detail === 'string'
        ? serverDetail(err.error.detail)
        : msg('oidc.configurationInvalid');
    }
    return msg('common.unableToSaveConfiguration');
  }
}
