import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';

import { AuthService } from '../../core/auth.service';
import { UsersService } from '../../core/users.service';
import { Role, User, roleLabel } from '../../core/auth.models';
import { Message, msg } from '../../core/i18n/i18n.service';
import { LocalDatePipe, TranslatePipe } from '../../core/i18n/translate.pipe';
import { ProfilePassword } from './profile-password';
import { ProfileTokens } from './profile-tokens';

/** Bootstrap contextual colour per role, most privileged first in the UI. */
const ROLE_BADGE: Record<Role, string> = {
  admin: 'text-bg-danger',
  mailbox_manager: 'text-bg-primary',
  guest: 'text-bg-secondary',
};

/** Self-service page: account details and password rotation for the current user. */
@Component({
  selector: 'app-profile',
  imports: [TranslatePipe, LocalDatePipe, ProfilePassword, ProfileTokens],
  templateUrl: './profile.html',
  styleUrl: './profile.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Profile {
  private readonly usersService = inject(UsersService);
  private readonly auth = inject(AuthService);

  /** Tokens are hidden when the backend rejects them (PATS_ENABLED=false). */
  protected readonly patsEnabled = this.auth.patsEnabled;

  protected readonly profile = signal<User | null>(null);
  protected readonly loading = signal(true);
  protected readonly loadError = signal<Message | null>(null);

  protected readonly roleLabel = roleLabel;

  /** The password form is useless for accounts whose credentials live in the IdP. */
  protected readonly isLocalAccount = computed(() => this.profile()?.provider === 'local');

  constructor() {
    void this.loadProfile();
  }

  protected roleBadge(role: Role): string {
    return ROLE_BADGE[role] ?? 'text-bg-secondary';
  }

  private async loadProfile(): Promise<void> {
    this.loading.set(true);
    this.loadError.set(null);
    try {
      this.profile.set(await this.usersService.me());
    } catch {
      this.loadError.set(msg('profile.loadFailed'));
    } finally {
      this.loading.set(false);
    }
  }
}
