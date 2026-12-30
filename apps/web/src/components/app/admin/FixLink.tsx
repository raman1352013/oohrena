import { Link } from "@tanstack/react-router";
import {
  SITE_OWNER_LABEL,
  siteOwnerState,
  type ErrorFix,
  type SiteOwnerBrief,
} from "@oohrena/shared";
import { FormError } from "@/components/app/AuthShell";
import { Pill, btnClass } from "@/components/app/kit";
import { ApiError } from "@/lib/api";
import { canOpen, type AdminTab } from "@/lib/admin-access";
import { useSession } from "@/lib/auth";

/** The screen where an error is solved, when the API names one. */
const fixOf = (e: unknown) =>
  e instanceof ApiError ? (e.details as { fix?: ErrorFix } | undefined)?.fix : undefined;

/** An admin error with a button to the screen that solves it. */
export function FixableError({ error }: { error: Error | string | null | undefined }) {
  const user = useSession().data;
  if (!error) return null;
  const fix = fixOf(error);
  return (
    <div className="space-y-2">
      <FormError message={typeof error === "string" ? error : error.message} />
      {fix && user && canOpen(user, fix.tab) && (
        <Link
          to="/admin"
          search={{ tab: fix.tab as AdminTab, show: fix.show }}
          className={btnClass({ variant: "secondary", size: "sm" })}
        >
          {fix.label}
        </Link>
      )}
    </div>
  );
}

const TONE = {
  verified: "verified",
  to_verify: "saffron",
  no_document: "hold",
  not_declared: "hold",
  rejected: "danger",
  ended: "danger",
} as const;

/** Site ownership of one listing; opens that listing under Site Ownership. */
export function SiteOwnerPill({
  inventoryId,
  owner,
}: {
  inventoryId: string;
  owner: SiteOwnerBrief | null;
}) {
  const user = useSession().data;
  const state = siteOwnerState(owner);
  const pill = <Pill tone={TONE[state]}>{SITE_OWNER_LABEL[state]}</Pill>;
  return user && canOpen(user, "ownership") ? (
    <Link
      to="/admin"
      search={{ tab: "ownership", show: inventoryId }}
      title="Open Site Ownership"
      className="hover:underline"
    >
      {pill}
    </Link>
  ) : (
    pill
  );
}
