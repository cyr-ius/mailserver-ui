import { defineMessages } from '../catalog';

export const login = defineMessages({
  en: {
    'login.signInToContinue': 'Sign in to continue',
    'login.signInWithSso': 'Sign in with SSO',
    'login.noSignInMethodIs': 'No sign-in method is currently enabled.',
    'login.usernameRequired': 'Username is required',
    'login.passwordRequired': 'Password is required',
    'login.configFailed': 'Unable to load authentication configuration.',
    'login.oidcFailed': 'OIDC sign-in failed. Please try again.',
    'login.oidcStateExpired': 'OIDC session expired. Please retry.',
    'login.oidcForbidden': 'Your account is not allowed to access this application.',
    'login.oidcConflict': 'A local account already uses this username. Contact an administrator.',
    'login.oidcDisabled': 'Your account has been deactivated. Contact an administrator.',
    'login.signInFailed': 'Sign-in failed.',
    'login.invalidCredentials': 'Invalid username or password.',
    'login.tooManyAttempts': 'Too many attempts. Please try again later.',
    'login.unableToSignIn': 'Unable to sign in. Please try again.',
  },
  fr: {
    'login.signInToContinue': 'Connectez-vous pour continuer',
    'login.signInWithSso': 'Se connecter avec le SSO',
    'login.noSignInMethodIs': "Aucune méthode de connexion n'est activée.",
    'login.usernameRequired': "Le nom d'utilisateur est obligatoire",
    'login.passwordRequired': 'Le mot de passe est obligatoire',
    'login.configFailed': "Impossible de charger la configuration d'authentification.",
    'login.oidcFailed': 'La connexion OIDC a échoué. Réessayez.',
    'login.oidcStateExpired': 'La session OIDC a expiré. Réessayez.',
    'login.oidcForbidden': "Votre compte n'est pas autorisé à accéder à cette application.",
    'login.oidcConflict':
      "Un compte local utilise déjà ce nom d'utilisateur. Contactez un administrateur.",
    'login.oidcDisabled': 'Votre compte a été désactivé. Contactez un administrateur.',
    'login.signInFailed': 'La connexion a échoué.',
    'login.invalidCredentials': "Nom d'utilisateur ou mot de passe incorrect.",
    'login.tooManyAttempts': 'Trop de tentatives. Réessayez plus tard.',
    'login.unableToSignIn': 'Connexion impossible. Réessayez.',
  },
});
