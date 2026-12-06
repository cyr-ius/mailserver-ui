import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { RouterLink } from '@angular/router';

import { MailserverEnvironment } from '../../../core/mailserver.models';
import { Tile } from '../tile';
import { TranslatePipe } from '../../../core/i18n/translate.pipe';

/** Dashboard tile: how the container was started, which explains a missing feature. */
@Component({
  selector: 'app-environment-card',
  imports: [RouterLink, TranslatePipe],
  templateUrl: './environment-card.html',
  styleUrl: './environment-card.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class EnvironmentCard {
  readonly tile = input.required<Tile<MailserverEnvironment>>();

  /** Contradictions between the container's environment variables, worst first. */
  protected readonly environmentWarnings = computed(() => this.tile().data?.warnings ?? []);

  protected readonly hasDangerWarning = computed(() =>
    this.environmentWarnings().some(warning => warning.level === 'danger')
  );
}
