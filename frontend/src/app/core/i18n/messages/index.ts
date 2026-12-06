import { LANGUAGES, Language } from '../catalog';
import { about } from './about';
import { aliases } from './aliases';
import { audit } from './audit';
import { common } from './common';
import { dashboard } from './dashboard';
import { dkim } from './dkim';
import { dns } from './dns';
import { dovecot } from './dovecot';
import { environment } from './environment';
import { fail2ban } from './fail2ban';
import { layout } from './layout';
import { ldap } from './ldap';
import { login } from './login';
import { logs } from './logs';
import { mailboxes } from './mailboxes';
import { mailSettings } from './mailSettings';
import { nav } from './nav';
import { oidc } from './oidc';
import { postfix } from './postfix';
import { profile } from './profile';
import { queue } from './queue';
import { relay } from './relay';
import { restrictions } from './restrictions';
import { rspamd } from './rspamd';
import { sieve } from './sieve';
import { spam } from './spam';
import { tls } from './tls';
import { users } from './users';

/** Catalogs of every screen: one file per screen, its keys prefixed by the screen name. */
const CATALOGS = [
  about,
  aliases,
  audit,
  common,
  dashboard,
  dkim,
  dns,
  dovecot,
  environment,
  fail2ban,
  layout,
  ldap,
  login,
  logs,
  mailboxes,
  mailSettings,
  nav,
  oidc,
  postfix,
  profile,
  queue,
  relay,
  restrictions,
  rspamd,
  sieve,
  spam,
  tls,
  users,
] as const;

type KeysOf<C> = C extends { en: Record<infer K, string> } ? K : never;

/** Every message key of the interface: a template or a component using another is an error. */
export type MessageKey = KeysOf<(typeof CATALOGS)[number]>;

/** Messages of every language, all catalogs merged. */
export const MESSAGES = Object.fromEntries(
  LANGUAGES.map(language => [
    language,
    Object.assign({}, ...CATALOGS.map(catalog => catalog[language])),
  ])
) as Record<Language, Record<MessageKey, string>>;
