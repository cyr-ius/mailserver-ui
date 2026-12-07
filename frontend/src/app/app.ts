import {
  ChangeDetectionStrategy,
  Component,
  DOCUMENT,
  computed,
  inject,
  signal,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { toSignal } from '@angular/core/rxjs-interop';
import {
  NavigationCancel,
  NavigationEnd,
  NavigationError,
  Router,
  RouterOutlet,
} from '@angular/router';
import { filter, map } from 'rxjs';

import { AuthService } from './core/auth.service';
import { BackendUnavailable } from './shared/backend-unavailable/backend-unavailable';
import { PendingActionsBell } from './layout/pending-actions-bell/pending-actions-bell';
import { SessionExpiredModal } from './layout/session-expired-modal/session-expired-modal';
import { TranslatePipe } from './core/i18n/translate.pipe';
import { Sidebar } from './layout/sidebar/sidebar';
import { UserMenu } from './layout/user-menu/user-menu';

/** The only page drawn without the sidebar and header. */
const LOGIN_PATH = '/login';

const SIDEBAR_STORAGE_KEY = 'mailserver-ui-sidebar-collapsed';

/** Matches the `md` breakpoint below which the sidebar becomes an overlay. */
const DESKTOP_MIN_WIDTH = 768;

@Component({
  selector: 'app-root',
  imports: [
    CommonModule,
    RouterOutlet,
    BackendUnavailable,
    PendingActionsBell,
    SessionExpiredModal,
    UserMenu,
    Sidebar,
    TranslatePipe,
  ],
  templateUrl: './app.html',
  changeDetection: ChangeDetectionStrategy.Eager,
  styleUrl: './app.css',
})
export class App {
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly window = inject(DOCUMENT).defaultView;

  /**
   * Whether the settled route is the login page; null until a navigation settles.
   * Read once the navigation is over, so the chrome changes with the page it
   * frames: never while a sign-in or a sign-out is still moving to it.
   */
  private readonly onLoginPage = toSignal(
    this.router.events.pipe(
      filter(
        event =>
          event instanceof NavigationEnd ||
          event instanceof NavigationCancel ||
          event instanceof NavigationError
      ),
      map(() => this.router.url.split(/[?#]/)[0] === LOGIN_PATH)
    ),
    { initialValue: null }
  );

  /** The sidebar and header frame every page but the login page. */
  protected readonly showShell = computed(() => {
    const onLogin = this.onLoginPage();
    return onLogin === null ? this.auth.user() !== null : !onLogin;
  });
  protected readonly isAdmin = this.auth.isAdmin;
  protected readonly sidebarCollapsed = signal(this.readCollapsed());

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
