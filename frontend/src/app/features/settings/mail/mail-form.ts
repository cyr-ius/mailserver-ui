/** Form shape for the mail page (mirrors MailSettingsUpdate). */
export interface MailForm {
  enabled: boolean;
  host: string;
  port: number;
  username: string;
  /** Left empty keeps the stored password unchanged. */
  password: string;
  use_tls: boolean;
  use_ssl: boolean;
  from_address: string;
  recipients: string;
  notify_auth_events: boolean;
  notify_audit_events: boolean;
}

export const EMPTY_MAIL: MailForm = {
  enabled: false,
  host: '',
  port: 587,
  username: '',
  password: '',
  use_tls: true,
  use_ssl: false,
  from_address: '',
  recipients: '',
  notify_auth_events: false,
  notify_audit_events: false,
};
