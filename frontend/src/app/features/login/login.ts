import { ChangeDetectionStrategy, Component, OnInit, inject, input, signal } from '@angular/core';
import { Router } from '@angular/router';
import { HttpErrorResponse } from '@angular/common/http';
import { form, FormField, required, submit } from '@angular/forms/signals';
import { CommonModule } from '@angular/common';

import { AuthService } from '../../core/auth.service';
import { Message, fieldMessage, msg } from '../../core/i18n/i18n.service';
import { MessageKey } from '../../core/i18n/messages';
import { TranslatePipe } from '../../core/i18n/translate.pipe';
import { FieldError } from '../../shared/field-error/field-error';
import { LanguageSelect } from '../../shared/language-select/language-select';
import { ThemeToggle } from '../../shared/theme-toggle/theme-toggle';

@Component({
  selector: 'app-login',
  imports: [FormField, CommonModule, ThemeToggle, LanguageSelect, TranslatePipe, FieldError],
  templateUrl: './login.html',
  styleUrl: './login.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Login implements OnInit {
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);

  /** Which login methods the backend exposes. */
  protected readonly config = this.auth.config;
  protected readonly loadingConfig = signal(true);
  protected readonly submitting = signal(false);
  protected readonly error = signal<Message | null>(null);

  /** Reason passed back by the OIDC redirect (`/login?error=...`), bound by the router. */
  readonly oidcError = input<string | undefined>(undefined, { alias: 'error' });

  protected readonly model = signal({ username: '', password: '' });
  protected readonly loginForm = form(this.model, path => {
    required(path.username, fieldMessage('login.usernameRequired'));
    required(path.password, fieldMessage('login.passwordRequired'));
  });

  constructor() {
    void this.loadConfig();
  }

  ngOnInit(): void {
    this.readOidcError();
  }

  private async loadConfig(): Promise<void> {
    try {
      await this.auth.loadConfig();
    } catch {
      this.error.set(msg('login.configFailed'));
    } finally {
      this.loadingConfig.set(false);
    }
  }

  /** Surface an error passed back by the OIDC redirect (?error=...). */
  private readOidcError(): void {
    const reason = this.oidcError();
    if (!reason) {
      return;
    }
    const messages: Record<string, MessageKey> = {
      oidc: 'login.oidcFailed',
      state: 'login.oidcStateExpired',
      forbidden: 'login.oidcForbidden',
      conflict: 'login.oidcConflict',
      disabled: 'login.oidcDisabled',
    };
    this.error.set(msg(messages[reason] ?? 'login.signInFailed'));
  }

  protected onSubmit(): void {
    this.error.set(null);
    submit(this.loginForm, async () => {
      this.submitting.set(true);
      try {
        await this.auth.login(this.model());
        await this.router.navigate(['/dashboard']);
      } catch (err) {
        this.error.set(this.messageFor(err));
      } finally {
        this.submitting.set(false);
      }
    });
  }

  protected onOidcLogin(): void {
    this.auth.loginWithOidc();
  }

  private messageFor(err: unknown): Message {
    if (err instanceof HttpErrorResponse) {
      if (err.status === 401) {
        return msg('login.invalidCredentials');
      }
      if (err.status === 429) {
        return msg('login.tooManyAttempts');
      }
    }
    return msg('login.unableToSignIn');
  }
}
