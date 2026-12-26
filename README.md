# VYBORA

VYBORA authentication milestone built with React, TypeScript, Vite and Firebase Authentication.

## Included
- Email/password registration and sign-in
- Google sign-in using Firebase redirect flow
- Password reset
- Email verification before TOTP enrollment
- Recent reauthentication before TOTP enrollment
- TOTP multi-factor enrollment using a QR code or manual setup key
- Six-digit Google Authenticator challenge at sign-in

## Required Firebase setup
1. Create a separate Firebase project for VYBORA.
2. Enable Email/Password and Google under Authentication sign-in providers.
3. Enable TOTP multi-factor authentication using Firebase Authentication with Identity Platform. TOTP MFA requires the applicable Identity Platform upgrade.
4. Add the Firebase web app values as VITE_FIREBASE_API_KEY, VITE_FIREBASE_AUTH_DOMAIN, VITE_FIREBASE_PROJECT_ID and VITE_FIREBASE_APP_ID environment variables.
5. Add localhost and your production hostname to Authentication authorized domains. Email verification is required before TOTP enrollment; users must reauthenticate before adding an authenticator.

Never commit .env.local, service-account JSON, private keys or server secrets.

The social feed, messaging, storage, gaming, moderation and admin services remain separate implementation milestones. This authentication screen does not invent sample users or posts.

Arcade bot policy: Poker tables support at most one House Bot, added by the table host before a hand begins. Jack n Mate supports at most one preselected House Bot per round. Bots use virtual game stacks and do not debit a player wallet.
