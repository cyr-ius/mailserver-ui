import {
  ApplicationConfig,
  inject,
  provideAppInitializer,
  provideBrowserGlobalErrorListeners,
} from '@angular/core';
import { TitleStrategy, provideRouter, withComponentInputBinding } from '@angular/router';
import {
  provideHttpClient,
  withFetch,
  withInterceptors,
  withXsrfConfiguration,
} from '@angular/common/http';

import { routes } from './app.routes';
import { AuthService } from './core/auth.service';
import { backendHealthInterceptor } from './core/backend-health.interceptor';
import { BackendHealthService } from './core/backend-health.service';
import { I18nTitleStrategy } from './core/i18n/title.strategy';
import { credentialsInterceptor } from './core/credentials.interceptor';
import { sessionExpiryInterceptor } from './core/session-expiry.interceptor';
import { ThemeService } from './core/theme.service';

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    // Route parameters and data reach the components as their inputs.
    provideRouter(routes, withComponentInputBinding()),
    // Route titles are message keys, translated in the language of the interface.
    { provide: TitleStrategy, useClass: I18nTitleStrategy },
    provideHttpClient(
      withFetch(),
      withInterceptors([
        credentialsInterceptor,
        backendHealthInterceptor,
        sessionExpiryInterceptor,
      ]),
      // The backend checks this double-submit token on every state-changing
      // request carrying the session cookie (CSRF protection).
      withXsrfConfiguration({ cookieName: 'XSRF-TOKEN', headerName: 'X-XSRF-TOKEN' })
    ),
    // Instantiate at bootstrap so `auto` starts tracking the system preference
    // even on screens that never render the theme toggle.
    provideAppInitializer(() => {
      inject(ThemeService);
    }),
    // Probe the backend before anything else asks it: when it does not answer,
    // the shell shows the "Backend unavailable" page and keeps reconnecting.
    provideAppInitializer(() => inject(BackendHealthService).checkAtStartup()),
    // The auth capabilities gate what the UI may offer (tokens, login methods),
    // so they are fetched once at bootstrap rather than by the login page alone:
    // landing straight on /profile must know them too. A failure here is not
    // fatal — the guards still decide what the user can reach.
    provideAppInitializer(() => {
      const auth = inject(AuthService);
      return auth.loadConfig().catch(() => null);
    }),
  ],
};
