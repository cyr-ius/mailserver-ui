import {
  ChangeDetectionStrategy,
  Component,
  effect,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { RouterLink, RouterLinkActive } from '@angular/router';

import { AuthService } from '../../core/auth.service';
import { TranslatePipe } from '../../core/i18n/translate.pipe';
import { MessageKey } from '../../core/i18n/messages';
import { MailserverService } from '../../core/mailserver.service';

type SectionName = 'mailbox' | 'mailserver' | 'fail2ban' | 'settings';

/** A submenu link: a catalog key, or a product name that is not translated. */
interface NavItem {
  path: string;
  key?: MessageKey;
  text?: string;
}

const MAILSERVER_LINKS_BEFORE_LDAP: NavItem[] = [
  { path: '/mailserver/relay', key: 'nav.smtpRelay' },
  { path: '/mailserver/postfix', key: 'nav.postfixOverrides' },
  { path: '/mailserver/dovecot', text: 'Dovecot' },
  { path: '/mailserver/aliases', key: 'nav.aliases' },
  { path: '/mailserver/sieve', key: 'nav.sieveFilters' },
  { path: '/mailserver/spam', key: 'nav.spamFilter' },
  { path: '/mailserver/rspamd', text: 'Rspamd' },
];

const MAILSERVER_LINKS_AFTER_LDAP: NavItem[] = [
  { path: '/mailserver/dkim', text: 'DKIM' },
  { path: '/mailserver/dns', key: 'nav.dnsRecords' },
  { path: '/mailserver/restrictions', key: 'nav.restrictions' },
  { path: '/mailserver/tls', key: 'nav.tlsCertificate' },
  { path: '/mailserver/logs', key: 'nav.mailLog' },
  { path: '/mailserver/environment', key: 'nav.environment' },
];

const SETTINGS_LINKS: NavItem[] = [
  { path: '/settings/oidc', key: 'nav.oidcSso' },
  { path: '/settings/mail', key: 'nav.mailConnector' },
  { path: '/users', key: 'nav.users' },
  { path: '/audit', key: 'nav.auditLog' },
];

/** The navigation rail: sections shown according to the role, collapsible to icons. */
@Component({
  selector: 'app-sidebar',
  imports: [RouterLink, RouterLinkActive, TranslatePipe],
  templateUrl: './sidebar.html',
  styleUrl: './sidebar.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Sidebar {
  private readonly auth = inject(AuthService);
  private readonly mailserver = inject(MailserverService);

  readonly collapsed = input.required<boolean>();
  /** Asks the shell to collapse or expand the sidebar, which owns and stores that state. */
  readonly collapseToggled = output<void>();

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

  protected readonly mailserverLinksBeforeLdap = MAILSERVER_LINKS_BEFORE_LDAP;
  protected readonly mailserverLinksAfterLdap = MAILSERVER_LINKS_AFTER_LDAP;
  protected readonly settingsLinks = SETTINGS_LINKS;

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

  protected toggleSection(section: SectionName): void {
    // On the rail the submenu is a hover flyout, so toggling it would look inert.
    // Clicking an icon expands the sidebar onto that section instead.
    if (this.collapsed()) {
      this.collapseToggled.emit();
      this.sections.update(state => ({ ...state, [section]: true }));
      return;
    }

    this.sections.update(state => ({
      ...state,
      [section]: !state[section],
    }));
  }
}
