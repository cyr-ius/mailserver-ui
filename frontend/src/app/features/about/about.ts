import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  OnInit,
  signal,
} from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { firstValueFrom } from 'rxjs';

import { AuthService } from '../../core/auth.service';
import { Message, msg } from '../../core/i18n/i18n.service';
import { TranslatePipe } from '../../core/i18n/translate.pipe';

/** Body of `/api/health`. */
interface HealthResponse {
  status: string;
  app: string;
  version: string;
}

/** Body of `/api/about/update`: the latest release, looked up by the backend. */
interface UpdateInfo {
  checked: boolean;
  tag_name: string | null;
  html_url: string | null;
}

/** The latest release as the page shows it. */
interface LatestRelease {
  tag_name: string;
  html_url: string;
}

@Component({
  selector: 'app-about',
  imports: [TranslatePipe],
  templateUrl: './about.html',
  styleUrl: './about.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class About implements OnInit {
  private readonly http = inject(HttpClient);

  /** False when UPDATE_CHECK_ENABLED=false: the backend never queries GitHub. */
  protected readonly updateCheckEnabled = inject(AuthService).updateCheckEnabled;
  /** The Swagger link is shown only when SWAGGER_ENABLED=true. */
  protected readonly swaggerEnabled = inject(AuthService).swaggerEnabled;
  protected readonly docsUrl = 'https://cyr-ius.github.io/mailserver-ui/';

  protected readonly appVersion = signal('Development');
  protected readonly checkingUpdate = signal(false);
  protected readonly error = signal<Message | null>(null);
  protected readonly latestRelease = signal<LatestRelease | null>(null);

  protected readonly repo = signal('cyr-ius/mailserver-ui');
  protected readonly repoUrl = computed(() => `https://github.com/${this.repo()}`);
  protected readonly issueUrl = computed(
    () =>
      `https://github.com/${this.repo()}/issues/new?title=${encodeURIComponent('[Bug] ')}&body=${encodeURIComponent(
        `Version: ${this.appVersion()}\n\nDescribe the issue:\n`
      )}`
  );

  protected readonly updateAvailable = computed(() => {
    const tag = this.latestRelease()?.tag_name ?? '';
    return tag ? this.isNewerVersion(tag, this.appVersion()) : false;
  });

  ngOnInit(): void {
    void this.loadVersion();
  }

  private async loadVersion(): Promise<void> {
    try {
      const res = await firstValueFrom(this.http.get<HealthResponse>('/api/health'));
      this.appVersion.set(res?.version ?? 'Development');
    } catch {
      this.appVersion.set('Development');
    }
  }

  protected async checkForUpdate(): Promise<void> {
    if (!this.updateCheckEnabled()) return;
    this.checkingUpdate.set(true);
    this.error.set(null);
    this.latestRelease.set(null);
    try {
      const info = await firstValueFrom(this.http.get<UpdateInfo>('/api/about/update'));
      if (!info.checked || !info.tag_name || !info.html_url) throw new Error('update check');
      this.latestRelease.set({ tag_name: info.tag_name, html_url: info.html_url });
    } catch {
      this.error.set(msg('about.updateCheckFailed'));
    } finally {
      this.checkingUpdate.set(false);
    }
  }

  private normalizeVersion(version: string): number[] {
    return version
      .replace(/^v/i, '')
      .split('.')
      .map(part => Number.parseInt(part.replace(/\D.*/, ''), 10))
      .filter(part => Number.isFinite(part));
  }

  private isNewerVersion(remote: string, local: string): boolean {
    const r = this.normalizeVersion(remote);
    const l = this.normalizeVersion(local);
    const maxLength = Math.max(r.length, l.length);
    for (let i = 0; i < maxLength; i += 1) {
      const rv = r[i] ?? 0;
      const lv = l[i] ?? 0;
      if (rv > lv) return true;
      if (rv < lv) return false;
    }
    return false;
  }
}
