import { ChangeDetectionStrategy, Component, inject } from '@angular/core';

import { BackendHealthService } from '../../core/backend-health.service';
import { TranslatePipe } from '../../core/i18n/translate.pipe';

/**
 * Full-page notice shown while the backend does not answer. It covers the whole
 * shell, retries on its own and lets the user retry at once.
 */
@Component({
  selector: 'app-backend-unavailable',
  imports: [TranslatePipe],
  templateUrl: './backend-unavailable.html',
  styleUrl: './backend-unavailable.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class BackendUnavailable {
  private readonly health = inject(BackendHealthService);

  protected readonly available = this.health.available;
  protected readonly checking = this.health.checking;
  protected readonly secondsToRetry = this.health.secondsToRetry;
  protected readonly attempts = this.health.attempts;

  protected retry(): void {
    void this.health.retryNow();
  }
}
