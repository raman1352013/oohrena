# Workflows — status transitions

Generated 2026-12-26 by `apps/api/scripts/gen-docs.ts` from the `*_TRANSITIONS` tables in `packages/shared/src`. **Do not edit by hand** — change the code and run `npm run docs:gen -w @oohrena/api`.

Every status change goes through one of these tables on the server; any other jump answers **409 INVALID_TRANSITION**. Each change is audited with the person, the time and (for reject / cancel / override) the reason. Rendered by GitHub as Mermaid state diagrams.

## all clear (`ALL_CLEAR_TRANSITIONS`)

| From | Can move to |
|---|---|
| `due` | `submitted`, `overdue`, `cancelled` |
| `overdue` | `submitted`, `escalated`, `due`, `cancelled` |
| `escalated` | `submitted`, `cancelled` |
| `submitted` | `verified`, `rejected`, `cancelled` |
| `rejected` | `submitted`, `overdue`, `cancelled` |
| `verified` | — (final) |
| `cancelled` | — (final) |

```mermaid
stateDiagram-v2
  due --> submitted
  due --> overdue
  due --> cancelled
  overdue --> submitted
  overdue --> escalated
  overdue --> due
  overdue --> cancelled
  escalated --> submitted
  escalated --> cancelled
  submitted --> verified
  submitted --> rejected
  submitted --> cancelled
  rejected --> submitted
  rejected --> overdue
  rejected --> cancelled
```

## booking (`BOOKING_TRANSITIONS`)

| From | Can move to |
|---|---|
| `draft` | `confirmed`, `cancelled` |
| `confirmed` | `live`, `cancelled` |
| `live` | `completed` |
| `completed` | `closed` |
| `closed` | — (final) |
| `cancelled` | — (final) |

```mermaid
stateDiagram-v2
  draft --> confirmed
  draft --> cancelled
  confirmed --> live
  confirmed --> cancelled
  live --> completed
  completed --> closed
```

## city (`CITY_TRANSITIONS`)

| From | Can move to |
|---|---|
| `inactive` | `internal`, `pilot`, `public` |
| `internal` | `inactive`, `pilot`, `public` |
| `pilot` | `inactive`, `internal`, `public` |
| `public` | `inactive`, `internal`, `pilot` |

```mermaid
stateDiagram-v2
  inactive --> internal
  inactive --> pilot
  inactive --> public
  internal --> inactive
  internal --> pilot
  internal --> public
  pilot --> inactive
  pilot --> internal
  pilot --> public
  public --> inactive
  public --> internal
  public --> pilot
```

## kyc (`KYC_TRANSITIONS`)

| From | Can move to |
|---|---|
| `pending` | `approved`, `rejected` |
| `approved` | `suspended` |
| `suspended` | `approved` |
| `rejected` | `pending` |

```mermaid
stateDiagram-v2
  pending --> approved
  pending --> rejected
  approved --> suspended
  suspended --> approved
  rejected --> pending
```

## lead (`LEAD_TRANSITIONS`)

| From | Can move to |
|---|---|
| `new` | `under_review`, `closed` |
| `under_review` | `assigned`, `closed`, `lost` |
| `assigned` | `assigned`, `quoted`, `closed`, `lost` |
| `quoted` | `quoted`, `won`, `lost`, `closed` |
| `won` | `closed` |
| `lost` | — (final) |
| `closed` | — (final) |

```mermaid
stateDiagram-v2
  new --> under_review
  new --> closed
  under_review --> assigned
  under_review --> closed
  under_review --> lost
  assigned --> assigned
  assigned --> quoted
  assigned --> closed
  assigned --> lost
  quoted --> quoted
  quoted --> won
  quoted --> lost
  quoted --> closed
  won --> closed
```

## listing (`LISTING_TRANSITIONS`)

| From | Can move to |
|---|---|
| `draft` | `pending` |
| `pending` | `approved`, `rejected`, `draft`, `correction_requested` |
| `correction_requested` | `pending` |
| `approved` | `suspended`, `pending`, `expired` |
| `expired` | `pending` |
| `suspended` | `approved` |
| `rejected` | `draft` |

```mermaid
stateDiagram-v2
  draft --> pending
  pending --> approved
  pending --> rejected
  pending --> draft
  pending --> correction_requested
  correction_requested --> pending
  approved --> suspended
  approved --> pending
  approved --> expired
  expired --> pending
  suspended --> approved
  rejected --> draft
```

## monitoring (`MONITORING_TRANSITIONS`)

| From | Can move to |
|---|---|
| `submitted` | `verified`, `rejected` |
| `rejected` | `submitted` |
| `verified` | — (final) |

```mermaid
stateDiagram-v2
  submitted --> verified
  submitted --> rejected
  rejected --> submitted
```

## partner app (`PARTNER_APP_TRANSITIONS`)

| From | Can move to |
|---|---|
| `draft` | `submitted` |
| `submitted` | `under_review`, `rejected` |
| `under_review` | `documents_required`, `approved`, `rejected` |
| `documents_required` | `submitted` |
| `approved` | `active`, `rejected` |
| `active` | `suspended`, `deactivated` |
| `suspended` | `active`, `deactivated` |
| `rejected` | — (final) |
| `deactivated` | — (final) |

```mermaid
stateDiagram-v2
  draft --> submitted
  submitted --> under_review
  submitted --> rejected
  under_review --> documents_required
  under_review --> approved
  under_review --> rejected
  documents_required --> submitted
  approved --> active
  approved --> rejected
  active --> suspended
  active --> deactivated
  suspended --> active
  suspended --> deactivated
```

## referral (`REFERRAL_TRANSITIONS`)

| From | Can move to |
|---|---|
| `pending` | `qualified`, `rejected` |
| `qualified` | `rewarded` |
| `rewarded` | — (final) |
| `rejected` | — (final) |

```mermaid
stateDiagram-v2
  pending --> qualified
  pending --> rejected
  qualified --> rewarded
```

## swo (`SWO_TRANSITIONS`)

| From | Can move to |
|---|---|
| `issued` | `accepted`, `rejected`, `cancelled` |
| `accepted` | `in_progress`, `cancelled` |
| `in_progress` | `completed`, `cancelled` |
| `rejected` | — (final) |
| `completed` | — (final) |
| `cancelled` | — (final) |

```mermaid
stateDiagram-v2
  issued --> accepted
  issued --> rejected
  issued --> cancelled
  accepted --> in_progress
  accepted --> cancelled
  in_progress --> completed
  in_progress --> cancelled
```

## task (`TASK_TRANSITIONS`)

| From | Can move to |
|---|---|
| `created` | `assigned`, `cancelled` |
| `assigned` | `accepted`, `created`, `cancelled` |
| `accepted` | `in_progress`, `pending_information`, `cancelled` |
| `in_progress` | `pending_information`, `submitted`, `cancelled` |
| `pending_information` | `in_progress`, `cancelled` |
| `submitted` | `under_review`, `in_progress`, `cancelled` |
| `under_review` | `approved`, `rework_required`, `cancelled` |
| `rework_required` | `in_progress`, `cancelled` |
| `approved` | `completed` |
| `completed` | — (final) |
| `cancelled` | — (final) |

```mermaid
stateDiagram-v2
  created --> assigned
  created --> cancelled
  assigned --> accepted
  assigned --> created
  assigned --> cancelled
  accepted --> in_progress
  accepted --> pending_information
  accepted --> cancelled
  in_progress --> pending_information
  in_progress --> submitted
  in_progress --> cancelled
  pending_information --> in_progress
  pending_information --> cancelled
  submitted --> under_review
  submitted --> in_progress
  submitted --> cancelled
  under_review --> approved
  under_review --> rework_required
  under_review --> cancelled
  rework_required --> in_progress
  rework_required --> cancelled
  approved --> completed
```
