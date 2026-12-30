import type {
  PhotoKind,
  ReverifyItem,
  ReverifyOverview,
  SiteGpsView,
  StateCode,
} from "@oohrena/shared";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type {
  VendorProfileInput,
  VendorProfileView,
  CATEGORY_DEFS,
  DataType,
  InventoryCreateInput,
  InventoryUpdateInput,
  KycDocType,
  KycStatus,
  ListingStatus,
  PricingUnit,
  VendorCategory,
  SiteOwnerBrief,
  VendorReview,
  VendorReviewInput,
} from "@oohrena/shared";
import { api } from "./api";
import type { Invite } from "./crm-api";

/* ---------- Response shapes (mirror apps/api views) ---------- */
export type KycDoc = {
  docId: string;
  type: KycDocType;
  fileId: string;
  status: "uploaded" | "verified" | "rejected";
  uploadedAt: string;
  verifiedAt: string | null;
};
export type MaskedBank = {
  accountName: string;
  accountNo: string;
  ifsc: string;
  bankName: string | null;
  verified: boolean;
  updatedAt: string;
} | null;
/** Where the vendor is, from the location master; null while Admin hasn't linked the city. */
export type VendorPlace = { stateCode: StateCode; district: string; city: string } | null;
export type VendorMe = {
  vendorId: string;
  legalName: string;
  pan: string;
  gstin: string | null;
  city: string;
  place: VendorPlace;
  categories?: VendorCategory[] | undefined;
  kycStatus: KycStatus;
  kycReason: string | null;
  approvedAt: string | null;
  documents: KycDoc[];
  missingDocuments: KycDocType[];
  bank: MaskedBank;
  onboarding?:
    | {
        savedSteps?: Record<string, string> | undefined;
        submittedAt: string | null;
      }
    | null
    | undefined;
};
export type Listing = {
  inventoryId: string;
  vendorId: string;
  category: string;
  categoryName: string;
  title: string;
  description: string | null;
  city: string;
  locality: string;
  landmark: string | null;
  address: string;
  pin: string;
  lat: number;
  lng: number;
  attributes: Record<string, string | number | boolean>;
  rate: number;
  pricingUnit: PricingUnit;
  quantity: number;
  indicativePrice: number | null;
  /** D45: no media rate in use yet, so the marketplace shows "Price on request" (vendor and admin lists). */
  priceOnRequest?: boolean;
  faces?: number | null;
  faceDirection?: string | null;
  trafficSide?: string | null;
  illumination?: "yes" | "no" | "na" | null;
  minBookingDays?: number | null;
  leadTimeDays?: number | null;
  nextFreeDate?: string | null;
  ownership?: "owned" | "agreement" | "authorised" | "other" | null;
  rateIncludes?: {
    printing?: boolean;
    mounting?: boolean;
    permission?: boolean;
    transport?: boolean;
  } | null;
  printingRate?: number | null;
  mountingRate?: number | null;
  gstApplicable?: boolean | null;
  gstRatePct?: number | null;
  rateValidUntil?: string | null;
  minBookingValue?: number | null;
  photos: {
    fileId: string;
    url: string;
    uploadedAt: string;
    capturedAt: string | null;
    kind: PhotoKind | null;
  }[];
  status: ListingStatus;
  statusReason: string | null;
  dataType: DataType | null;
  version: number;
  submittedAt: string | null;
  approvedAt: string | null;
  createdAt: string;
  updatedAt: string;
};
export type AdminListing = Listing & {
  vendor: { vendorId: string; legalName: string; kycStatus: KycStatus } | null;
  openDuplicates: { flagId: string; other: string; score: number; reasons: string[] }[];
  gps: SiteGpsView | null;
  siteOwner: SiteOwnerBrief | null;
};
export type AdminVendorRow = {
  vendorId: string;
  legalName: string;
  city: string;
  pan: string;
  gstin: string | null;
  kycStatus: KycStatus;
  kycReason: string | null;
  contactName: string | null;
  documentCount: number;
  missingDocuments: KycDocType[];
  listingCount: number;
  createdAt: string;
  approvedAt: string | null;
  submittedAt: string | null;
  reviewedAt: string | null;
  hasPan: boolean;
  /** Another vendor with the same PAN, owner mobile or owner name. */
  duplicateFlags: string[];
};
export type AdminVendorDetail = {
  vendorId: string;
  /** Another vendor with the same PAN, owner mobile or owner name. */
  duplicateFlags: string[];
  legalName: string;
  city: string;
  pan: string;
  gstin: string | null;
  kycStatus: KycStatus;
  kycReason: string | null;
  contact: { name: string; email: string; mobile: string } | null;
  documents: KycDoc[];
  bank: MaskedBank;
  createdAt: string;
  onboarding: { submittedAt: string | null } | null;
  /** Onboarding sections as saved by the vendor (validated server-side); business.pan is masked. */
  business: Record<string, unknown> | null;
  category: Record<string, unknown> | null;
  territory: Record<string, unknown> | null;
  execution: Record<string, unknown> | null;
  sla: Record<string, unknown> | null;
  declaration: Record<string, unknown> | null;
  review: VendorReview | null;
};
export type HistoryRow = {
  inventoryId: string;
  field: string;
  old: unknown;
  new: unknown;
  changedBy: string;
  /** Admin list only. */
  changedByName?: string | null;
  changedAt: string;
  version: number;
  /** Why the status changed; earlier entries have none. */
  reason?: string | null;
};
export type Category = (typeof CATEGORY_DEFS)[number];
type Page<T> = { items: T[]; total: number; page: number; pageSize: number };

const K = {
  vendorMe: ["vendor", "me"] as const,
  onboarding: ["vendor", "onboarding"] as const,
  myInventory: ["vendor", "inventory"] as const,
  history: (id: string) => ["inventory", id, "history"] as const,
  adminVendors: ["admin", "vendors"] as const,
  adminVendor: (id: string) => ["admin", "vendors", id] as const,
  adminInventory: ["admin", "inventory"] as const,
};

/* ---------- Vendor ---------- */
export const useVendorMe = () =>
  useQuery({ queryKey: K.vendorMe, queryFn: () => api<VendorMe>("/vendors/me") });

export function useUploadKycDoc() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ type, file }: { type: KycDocType; file: File }) => {
      const form = new FormData();
      form.append("type", type);
      form.append("file", file);
      return api<KycDoc>("/vendors/me/documents", { form });
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: K.vendorMe });
      void qc.invalidateQueries({ queryKey: K.onboarding });
    },
  });
}

export function useSaveBank() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (b: {
      accountName: string;
      accountNo: string;
      accountNoConfirm: string;
      ifsc: string;
      bankName?: string | undefined;
    }) => api<MaskedBank>("/vendors/me/bank", { method: "PUT", body: b }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: K.vendorMe });
      void qc.invalidateQueries({ queryKey: K.onboarding });
    },
  });
}

export function useResubmitKyc() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => api<{ kycStatus: KycStatus }>("/vendors/me/kyc/resubmit", { body: {} }),
    onSuccess: () => qc.invalidateQueries({ queryKey: K.vendorMe }),
  });
}

export const useMyInventory = () =>
  useQuery({
    queryKey: K.myInventory,
    queryFn: () => api<Page<Listing>>("/vendors/me/inventory?pageSize=100"),
  });

/** What each own site is today (booked incl. external bookings, maintenance, not available). Free sites are absent. */
export const useSiteStatusToday = () =>
  useQuery({
    queryKey: ["owner-calendar", "status-today"],
    queryFn: () =>
      api<{
        date: string;
        items: { inventoryId: string; state: "booked" | "maintenance" | "not_available" }[];
      }>("/vendors/me/inventory/status-today"),
  });

function useInventoryMutation<V, R>(fn: (v: V) => Promise<R>) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSuccess: () => qc.invalidateQueries({ queryKey: K.myInventory }),
  });
}
export const useCreateListing = () =>
  useInventoryMutation((v: InventoryCreateInput) =>
    api<Listing>("/vendors/me/inventory", { body: v }),
  );
export const useUpdateListing = () =>
  useInventoryMutation(({ id, patch }: { id: string; patch: InventoryUpdateInput }) =>
    api<Listing>(`/vendors/me/inventory/${id}`, { method: "PATCH", body: patch }),
  );
export const useSubmitListing = () =>
  useInventoryMutation((id: string) =>
    api<Listing>(`/vendors/me/inventory/${id}/submit`, { body: {} }),
  );
/* ---------- V1.17 re-verification ---------- */
export const useMyReverification = () =>
  useQuery({
    queryKey: ["reverify", "mine"],
    queryFn: () => api<ReverifyOverview>("/vendors/me/inventory/reverification"),
  });
export function useAskReverification() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, note }: { id: string; note?: string }) =>
      api<ReverifyItem>(`/vendors/me/inventory/${id}/reverification-request`, {
        body: note ? { note } : {},
      }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["reverify"] }),
  });
}
/* ---------- Public profile (what /v/<VendorID> shows) ---------- */
export function useVendorProfile() {
  return useQuery({
    queryKey: ["vendor", "profile"],
    queryFn: () => api<VendorProfileView>("/vendors/me/profile"),
  });
}
export function useSaveVendorProfile() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (b: VendorProfileInput) =>
      api<VendorProfileView>("/vendors/me/profile", { method: "PUT", body: b }),
    onSuccess: (p) => qc.setQueryData(["vendor", "profile"], p),
  });
}
export function useUploadVendorLogo() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (file: File) => {
      const form = new FormData();
      form.append("file", file);
      return api<VendorProfileView>("/vendors/me/profile/logo", { method: "PUT", form });
    },
    onSuccess: (p) => qc.setQueryData(["vendor", "profile"], p),
  });
}

export const useWithdrawListing = () =>
  useInventoryMutation((id: string) =>
    api<Listing>(`/vendors/me/inventory/${id}/withdraw`, { body: {} }),
  );
export const useRemovePhoto = () =>
  useInventoryMutation(({ id, fileId }: { id: string; fileId: string }) =>
    api<Listing>(`/vendors/me/inventory/${id}/photos/${fileId}`, { method: "DELETE" }),
  );
export const useTagPhoto = () =>
  useInventoryMutation(
    ({ id, fileId, kind }: { id: string; fileId: string; kind: PhotoKind | null }) =>
      api<Listing>(`/vendors/me/inventory/${id}/photos/${fileId}`, {
        method: "PATCH",
        body: { kind },
      }),
  );
/**
 * One photo per request. Ten phone photos in one request can take longer than the web host waits for an answer (120 s), and
 * then all of them are lost. This way every photo that arrived is saved, and `onEach` shows it at once.
 */
export async function sendPhotos(id: string, files: File[], onEach: (l: Listing) => void) {
  for (const [i, f] of files.entries()) {
    const form = new FormData();
    form.append("photos", f);
    // Device capture time is secondary evidence; the server records its own upload time.
    if (f.lastModified) form.append("capturedAt", new Date(f.lastModified).toISOString());
    try {
      onEach(await api<Listing>(`/vendors/me/inventory/${id}/photos`, { form }));
    } catch (e) {
      const why = e instanceof Error ? e.message : String(e);
      throw new Error(
        files.length > 1 ? `${f.name}: ${why} (${i} of ${files.length} photos added)` : why,
      );
    }
  }
}
export function useUploadPhotos() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (v: { id: string; files: File[]; onEach: (l: Listing) => void }) =>
      sendPhotos(v.id, v.files, v.onEach),
    // After an error too: the photos before it are saved.
    onSettled: () => qc.invalidateQueries({ queryKey: K.myInventory }),
  });
}
export const useImportCsv = () =>
  useInventoryMutation((v: { csv: string; dryRun?: boolean }) =>
    api<{ created: string[]; validRows: number; dryRun: boolean }>("/vendors/me/inventory/import", {
      body: v,
    }),
  );

export const useListingHistory = (id: string | undefined, scope: "vendor" | "admin") =>
  useQuery({
    queryKey: K.history(id ?? ""),
    enabled: !!id,
    queryFn: () =>
      api<HistoryRow[]>(
        scope === "vendor"
          ? `/vendors/me/inventory/${id}/history`
          : `/admin/inventory/${id}/history`,
      ),
  });

/* ---------- Admin ---------- */
/** `"submitted"` = the review queue: pending vendors who finished onboarding, oldest first. */
export const useAdminVendors = (kycStatus?: KycStatus | "submitted", enabled = true) =>
  useQuery({
    queryKey: [...K.adminVendors, kycStatus ?? "all"],
    enabled,
    placeholderData: keepPreviousData,
    queryFn: () =>
      api<Page<AdminVendorRow>>(
        `/admin/vendors?pageSize=100${
          kycStatus === "submitted"
            ? "&queue=submitted"
            : kycStatus
              ? `&kycStatus=${kycStatus}`
              : ""
        }`,
      ),
  });
export const useAdminVendor = (id: string | undefined) =>
  useQuery({
    queryKey: K.adminVendor(id ?? ""),
    enabled: !!id,
    queryFn: () => api<AdminVendorDetail>(`/admin/vendors/${id}`),
  });

export function useKycDecision() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({
      id,
      decision,
      reason,
    }: {
      id: string;
      decision: "approve" | "reject" | "suspend" | "reinstate" | "correction";
      reason?: string;
    }) =>
      api<{ kycStatus: KycStatus }>(`/admin/vendors/${id}/kyc-decision`, {
        body: reason ? { decision, reason } : { decision },
      }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: K.adminVendors });
      void qc.invalidateQueries({ queryKey: K.adminInventory });
    },
  });
}

export function useSaveVendorReview(id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: VendorReviewInput) =>
      api<VendorReview>(`/admin/vendors/${id}/review`, { method: "PATCH", body: input }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: K.adminVendor(id) });
      void qc.invalidateQueries({ queryKey: K.adminVendors });
    },
  });
}

export const useAdminInventory = (status?: ListingStatus, enabled = true) =>
  useQuery({
    queryKey: [...K.adminInventory, status ?? "all"],
    enabled,
    placeholderData: keepPreviousData,
    queryFn: () =>
      api<Page<AdminListing>>(`/admin/inventory?pageSize=100${status ? `&status=${status}` : ""}`),
  });

export function useListingDecision() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({
      id,
      ...body
    }: {
      id: string;
      decision: "approve" | "reject" | "suspend" | "reinstate" | "correction";
      reason?: string;
      indicativePrice?: number;
      gpsNote?: string;
    }) => api<Listing>(`/admin/inventory/${id}/decision`, { body }),
    onSuccess: () => qc.invalidateQueries({ queryKey: K.adminInventory }),
  });
}

export function useSetDataType() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, dataType, reason }: { id: string; dataType: DataType; reason: string }) =>
      api<Listing>(`/admin/inventory/${id}/data-type`, {
        method: "PATCH",
        body: { dataType, reason },
      }),
    onSuccess: () => qc.invalidateQueries({ queryKey: K.adminInventory }),
  });
}

export function useResolveDuplicate() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({
      flagId,
      resolution,
      note,
    }: {
      flagId: string;
      resolution: "confirmed" | "dismissed";
      note: string;
    }) => api<unknown>(`/admin/duplicates/${flagId}/resolve`, { body: { resolution, note } }),
    onSuccess: () => qc.invalidateQueries({ queryKey: K.adminInventory }),
  });
}

/* ---------- Vendor Team ---------- */
export type VendorStaffItem = {
  vendorUserId: string;
  userId: string;
  role: "owner" | "manager" | "field" | "accounts";
  status: "active" | "invited" | "suspended";
  invitedBy: string | null;
  name: string;
  email: string;
  mobile: string;
  createdAt: string;
};

export function useVendorTeam() {
  return useQuery({
    queryKey: ["vendor", "team"],
    queryFn: () => api<VendorStaffItem[]>("/vendors/me/team"),
  });
}

export function useInviteVendorStaff() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: {
      name: string;
      email: string;
      mobile: string;
      role: "manager" | "field" | "accounts";
    }) => api<VendorStaffItem & Invite>("/vendors/me/team/invite", { body }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["vendor", "team"] }),
  });
}

/** A new set-password link for a member who has never signed in. */
export function useInviteVendorStaffAgain() {
  return useMutation({
    mutationFn: (userId: string) =>
      api<Invite>(`/vendors/me/team/${userId}/invite`, { method: "POST" }),
  });
}

export function useUpdateVendorStaff() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({
      userId,
      ...body
    }: {
      userId: string;
      role?: "manager" | "field" | "accounts";
      status?: "active" | "suspended";
    }) => api<VendorStaffItem>(`/vendors/me/team/${userId}`, { method: "PATCH", body }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["vendor", "team"] }),
  });
}

export function useRemoveVendorStaff() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (userId: string) =>
      api<{ removed: boolean }>(`/vendors/me/team/${userId}`, { method: "DELETE" }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["vendor", "team"] }),
  });
}

export type InventorySummary = {
  today: string;
  total: number;
  status: Record<ListingStatus, number>;
  demo: number;
  live: number;
  bookedToday: number;
  heldToday: number;
  availableToday: number;
  byCategory: { category: string; name: string; count: number; value: number }[];
  byCity: { city: string; count: number }[];
  days: { date: string; booked: number }[];
};
export const useInventorySummary = () =>
  useQuery({
    queryKey: [...K.adminInventory, "summary"],
    queryFn: () => api<InventorySummary>("/admin/inventory/summary"),
  });
