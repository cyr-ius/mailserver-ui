import {
  ChangeDetectionStrategy,
  Component,
  DOCUMENT,
  computed,
  effect,
  inject,
  signal,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';

import { AuthService } from './core/auth.service';
import { TranslatePipe } from './core/i18n/translate.pipe';
import { MailserverService } from './core/mailserver.service';
import { BackendUnavailable } from './shared/backend-unavailable/backend-unavailable';
import { PendingActionsBell } from './layout/pending-actions-bell/pending-actions-bell';
import { SessionExpiredModal } from './layout/session-expired-modal/session-expired-modal';
import { UserMenu } from './layout/user-menu/user-menu';

const SIDEBAR_STORAGE_KEY = 'mailserver-ui-sidebar-collapsed';

/** Matches the `md` breakpoint below which the sidebar becomes an overlay. */
const DESKTOP_MIN_WIDTH = 768;

@Component({
  selector: 'app-root',
  imports: [
    CommonModule,
    RouterOutlet,
    RouterLink,
    RouterLinkActive,
    BackendUnavailable,
    PendingActionsBell,
    SessionExpiredModal,
    UserMenu,
    TranslatePipe,
  ],
  templateUrl: './app.html',
  changeDetection: ChangeDetectionStrategy.Eager,
  styleUrl: './app.css',
})
export class App {
  private readonly auth = inject(AuthService);
  private readonly mailserver = inject(MailserverService);
  private readonly window = inject(DOCUMENT).defaultView;

  protected readonly isAuthenticated = computed(() => this.auth.user() !== null);
  protected readonly isAdmin = this.auth.isAdmin;
  protected readonly canManageMailboxes = this.auth.canManageMailboxes;
  /**
   * Whether accounts come from a directory. The LDAP maps are inert under any
   * other provisioner, so the link to them only appears when they are read.
   */
  protected readonly usesLdap = signal(false);
  protected readonly sections = signal({
    mailbox: true,
    mailserver: false,
    fail2ban: false,
    settings: false,
  });
  protected readonly sidebarCollapsed = signal(this.readCollapsed());

  constructor() {
    effect(() => {
      if (!this.isAdmin()) {
        this.usesLdap.set(false);
        return;
      }
      void this.loadProvisioner();
    });
  }

  /**
   * Read the provisioner once per session. It is baked into the mailserver
   * container at startup, and an unreachable container simply hides the link.
   */
  private async loadProvisioner(): Promise<void> {
    try {
      const environment = await this.mailserver.getEnvironment();
      this.usesLdap.set(environment.account_provisioner.toUpperCase() === 'LDAP');
    } catch {
      this.usesLdap.set(false);
    }
  }

  protected toggleSection(section: 'mailbox' | 'mailserver' | 'fail2ban' | 'settings'): void {
    // On the rail the submenu is a hover flyout, so toggling it would look inert.
    // Clicking an icon expands the sidebar onto that section instead.
    if (this.sidebarCollapsed()) {
      this.toggleSidebar();
      this.sections.update(state => ({ ...state, [section]: true }));
      return;
    }

    this.sections.update(state => ({
      ...state,
      [section]: !state[section],
    }));
  }

  protected toggleSidebar(): void {
    const collapsed = !this.sidebarCollapsed();
    this.sidebarCollapsed.set(collapsed);
    this.persistCollapsed(collapsed);
  }

  /** On phones the sidebar overlays the page, so it starts closed whatever was stored. */
  private readCollapsed(): boolean {
    const width = this.window?.innerWidth ?? DESKTOP_MIN_WIDTH;
    if (width < DESKTOP_MIN_WIDTH) {
      return true;
    }
    try {
      return this.window?.localStorage.getItem(SIDEBAR_STORAGE_KEY) === 'true';
    } catch {
      return false;
    }
  }

  private persistCollapsed(collapsed: boolean): void {
    try {
      this.window?.localStorage.setItem(SIDEBAR_STORAGE_KEY, String(collapsed));
    } catch {
      // The collapsed state still applies for the current session.
    }
  }
}
