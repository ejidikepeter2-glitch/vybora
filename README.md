# VYBORA

**Connect. Share. Compete.**

VYBORA is a mobile-first social community and gaming platform prototype built with React, TypeScript and Vite.

## Run locally

```bash
npm install
npm run dev
```

## Checks

```bash
npm run typecheck
npm run build
```

## Current stage

This first version is a front-end prototype. It includes a responsive social feed, sample stories, a post composer, reaction toggles, search filtering, navigation states, and light/dark themes.

The displayed profiles and posts are sample content. Authentication, persistent posts, messaging, calls, media uploads, notifications, moderation, tournaments, and the virtual-coin system are not connected yet. Do not treat the demo controls as production services.

## Planned architecture

- React + TypeScript + Vite
- Firebase Authentication and Firestore for accounts and social data
- Firebase Storage or another approved storage provider for media
- Server-verified permissions and moderation actions
- Skill-based games and non-cash virtual coins only in the initial release

Virtual Coins are intended to be non-transferable, non-redeemable, and have no cash value. No real-money betting, withdrawals, or cash-equivalent prizes are part of the initial scope.

## Project separation

VYBORA is an independent project. It does not modify or replace LA2 Coaching Center.