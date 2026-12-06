import { Message, msg, serverDetail } from './i18n/i18n.service';
import type { MessageKey } from './i18n/messages';

/** Families an audited action belongs to, as recorded by the backend. */
export const AUDIT_CATEGORIES = ['auth', 'user', 'settings', 'pat', 'mailserver'] as const;
export type AuditCategory = (typeof AUDIT_CATEGORIES)[number];

export type AuditStatus = 'success' | 'failure';

const CATEGORY_LABELS: Record<AuditCategory, MessageKey> = {
  auth: 'audit.categoryAuth',
  user: 'audit.categoryUser',
  settings: 'audit.categorySettings',
  pat: 'audit.categoryPat',
  mailserver: 'audit.categoryMailserver',
};

/** Human-readable name of an audit category, for filters and badges; an unknown one as sent. */
export function categoryLabel(category: string): Message {
  const key = CATEGORY_LABELS[category as AuditCategory];
  return key ? msg(key) : serverDetail(category);
}

/** One entry of the audit trail, as returned by GET /api/audit. */
export interface AuditEntry {
  id: number;
  created_at: string;
  actor: string;
  category: string;
  action: string;
  target: string;
  status: AuditStatus;
  detail: string;
  ip: string;
}

/** A page of entries; `total` counts every row matching the active filters. */
export interface AuditPage {
  items: AuditEntry[];
  total: number;
}

/** Filters accepted by GET /api/audit. Empty strings mean "no filter". */
/** Columns the backend can sort the audit trail on. */
export const AUDIT_SORT_COLUMNS = ['time', 'actor', 'action', 'target', 'status', 'ip'] as const;
export type AuditSortColumn = (typeof AUDIT_SORT_COLUMNS)[number];

export interface AuditQuery {
  actor?: string;
  action?: string;
  category?: string;
  status?: string;
  /** Free text searched in the actor, action, target, detail and address. */
  q?: string;
  sort?: AuditSortColumn;
  order?: 'asc' | 'desc';
  limit?: number;
  offset?: number;
}
