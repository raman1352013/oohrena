import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type {
  AllClearDecisionInput,
  AllClearInitInput,
  AllClearStatus,
  CampaignVerificationConfigInput,
  ClientAcceptanceStatus,
  ClientProofAcceptanceInput,
  CorrectiveWorkOrderInput,
  ExceptionCreateInput,
  FinalVerificationInput,
  L1ChecklistSaveInput,
  MonitoringDecisionInput,
  MonitoringStatus,
  ProofReportCompleteness,
  ProofReportGenerateInput,
} from "@oohrena/shared";
import { api, assetUrl } from "./api";

export interface VerificationCampaignRow {
  campaignId: string;
  bookingId: string;
  campaignStatus: string;
  start: string;
  end: string;
  siteCount: number;
  layer3Required: boolean;
  l1VerifiedSites: number;
  l2VerifiedSites: number;
  l3VerifiedSites: number;
  overdueAllClears: number;
  openMandatoryExceptions: number;
  readyForFinalVerification: boolean;
  finalVerificationStatus: "pending" | "verified" | "verified_with_override";
  latestReport: {
    reportId: string;
    version: number;
    completeness: ProofReportCompleteness;
    generatedAt: string;
    clientAcceptanceStatus: ClientAcceptanceStatus;
  } | null;
}

export interface SiteLayer1Proof {
  proofId: string;
  workOrderId: string;
  type: "before" | "after" | "periodic";
  status: "uploaded" | "verified" | "rejected";
  sha256: string | null;
  fileId: string;
  url: string;
  mime: string;
  uploadedAt: string;
  capturedAt: string | null;
  distanceM: number | null;
  gpsWithinTolerance: boolean | null;
  freshnessOk: boolean;
  gpsLabel: string;
  replacesProofId: string | null;
  rejectReason?: string | null;
  vendorId?: string;
}

export interface AllClearView {
  allClearId: string;
  campaignId: string;
  bookingId: string;
  inventoryId: string;
  workOrderId: string | null;
  ownerVendorId: string;
  assignedVendorId: string | null;
  submittedByVendorId: string | null;
  authorityBasis: "media_owner" | "authorized_vendor" | "admin_on_behalf" | null;
  ownerAuthorizationId: string | null;
  windowDays: number;
  dueDate: string | null;
  status: AllClearStatus;
  url: string | null;
  fileId: string | null;
  mime: string | null;
  sha256: string | null;
  uploadedAt: string | null;
  capturedAt: string | null;
  distanceM: number | null;
  gpsWithinTolerance: boolean | null;
  freshnessOk: boolean;
  gpsLabel: string;
  confirmationNote: string | null;
  conditionOk: boolean;
  decidedBy: string | null;
  decidedAt: string | null;
  rejectReason: string | null;
  remindersSent: number;
  overdueExceptionId: string | null;
  attemptsCount: number;
}

export interface MonitoringView {
  monitoringId: string;
  campaignId: string;
  bookingId: string;
  inventoryId: string;
  workOrderId: string | null;
  monitoringVendorId: string | null;
  installerVendorIds: string[];
  status: MonitoringStatus;
  url: string | null;
  fileId: string | null;
  mime: string | null;
  sha256: string | null;
  uploadedAt: string | null;
  capturedAt: string | null;
  distanceM: number | null;
  gpsWithinTolerance: boolean | null;
  freshnessOk: boolean;
  gpsLabel: string;
  visibilityRating: number;
  illuminationWorking: boolean;
  damageObserved: boolean;
  obstructionObserved: boolean;
  findings: string | null;
  decidedBy: string | null;
  decidedAt: string | null;
  rejectReason: string | null;
  attemptsCount: number;
}

export interface VerificationSiteSummary {
  inventoryId: string;
  title: string;
  city: string;
  category: string;
  from: string;
  to: string;
  evaluation: {
    inventoryId: string;
    l1UploadComplete: boolean;
    l1Verified: boolean;
    l2Verified: boolean;
    l3Verified: boolean;
    readyForFinalVerification: boolean;
    blockers: string[];
  };
  layer1: {
    requiredBefore: number;
    requiredAfter: number;
    beforeUploaded: number;
    afterUploaded: number;
    beforeVerified: number;
    afterVerified: number;
    checklist: {
      flexTensionOk: boolean;
      illuminationChecked: boolean;
      creativeMatchVerified: boolean;
      siteCleanlinessOk: boolean;
      obstructionFree: boolean;
      remarks: string | null;
      savedAt: string;
    } | null;
    proofs: SiteLayer1Proof[];
  };
  layer2: AllClearView | null;
  layer3: MonitoringView | null;
}

export interface VerificationExceptionRow {
  issueId: string;
  workOrderId: string | null;
  inventoryId: string | null;
  layer: string;
  severity: "mandatory" | "advisory";
  blocksVerification: boolean;
  correctiveWorkOrderId: string | null;
  linkedProofIds: string[];
  category: string;
  status: string;
  description: string;
  resolutionNote: string | null;
  resolvedAt: string | null;
  createdAt: string;
}

export interface CampaignVerificationSummary {
  campaignId: string;
  bookingId: string;
  clientId: string | null;
  campaignStatus: string;
  start: string;
  end: string;
  layer3Required: boolean;
  finalVerificationStatus: "pending" | "verified" | "verified_with_override";
  finalVerifiedAt: string | null;
  finalVerifiedBy: string | null;
  finalOverrideReason: string | null;
  readyForFinalVerification: boolean;
  allBlockers: string[];
  sites: VerificationSiteSummary[];
  exceptions: VerificationExceptionRow[];
  correctiveWorkOrders: {
    workOrderId: string;
    parentWorkOrderId: string | null;
    vendorId: string;
    status: string;
    instructions: string;
    createdAt: string;
  }[];
}

export interface ProofReportVersionView {
  reportId: string;
  campaignId: string;
  bookingId: string;
  clientId: string | null;
  version: number;
  completeness: ProofReportCompleteness;
  blockingReasons: string[];
  summaryNote: string | null;
  generatedBy?: string;
  generatedByRole?: string;
  generatedAt: string;
  clientAcceptance: {
    status: ClientAcceptanceStatus;
    decidedByUserId: string | null;
    decidedByName: string | null;
    decidedAt: string | null;
    note: string | null;
    revisionIssueId: string | null;
  };
  snapshot: {
    campaignId: string;
    bookingId: string;
    start: string;
    end: string;
    layer3Required: boolean;
    finalVerificationStatus: string;
    sites: VerificationSiteSummary[];
    exceptions: VerificationExceptionRow[];
  };
}

export interface VendorVerificationTasks {
  allClears: {
    allClearId: string;
    campaignId: string;
    bookingId: string;
    inventoryId: string;
    status: AllClearStatus;
    dueDate: string;
    remindersSent: number;
    rejectReason: string | null;
    overdueExceptionId: string | null;
  }[];
  monitorings: {
    monitoringId: string;
    campaignId: string;
    bookingId: string;
    inventoryId: string;
    status: MonitoringStatus;
    visibilityRating: number;
    findings: string | null;
    rejectReason: string | null;
  }[];
  workOrders: {
    workOrderId: string;
    bookingId: string;
    campaignId: string | null;
    workOrderType: string;
    status: string;
    instructions: string;
    items: {
      inventoryId: string;
      title: string;
      from: string;
      to: string;
    }[];
  }[];
}

export const proofReportPdfUrl = (reportId: string) =>
  assetUrl(`/api/v1/proof-reports/${encodeURIComponent(reportId)}?format=pdf`);

export function useVerificationCampaigns() {
  return useQuery({
    queryKey: ["verification", "campaigns"],
    queryFn: () => api<VerificationCampaignRow[]>("/verification/campaigns"),
  });
}

export function useCampaignVerification(campaignId: string | undefined) {
  return useQuery({
    queryKey: ["verification", "campaign", campaignId],
    enabled: Boolean(campaignId),
    queryFn: () => api<CampaignVerificationSummary>(`/verification/campaigns/${campaignId}`),
  });
}

export function useProofReports(campaignId: string | undefined) {
  return useQuery({
    queryKey: ["verification", "proof-reports", campaignId],
    enabled: Boolean(campaignId),
    queryFn: () => api<ProofReportVersionView[]>(`/campaigns/${campaignId}/proof-reports`),
  });
}

export function useVendorVerificationTasks() {
  return useQuery({
    queryKey: ["vendor", "verification", "tasks"],
    queryFn: () => api<VendorVerificationTasks>("/vendors/me/verification/tasks"),
  });
}

export function useVerificationActions() {
  const qc = useQueryClient();
  const refreshAll = (campaignId?: string) => {
    void qc.invalidateQueries({ queryKey: ["verification"] });
    void qc.invalidateQueries({ queryKey: ["vendor", "verification"] });
    void qc.invalidateQueries({ queryKey: ["admin", "dashboard"] });
    if (campaignId) {
      void qc.invalidateQueries({ queryKey: ["verification", "campaign", campaignId] });
      void qc.invalidateQueries({ queryKey: ["verification", "proof-reports", campaignId] });
    }
  };

  const uploadL1Proof = useMutation({
    mutationFn: ({ workOrderId, form }: { workOrderId: string; form: FormData }) =>
      api(`/verification/work-orders/${workOrderId}/l1/proofs`, { method: "POST", form }),
    onSuccess: () => refreshAll(),
  });

  const saveL1Checklist = useMutation({
    mutationFn: (body: L1ChecklistSaveInput) =>
      api("/verification/l1/checklist", { method: "POST", body }),
    onSuccess: () => refreshAll(),
  });

  const decideL1Proof = useMutation({
    mutationFn: ({
      proofId,
      decision,
      reason,
    }: {
      proofId: string;
      decision: "verify" | "reject";
      reason?: string | undefined;
    }) =>
      api(`/admin/proofs/${proofId}/decision`, {
        method: "POST",
        body: { decision, ...(reason ? { reason } : {}) },
      }),
    onSuccess: () => refreshAll(),
  });

  const initAllClear = useMutation({
    mutationFn: (body: AllClearInitInput) =>
      api("/admin/verification/l2/init", { method: "POST", body }),
    onSuccess: (_d, vars) => refreshAll(vars.campaignId),
  });

  const submitAllClear = useMutation({
    mutationFn: (form: FormData) =>
      api<AllClearView>("/verification/l2/all-clear", { method: "POST", form }),
    onSuccess: () => refreshAll(),
  });

  const decideAllClear = useMutation({
    mutationFn: ({ allClearId, body }: { allClearId: string; body: AllClearDecisionInput }) =>
      api<AllClearView>(`/admin/verification/l2/${allClearId}/decision`, { method: "POST", body }),
    onSuccess: () => refreshAll(),
  });

  const checkOverdueAllClears = useMutation({
    mutationFn: () =>
      api<{ processedCount: number; escalated: number; exceptionsOpened: number }>(
        "/admin/verification/l2/check-overdue",
        { method: "POST", body: {} },
      ),
    onSuccess: () => refreshAll(),
  });

  const submitMonitoring = useMutation({
    mutationFn: (form: FormData) =>
      api<MonitoringView>("/verification/l3/monitoring", { method: "POST", form }),
    onSuccess: () => refreshAll(),
  });

  const decideMonitoring = useMutation({
    mutationFn: ({ monitoringId, body }: { monitoringId: string; body: MonitoringDecisionInput }) =>
      api<MonitoringView>(`/admin/verification/l3/${monitoringId}/decision`, {
        method: "POST",
        body,
      }),
    onSuccess: () => refreshAll(),
  });

  const updateConfig = useMutation({
    mutationFn: ({
      campaignId,
      body,
    }: {
      campaignId: string;
      body: CampaignVerificationConfigInput;
    }) =>
      api(`/admin/verification/campaigns/${campaignId}/config`, { method: "PATCH", body }),
    onSuccess: (_d, vars) => refreshAll(vars.campaignId),
  });

  const finalVerify = useMutation({
    mutationFn: ({ campaignId, body }: { campaignId: string; body: FinalVerificationInput }) =>
      api(`/admin/verification/campaigns/${campaignId}/final-verify`, { method: "POST", body }),
    onSuccess: (_d, vars) => refreshAll(vars.campaignId),
  });

  const createException = useMutation({
    mutationFn: ({ campaignId, body }: { campaignId: string; body: ExceptionCreateInput }) =>
      api(`/admin/verification/campaigns/${campaignId}/exceptions`, { method: "POST", body }),
    onSuccess: (_d, vars) => refreshAll(vars.campaignId),
  });

  const resolveException = useMutation({
    mutationFn: ({ issueId, resolutionNote }: { issueId: string; resolutionNote: string }) =>
      api(`/admin/issues/${issueId}`, {
        method: "PATCH",
        body: { status: "resolved", resolutionNote },
      }),
    onSuccess: () => refreshAll(),
  });

  const spawnCorrectiveWo = useMutation({
    mutationFn: ({ issueId, body }: { issueId: string; body: CorrectiveWorkOrderInput }) =>
      api(`/admin/issues/${issueId}/corrective-work-order`, { method: "POST", body }),
    onSuccess: () => refreshAll(),
  });

  const generateReport = useMutation({
    mutationFn: ({
      campaignId,
      body,
    }: {
      campaignId: string;
      body: ProofReportGenerateInput;
    }) =>
      api<ProofReportVersionView>(`/admin/campaigns/${campaignId}/proof-reports`, {
        method: "POST",
        body,
      }),
    onSuccess: (_d, vars) => refreshAll(vars.campaignId),
  });

  const clientAcceptReport = useMutation({
    mutationFn: ({
      reportId,
      body,
    }: {
      reportId: string;
      body: ClientProofAcceptanceInput;
    }) =>
      api<ProofReportVersionView>(`/proof-reports/${reportId}/acceptance`, {
        method: "POST",
        body,
      }),
    onSuccess: () => refreshAll(),
  });

  return {
    uploadL1Proof,
    saveL1Checklist,
    decideL1Proof,
    initAllClear,
    submitAllClear,
    decideAllClear,
    checkOverdueAllClears,
    submitMonitoring,
    decideMonitoring,
    updateConfig,
    finalVerify,
    createException,
    resolveException,
    spawnCorrectiveWo,
    generateReport,
    clientAcceptReport,
  };
}
