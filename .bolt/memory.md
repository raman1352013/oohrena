# Project memory

## Product intent & audience

- **OOHRENA**: outdoor advertising (OOH) media marketplace connecting brands (buyers) with vendors (media owners).
- Key concepts: verified inventory listings, city-based search, vendor/brand accounts.
- Core pages: landing, marketplace, auth (login/register/forgot/reset), dashboards.

## Brand personality & voice

- Premium, trustworthy, polished — sign-in and landing experience should feel as refined as each other.
- User communicates in Hindi (Roman script); responses should match.

## Visual design & UX direction

- Design system in `styles.css`: navy / saffron / verified color tokens, oklch colors, consistent spacing scale.
- Component kit exports shared `PinLogo` and `Btn` primitives.
- Auth screens (`AuthShell` layout): brand logo + name on card, soft shadow, subtle green-orange brand glow background.
- Landing footer: navy brand footer with logo, one-line promise, "Product" section (Explore media / For vendors / For brands) and "Legal" section (Privacy / Terms / Confidentiality), copyright line.
- Landing page already polished: hero, search, verified inventory cards, city chips, animations wired.
- Marketplace header/filter area still plain — candidate for next polish.
- Dashboard pages not yet reviewed.

## Decisions, constraints & rationale

- Prioritize UI polish on most user-facing surfaces first (auth screens, landing footer done; marketplace + dashboards next).
- Build and type-check must pass after edits.
- Footer and auth card edits had import/JSX errors that needed follow-up fixes — verify imports when adding components.

## Open questions & assumptions

- Marketplace filter/header redesign not yet started — awaiting user go-ahead.
- Dashboard scope and target users (vendor vs brand dashboards) not yet explored.
- No explicit `.bolt/prompt` provided; all context inferred from codebase and this turn.