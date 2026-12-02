# Project memory

## Product intent & audience

- **OOHRENA**: outdoor advertising (OOH) media marketplace connecting brands (buyers) with vendors (media owners).
- Key concepts: verified inventory listings, city-based search, vendor/brand accounts.
- Core pages: landing, marketplace, auth (login/register/forgot/reset), dashboards.

## Brand personality & voice

- Premium, trustworthy, polished — all user-facing surfaces should feel refined and consistent.
- User communicates in Hindi (Roman script); responses should match.

## Visual design & UX direction

- Design system in `styles.css`: navy / saffron / verified color tokens, oklch colors, consistent spacing scale.
- Component kit exports shared `PinLogo` and `Btn` primitives.
- Auth screens (`AuthShell` layout): brand logo + name on card, soft shadow, subtle green-orange brand glow background.
- Landing page polished: hero, search, verified inventory cards, city chips, animations, navy footer with logo, "Product" + "Legal" sections, copyright.
- Marketplace filter/header now production-grade: search + filters in a clean toolbar card (shadow, rounded corners), navy heading with proper hierarchy, dropdowns/checkboxes use canvas background, all controls (Near me, Filters, Shortlist, Compare, List/Map toggle) contained in one tidy card.
- Dashboard pages not yet reviewed.

## Decisions, constraints & rationale

- Prioritize UI polish on most user-facing surfaces first: auth screens done → landing done → marketplace header done → dashboards next.
- Build and type-check must pass after edits (verified after marketplace polish).
- When adding components, verify imports/JSX to avoid follow-up errors.

## Open questions & assumptions

- Dashboard scope and target users (vendor vs brand dashboards) not yet explored — user offered to start next.
- No explicit `.bolt/prompt` provided; all context inferred from codebase and interactions.