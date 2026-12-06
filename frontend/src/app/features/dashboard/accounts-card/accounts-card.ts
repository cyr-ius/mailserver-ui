import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { RouterLink } from '@angular/router';

import { User } from '../../../core/auth.models';
import { Tile } from '../tile';
import { TranslatePipe } from '../../../core/i18n/translate.pipe';

/** The application accounts, which two endpoints have to be joined to describe. */
export interface AccountsOverview {
  users: User[];
  groupCount: number;
}

/** Dashboard tile: who can sign in to this UI. */
@Component({
  selector: 'app-accounts-card',
  imports: [RouterLink, TranslatePipe],
  templateUrl: './accounts-card.html',
  styleUrl: './accounts-card.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AccountsCard {
  readonly tile = input.required<Tile<AccountsOverview>>();

  protected readonly oidcUserCount = computed(
    () => (this.tile().data?.users ?? []).filter(u => u.provider === 'oidc').length
  );

  protected readonly adminCount = computed(
    () => (this.tile().data?.users ?? []).filter(u => u.effective_role === 'admin').length
  );
}
