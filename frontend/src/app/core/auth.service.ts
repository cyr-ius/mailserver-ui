import { Injectable, computed, inject, signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { firstValueFrom } from 'rxjs';

import { AuthConfig, LoginRequest, SessionUser, roleGrants } from './auth.models';
import { ThemeService } from './theme.service';

/**
 * Central authentication state. Sessions are cookie-based (HttpOnly), so this
 * service never stores tokens; it only mirrors the server session as signals.
 */
@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly http = inject(HttpClient);
  private readonly theme = inject(ThemeService);

  private readonly _user = signal<SessionUser | null>(null);
  private readonly _config = signal<AuthConfig | null>(null);
  private readonly _loaded = signal(false);

  /** The current authenticated user, or null. */
  readonly user = this._user.asReadonly();
  /** Available login methods (local / OIDC). */
  readonly config = this._config.asReadonly();
  /** True once the initial session probe has completed. */
  readonly loaded = this._loaded.asReadonly();
  readonly isAuthenticated = computed(() => this._user() !== null);
  /** False when tokens are disabled server-side: the UI must not offer them. */
  readonly patsEnabled = computed(() => this._config()?.pats_enabled ?? false);
  /** False when UPDATE_CHECK_ENABLED=false: the About page must not query GitHub. */
  readonly updateCheckEnabled = computed(() => this._config()?.update_check_enabled ?? false);
  /** False when SWAGGER_ENABLED=false: the About page hides the Swagger link. */
  readonly swaggerEnabled = computed(() => this._config()?.swagger_enabled ?? false);
  /** Administrators reach every section of the application. */
  readonly isAdmin = computed(() => roleGrants(this._user()?.role, 'admin'));
  /** Mailbox managers reach the Mailbox section; administrators do too. */
  readonly canManageMailboxes = computed(() => roleGrants(this._user()?.role, 'mailbox_manager'));
  /** True while the account must replace a password chosen by someone else. */
  readonly mustChangePassword = computed(() => this._user()?.must_change_password ?? false);

  /** Load the public auth configuration (which methods are enabled). */
  async loadConfig(): Promise<AuthConfig> {
    const config = await firstValueFrom(this.http.get<AuthConfig>('/api/auth/config'));
    this._config.set(config);
    return config;
  }

  /** Probe the current session; safe to call repeatedly. */
  async refreshSession(): Promise<SessionUser | null> {
    try {
      const user = await firstValueFrom(this.http.get<SessionUser>('/api/auth/me'));
      this.setUser(user);
      return user;
    } catch {
      this.setUser(null);
      return null;
    } finally {
      this._loaded.set(true);
    }
  }

  /** Authenticate with local credentials. Throws on failure. */
  async login(credentials: LoginRequest): Promise<SessionUser> {
    const user = await firstValueFrom(this.http.post<SessionUser>('/api/auth/login', credentials));
    this.setUser(user);
    return user;
  }

  /** Kick off the OIDC redirect flow via a full-page navigation. */
  loginWithOidc(): void {
    window.location.href = '/api/auth/oidc/login';
  }

  /** Clear the server session and local state. */
  async logout(): Promise<void> {
    try {
      await firstValueFrom(this.http.post('/api/auth/logout', {}));
    } finally {
      this.setUser(null);
    }
  }

  /** Mirror the session, and apply the theme of the account when there is one. */
  private setUser(user: SessionUser | null): void {
    this._user.set(user);
    this.theme.useAccountTheme(user?.theme ?? null);
  }
}
