import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { firstValueFrom } from 'rxjs';

import {
  Alias,
  AliasCreateRequest,
  Mailbox,
  MailboxCreateRequest,
  MailboxFeatures,
  MailboxFolder,
  MailboxMessage,
  MailboxMessagePage,
  MailboxPasswordUpdateRequest,
  MailboxSieveScript,
  MailboxSieveScriptUpdateRequest,
  MailboxUsageSummary,
  QuotaUpdateRequest,
} from './mailbox.models';

/**
 * Access to the mailbox-management API (admin only). Wraps the CRUD calls
 * against docker-mailserver accounts, quotas, aliases and personal Sieve
 * filters; callers own the resulting data.
 */
@Injectable({ providedIn: 'root' })
export class MailboxesService {
  private readonly http = inject(HttpClient);

  /** List all mail accounts. */
  async list(): Promise<Mailbox[]> {
    return firstValueFrom(this.http.get<Mailbox[]>('/api/mailboxes'));
  }

  /** Report the mailserver toggles bearing on mailbox management. */
  async features(): Promise<MailboxFeatures> {
    return firstValueFrom(this.http.get<MailboxFeatures>('/api/mailboxes/features'));
  }

  /** Report the disk each mail account really occupies (asks Dovecot). */
  async usage(): Promise<MailboxUsageSummary> {
    return firstValueFrom(this.http.get<MailboxUsageSummary>('/api/mailboxes/usage'));
  }

  /** Create a new mail account, optionally with a quota. */
  async create(email: string, password: string, quota?: string | null): Promise<Mailbox> {
    const body: MailboxCreateRequest = { email, password, quota: quota || null };
    return firstValueFrom(this.http.post<Mailbox>('/api/mailboxes', body));
  }

  /** Reset the password of an existing mail account. */
  async resetPassword(email: string, newPassword: string): Promise<Mailbox> {
    const body: MailboxPasswordUpdateRequest = { new_password: newPassword };
    return firstValueFrom(
      this.http.patch<Mailbox>(`/api/mailboxes/${encodeURIComponent(email)}/password`, body)
    );
  }

  /** Set (or clear, with null) the quota of a mail account. */
  async setQuota(email: string, quota: string | null): Promise<Mailbox> {
    const body: QuotaUpdateRequest = { quota: quota || null };
    return firstValueFrom(
      this.http.put<Mailbox>(`/api/mailboxes/${encodeURIComponent(email)}/quota`, body)
    );
  }

  /** Delete a mail account. */
  async delete(email: string): Promise<void> {
    await firstValueFrom(this.http.delete<void>(`/api/mailboxes/${encodeURIComponent(email)}`));
  }

  /** List the aliases forwarding to a mail account. */
  async listAliases(email: string): Promise<Alias[]> {
    return firstValueFrom(
      this.http.get<Alias[]>(`/api/mailboxes/${encodeURIComponent(email)}/aliases`)
    );
  }

  /** Add an alias forwarding to a mail account. */
  async addAlias(email: string, alias: string): Promise<Alias> {
    const body: AliasCreateRequest = { alias };
    return firstValueFrom(
      this.http.post<Alias>(`/api/mailboxes/${encodeURIComponent(email)}/aliases`, body)
    );
  }

  /** Remove an alias forwarding to a mail account. */
  async deleteAlias(email: string, alias: string): Promise<void> {
    await firstValueFrom(
      this.http.delete<void>(
        `/api/mailboxes/${encodeURIComponent(email)}/aliases/${encodeURIComponent(alias)}`
      )
    );
  }

  /** Return the personal Sieve filter of a mail account (empty when it has none). */
  async getSieveScript(email: string): Promise<MailboxSieveScript> {
    return firstValueFrom(
      this.http.get<MailboxSieveScript>(`/api/mailboxes/${encodeURIComponent(email)}/sieve`)
    );
  }

  /** Replace the personal Sieve filter of a mail account; an empty script removes it. */
  async setSieveScript(email: string, content: string): Promise<MailboxSieveScript> {
    const body: MailboxSieveScriptUpdateRequest = { content };
    return firstValueFrom(
      this.http.put<MailboxSieveScript>(`/api/mailboxes/${encodeURIComponent(email)}/sieve`, body)
    );
  }

  /** Remove the personal Sieve filter of a mail account. */
  async deleteSieveScript(email: string): Promise<void> {
    await firstValueFrom(
      this.http.delete<void>(`/api/mailboxes/${encodeURIComponent(email)}/sieve`)
    );
  }

  /** List the folders of a mail account (admin only, when enabled). */
  async listFolders(email: string): Promise<MailboxFolder[]> {
    return firstValueFrom(
      this.http.get<MailboxFolder[]>(`/api/mailboxes/${encodeURIComponent(email)}/folders`)
    );
  }

  /** List one page of the messages of a folder, the latest first. */
  async listMessages(
    email: string,
    folder: string,
    limit: number,
    offset: number
  ): Promise<MailboxMessagePage> {
    return firstValueFrom(
      this.http.get<MailboxMessagePage>(`/api/mailboxes/${encodeURIComponent(email)}/messages`, {
        params: { folder, limit, offset },
      })
    );
  }

  /** Return one message as plain text, without marking it as read. */
  async getMessage(email: string, folder: string, uid: number): Promise<MailboxMessage> {
    return firstValueFrom(
      this.http.get<MailboxMessage>(`/api/mailboxes/${encodeURIComponent(email)}/messages/${uid}`, {
        params: { folder },
      })
    );
  }
}
