import { LANGUAGES, Language } from '../catalog';
import { common } from './common';
import { layout } from './layout';
import { login } from './login';
import { nav } from './nav';

/** Catalogs of every screen: one file per screen, its keys prefixed by the screen name. */
const CATALOGS = [common, layout, login, nav] as const;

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
