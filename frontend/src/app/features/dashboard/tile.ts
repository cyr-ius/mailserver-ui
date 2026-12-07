import { Message } from '../../core/i18n/i18n.service';

/**
 * One dashboard tile. Every tile is backed by a different endpoint, several of
 * which shell into the mailserver container and can fail on their own, so each
 * carries its own state: a broken fail2ban must not blank out the mailbox count.
 */
export interface Tile<T> {
  data: T | null;
  error: Message | null;
  loading: boolean;
}
