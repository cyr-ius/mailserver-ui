import { DOCUMENT, DestroyRef, Injectable, inject, signal } from '@angular/core';
import { HttpBackend, HttpClient } from '@angular/common/http';
import { firstValueFrom, timeout } from 'rxjs';

/** A probe that takes longer than this counts as a failure. */
const PROBE_TIMEOUT_MS = 5000;

/** Delays between two reconnection attempts, in seconds; the last one repeats. */
const RETRY_DELAYS_S = [2, 5, 10, 20, 30];

/**
 * Tracks whether the backend answers. The frontend probes `/api/health` at
 * bootstrap; when the probe fails, or an API call later finds the server
 * unreachable, the shell shows the "Backend unavailable" page and this service
 * retries on its own until the backend is back.
 *
 * The probe uses an `HttpClient` built on `HttpBackend`, which skips the
 * interceptors: a failed probe must not report itself again.
 */
@Injectable({ providedIn: 'root' })
export class BackendHealthService {
  private readonly http = new HttpClient(inject(HttpBackend));
  private readonly location = inject(DOCUMENT).location;

  /** The URL the user opened, before any guard redirected for lack of a backend. */
  private readonly initialUrl = this.location.href;

  private readonly _available = signal(true);
  private readonly _checking = signal(false);
  private readonly _secondsToRetry = signal(0);
  private readonly _attempts = signal(0);

  /** False while the backend is unreachable. */
  readonly available = this._available.asReadonly();
  /** True while a probe is in flight. */
  readonly checking = this._checking.asReadonly();
  /** Seconds before the next automatic attempt. */
  readonly secondsToRetry = this._secondsToRetry.asReadonly();
  /** Failed reconnection attempts since the backend went away. */
  readonly attempts = this._attempts.asReadonly();

  /** Whether the backend was already down when the application started. */
  private downAtStartup = false;
  private countdown: ReturnType<typeof setInterval> | null = null;

  constructor() {
    inject(DestroyRef).onDestroy(() => this.stopCountdown());
  }

  /** Probe the backend once at bootstrap; never throws. */
  async checkAtStartup(): Promise<void> {
    if (!(await this.probe())) {
      this.downAtStartup = true;
      this.markUnavailable();
    }
  }

  /** Record that an API call could not reach the server, and start reconnecting. */
  reportUnreachable(): void {
    if (this._available()) {
      this.markUnavailable();
    }
  }

  /** Try to reconnect now instead of waiting for the countdown. */
  async retryNow(): Promise<void> {
    if (this._checking()) {
      return;
    }
    this.stopCountdown();
    if (await this.probe()) {
      this.recover();
      return;
    }
    this._attempts.update((count) => count + 1);
    this.scheduleRetry();
  }

  private markUnavailable(): void {
    this._available.set(false);
    this._attempts.set(0);
    this.scheduleRetry();
  }

  private recover(): void {
    if (this.downAtStartup) {
      // Bootstrap ran without a backend: the guards sent the user to the login
      // page and nothing was loaded. Starting over on the URL they opened is
      // the only way to get a consistent state.
      this.location.assign(this.initialUrl);
      return;
    }
    // A mid-session outage leaves the page as it was, unsaved input included.
    this._available.set(true);
  }

  private scheduleRetry(): void {
    const index = Math.min(this._attempts(), RETRY_DELAYS_S.length - 1);
    this._secondsToRetry.set(RETRY_DELAYS_S[index]);
    this.stopCountdown();
    this.countdown = setInterval(() => {
      const left = this._secondsToRetry() - 1;
      this._secondsToRetry.set(Math.max(left, 0));
      if (left <= 0) {
        void this.retryNow();
      }
    }, 1000);
  }

  private stopCountdown(): void {
    if (this.countdown !== null) {
      clearInterval(this.countdown);
      this.countdown = null;
    }
  }

  private async probe(): Promise<boolean> {
    this._checking.set(true);
    try {
      await firstValueFrom(this.http.get('/api/health').pipe(timeout(PROBE_TIMEOUT_MS)));
      return true;
    } catch {
      return false;
    } finally {
      this._checking.set(false);
    }
  }
}
