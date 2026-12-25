import type { KycStatus, ListingStatus } from "@oohrena/shared";
import { Pill } from "@/components/app/kit";

export function KycPill({ status, missing = 0 }: { status: KycStatus; missing?: number }) {
  if (status === "pending" && missing > 0) return <Pill tone="neutral">KYC documents missing</Pill>;
  const m = {
    pending: ["hold", "KYC under review"],
    approved: ["verified", "KYC approved"],
    rejected: ["danger", "KYC rejected"],
    suspended: ["danger", "Suspended"],
  } as const;
  const [tone, label] = m[status];
  return <Pill tone={tone}>{label}</Pill>;
}

export function ListingPill({ status }: { status: ListingStatus }) {
  const m = {
    draft: ["neutral", "Draft"],
    pending: ["hold", "In review"],
    approved: ["verified", "Approved"],
    rejected: ["danger", "Rejected"],
    suspended: ["danger", "Suspended"],
    correction_requested: ["hold", "Correction requested"],
    expired: ["danger", "Expired"],
  } as const;
  const [tone, label] = m[status];
  return <Pill tone={tone}>{label}</Pill>;
}
