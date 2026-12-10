import { useState } from "react";
import { toast } from "sonner";
import { Camera, CheckSquare, ClipboardCheck, Eye, MapPin, Upload } from "lucide-react";
import { useVendorVerificationTasks, useVerificationActions } from "@/lib/verification-api";
import { FormError } from "@/components/app/AuthShell";
import { Btn, Empty, KCard, Loading, Pill, Tabs } from "@/components/app/kit";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";

type LayerTab = "l1" | "l2" | "l3";

const STATUS_TONE: Record<string, "neutral" | "hold" | "saffron" | "verified" | "danger"> = {
  pending: "neutral",
  submitted: "saffron",
  verified: "verified",
  rejected: "danger",
  overdue: "danger",
};

/**
 * Partner Portal — Three-Layer Verification Tasks:
 * L1 Installation Proof + 5-Point Checklist, L2 Media Owner All Clear, L3 Independent Monitoring.
 */
export function VerificationTasksCard() {
  const tasks = useVendorVerificationTasks();
  const [layerTab, setLayerTab] = useState<LayerTab>("l1");
  const [l1Target, setL1Target] = useState<{ workOrderId: string; inventoryId: string; title: string } | null>(null);
  const [checklistTarget, setChecklistTarget] = useState<{ workOrderId: string; inventoryId: string; title: string } | null>(null);
  const [l2Target, setL2Target] = useState<{ campaignId: string; inventoryId: string; allClearId: string } | null>(null);
  const [l3Target, setL3Target] = useState<{ campaignId: string; inventoryId: string; workOrderId?: string } | null>(null);

  if (tasks.isPending) return <Loading rows={3} />;
  if (tasks.isError) return <FormError message={tasks.error.message} />;

  const data = tasks.data;
  const installWos = data.workOrders.filter((w) =>
    ["installation", "corrective_action", "media_booking"].includes(w.workOrderType),
  );
  const monitoringWos = data.workOrders.filter((w) => w.workOrderType === "independent_monitoring");

  return (
    <div className="space-y-5">
      <Tabs<LayerTab>
        value={layerTab}
        onChange={setLayerTab}
        tabs={[
          { id: "l1", label: "Layer 1 · Installation", n: installWos.length },
          { id: "l2", label: "Layer 2 · All Clear", n: data.allClears.length },
          {
            id: "l3",
            label: "Layer 3 · Monitoring",
            n: data.monitorings.length + monitoringWos.length,
          },
        ]}
      />

      {layerTab === "l1" && (
        <KCard title="Layer 1 — Installation proofs & checklists" bodyClass="divide-y divide-line">
          {installWos.length === 0 ? (
            <Empty title="No installation work orders" />
          ) : (
            installWos.map((w) => (
              <div key={w.workOrderId} className="p-5 space-y-3 text-[13px]">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="font-mono font-semibold text-navy">
                      {w.workOrderId} · {w.workOrderType.replaceAll("_", " ")}
                    </div>
                    <div className="text-[12px] text-mute">
                      Booking {w.bookingId} {w.campaignId ? `· ${w.campaignId}` : ""}
                    </div>
                  </div>
                  <Pill tone={STATUS_TONE[w.status] ?? "neutral"}>{w.status}</Pill>
                </div>
                <div className="space-y-2">
                  {w.items.map((it) => (
                    <div
                      key={it.inventoryId}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-line px-3.5 py-2.5"
                    >
                      <div className="min-w-0">
                        <div className="font-medium text-ink truncate">{it.title}</div>
                        <div className="text-[12px] text-mute font-mono">
                          {it.inventoryId} · {it.from} to {it.to}
                        </div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <Btn
                          size="sm"
                          variant="secondary"
                          onClick={() =>
                            setChecklistTarget({
                              workOrderId: w.workOrderId,
                              inventoryId: it.inventoryId,
                              title: it.title,
                            })
                          }
                        >
                          <CheckSquare size={13} />
                          Checklist
                        </Btn>
                        <Btn
                          size="sm"
                          variant="primary"
                          onClick={() =>
                            setL1Target({
                              workOrderId: w.workOrderId,
                              inventoryId: it.inventoryId,
                              title: it.title,
                            })
                          }
                        >
                          <Camera size={13} />
                          Upload L1 photo
                        </Btn>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            ))
          )}
        </KCard>
      )}

      {layerTab === "l2" && (
        <KCard title="Layer 2 — Media Owner All Clear" bodyClass="divide-y divide-line">
          {data.allClears.length === 0 ? (
            <Empty title="No All Clear requests" />
          ) : (
            data.allClears.map((a) => (
              <div key={a.allClearId} className="p-5 flex flex-wrap items-center justify-between gap-3 text-[13px]">
                <div className="space-y-1 min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="font-mono font-semibold text-navy">{a.allClearId}</span>
                    <Pill tone={STATUS_TONE[a.status] ?? "neutral"}>{a.status}</Pill>
                  </div>
                  <div className="text-[12px] text-mute font-mono">
                    {a.campaignId} · Site {a.inventoryId} · Due {a.dueDate}
                  </div>
                  {a.rejectReason && (
                    <div className="text-[12px] text-destructive">Rejected: {a.rejectReason}</div>
                  )}
                  {a.status === "overdue" && (
                    <div className="text-[12px] text-destructive">
                      Overdue SLA — upload a fresh owner photo (installer photos cannot be reused).
                    </div>
                  )}
                </div>
                {a.status !== "verified" && (
                  <Btn
                    size="sm"
                    variant="primary"
                    onClick={() =>
                      setL2Target({
                        campaignId: a.campaignId,
                        inventoryId: a.inventoryId,
                        allClearId: a.allClearId,
                      })
                    }
                  >
                    <Upload size={13} />
                    Submit All Clear
                  </Btn>
                )}
              </div>
            ))
          )}
        </KCard>
      )}

      {layerTab === "l3" && (
        <KCard title="Layer 3 — Independent Monitoring" bodyClass="divide-y divide-line">
          {monitoringWos.length === 0 && data.monitorings.length === 0 ? (
            <Empty title="No monitoring assignments" />
          ) : (
            <>
              {monitoringWos.map((w) =>
                w.items.map((it) => (
                  <div
                    key={`${w.workOrderId}-${it.inventoryId}`}
                    className="p-5 flex flex-wrap items-center justify-between gap-3 text-[13px]"
                  >
                    <div className="space-y-0.5">
                      <div className="font-mono font-semibold text-navy">
                        {w.workOrderId} · {it.inventoryId}
                      </div>
                      <div className="text-ink">{it.title}</div>
                      <div className="text-[12px] text-mute">
                        Campaign {w.campaignId ?? "—"} · {it.from} to {it.to}
                      </div>
                    </div>
                    {w.campaignId && (
                      <Btn
                        size="sm"
                        variant="primary"
                        onClick={() =>
                          setL3Target({
                            campaignId: w.campaignId!,
                            inventoryId: it.inventoryId,
                            workOrderId: w.workOrderId,
                          })
                        }
                      >
                        <Eye size={13} />
                        Submit inspection
                      </Btn>
                    )}
                  </div>
                )),
              )}
              {data.monitorings.map((m) => (
                <div
                  key={m.monitoringId}
                  className="p-5 flex flex-wrap items-center justify-between gap-3 text-[13px]"
                >
                  <div className="space-y-0.5">
                    <div className="flex items-center gap-2">
                      <span className="font-mono font-semibold text-navy">{m.monitoringId}</span>
                      <Pill tone={STATUS_TONE[m.status] ?? "neutral"}>{m.status}</Pill>
                    </div>
                    <div className="text-[12px] text-mute font-mono">
                      {m.campaignId} · Site {m.inventoryId} · Visibility {m.visibilityRating}/5
                    </div>
                    {m.rejectReason && (
                      <div className="text-[12px] text-destructive">Rejected: {m.rejectReason}</div>
                    )}
                  </div>
                  {m.status !== "verified" && (
                    <Btn
                      size="sm"
                      variant="secondary"
                      onClick={() =>
                        setL3Target({ campaignId: m.campaignId, inventoryId: m.inventoryId })
                      }
                    >
                      <ClipboardCheck size={13} />
                      Resubmit
                    </Btn>
                  )}
                </div>
              ))}
            </>
          )}
        </KCard>
      )}

      {l1Target && (
        <L1UploadDialog target={l1Target} onClose={() => setL1Target(null)} />
      )}
      {checklistTarget && (
        <L1ChecklistDialog target={checklistTarget} onClose={() => setChecklistTarget(null)} />
      )}
      {l2Target && (
        <AllClearDialog target={l2Target} onClose={() => setL2Target(null)} />
      )}
      {l3Target && (
        <MonitoringDialog target={l3Target} onClose={() => setL3Target(null)} />
      )}
    </div>
  );
}

function useGeoCapture() {
  const [coords, setCoords] = useState<{ lat: string; lng: string; accuracyM: string }>({
    lat: "",
    lng: "",
    accuracyM: "",
  });
  const capture = () => {
    if (!navigator.geolocation) {
      toast.error("Location capture is unavailable in this browser");
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setCoords({
          lat: pos.coords.latitude.toFixed(6),
          lng: pos.coords.longitude.toFixed(6),
          accuracyM: String(Math.round(pos.coords.accuracy)),
        });
        toast.success("Device GPS captured");
      },
      () => toast.error("Could not read device GPS"),
      { enableHighAccuracy: true, timeout: 8000 },
    );
  };
  return { coords, setCoords, capture };
}

function L1UploadDialog({
  target,
  onClose,
}: {
  target: { workOrderId: string; inventoryId: string; title: string };
  onClose: () => void;
}) {
  const { uploadL1Proof } = useVerificationActions();
  const { coords, setCoords, capture } = useGeoCapture();
  const [stage, setStage] = useState<"before" | "after">("after");
  const [file, setFile] = useState<File | null>(null);
  const [note, setNote] = useState("");
  const [err, setErr] = useState<string | null>(null);

  const submit = async () => {
    setErr(null);
    if (!file) return setErr("Choose a photo or video file");
    const form = new FormData();
    form.append("file", file);
    form.append("inventoryId", target.inventoryId);
    form.append("photoStage", stage);
    form.append("capturedAt", new Date().toISOString());
    if (coords.lat && coords.lng) {
      form.append("lat", coords.lat);
      form.append("lng", coords.lng);
      if (coords.accuracyM) form.append("accuracyM", coords.accuracyM);
    }
    if (note.trim()) form.append("note", note.trim());

    try {
      await uploadL1Proof.mutateAsync({ workOrderId: target.workOrderId, form });
      toast.success("Layer 1 proof uploaded");
      onClose();
    } catch (e) {
      setErr((e as Error).message);
    }
  };

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Upload Layer 1 proof · {target.inventoryId}</DialogTitle>
        </DialogHeader>
        <div className="space-y-3 text-[13px]">
          <div className="space-y-1">
            <Label>Stage (min 2 before + 3 after required)</Label>
            <select
              value={stage}
              onChange={(e) => setStage(e.target.value as "before" | "after")}
              className="w-full h-9 rounded-md border border-line bg-background px-3 text-[13px]"
            >
              <option value="before">Before mounting</option>
              <option value="after">After mounting</option>
            </select>
          </div>
          <div className="space-y-1">
            <Label>Photo / Video</Label>
            <Input
              type="file"
              accept="image/*,video/mp4"
              onChange={(e) => setFile(e.target.files?.[0] ?? null)}
            />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div className="space-y-1">
              <Label>Latitude</Label>
              <Input
                value={coords.lat}
                onChange={(e) => setCoords((c) => ({ ...c, lat: e.target.value }))}
              />
            </div>
            <div className="space-y-1">
              <Label>Longitude</Label>
              <Input
                value={coords.lng}
                onChange={(e) => setCoords((c) => ({ ...c, lng: e.target.value }))}
              />
            </div>
          </div>
          <Btn size="sm" variant="secondary" type="button" onClick={capture}>
            <MapPin size={13} />
            Capture device GPS
          </Btn>
          <div className="space-y-1">
            <Label>Note</Label>
            <Input value={note} onChange={(e) => setNote(e.target.value)} />
          </div>
          <FormError message={err ?? undefined} />
        </div>
        <DialogFooter>
          <Btn variant="secondary" onClick={onClose}>
            Cancel
          </Btn>
          <Btn variant="primary" disabled={uploadL1Proof.isPending} onClick={() => void submit()}>
            Upload proof
          </Btn>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function L1ChecklistDialog({
  target,
  onClose,
}: {
  target: { workOrderId: string; inventoryId: string; title: string };
  onClose: () => void;
}) {
  const { saveL1Checklist } = useVerificationActions();
  const [state, setState] = useState({
    flexTensionOk: true,
    illuminationChecked: true,
    creativeMatchVerified: true,
    siteCleanlinessOk: true,
    obstructionFree: true,
    remarks: "",
  });
  const [err, setErr] = useState<string | null>(null);

  const submit = async () => {
    setErr(null);
    try {
      await saveL1Checklist.mutateAsync({
        workOrderId: target.workOrderId,
        inventoryId: target.inventoryId,
        checklist: {
          flexTensionOk: state.flexTensionOk,
          illuminationChecked: state.illuminationChecked,
          creativeMatchVerified: state.creativeMatchVerified,
          siteCleanlinessOk: state.siteCleanlinessOk,
          obstructionFree: state.obstructionFree,
          ...(state.remarks.trim() ? { remarks: state.remarks.trim() } : {}),
        },
      });
      toast.success("Installation checklist saved");
      onClose();
    } catch (e) {
      setErr((e as Error).message);
    }
  };

  const checks: { key: keyof Omit<typeof state, "remarks">; label: string }[] = [
    { key: "flexTensionOk", label: "Flex tension tight and crease-free" },
    { key: "illuminationChecked", label: "Illumination / lights verified" },
    { key: "creativeMatchVerified", label: "Creative matches approved artwork" },
    { key: "siteCleanlinessOk", label: "Site clean after mounting" },
    { key: "obstructionFree", label: "Line of sight obstruction-free" },
  ];

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>L1 Installation Checklist · {target.inventoryId}</DialogTitle>
        </DialogHeader>
        <div className="space-y-3 text-[13px]">
          {checks.map((c) => (
            <label key={c.key} className="flex items-center gap-2.5 cursor-pointer">
              <input
                type="checkbox"
                checked={state[c.key]}
                onChange={(e) => setState((s) => ({ ...s, [c.key]: e.target.checked }))}
              />
              <span>{c.label}</span>
            </label>
          ))}
          <div className="space-y-1">
            <Label>Remarks</Label>
            <Textarea
              rows={2}
              value={state.remarks}
              onChange={(e) => setState((s) => ({ ...s, remarks: e.target.value }))}
            />
          </div>
          <FormError message={err ?? undefined} />
        </div>
        <DialogFooter>
          <Btn variant="secondary" onClick={onClose}>
            Cancel
          </Btn>
          <Btn variant="primary" disabled={saveL1Checklist.isPending} onClick={() => void submit()}>
            Save checklist
          </Btn>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function AllClearDialog({
  target,
  onClose,
}: {
  target: { campaignId: string; inventoryId: string; allClearId: string };
  onClose: () => void;
}) {
  const { submitAllClear } = useVerificationActions();
  const { coords, setCoords, capture } = useGeoCapture();
  const [file, setFile] = useState<File | null>(null);
  const [note, setNote] = useState("");
  const [err, setErr] = useState<string | null>(null);

  const submit = async () => {
    setErr(null);
    if (!file) return setErr("Attach a fresh owner verification photo");
    if (note.trim().length < 5) return setErr("Add a confirmation note (at least 5 characters)");
    const form = new FormData();
    form.append("file", file);
    form.append("campaignId", target.campaignId);
    form.append("inventoryId", target.inventoryId);
    form.append("confirmationNote", note.trim());
    form.append("conditionOk", "true");
    form.append("capturedAt", new Date().toISOString());
    if (coords.lat && coords.lng) {
      form.append("lat", coords.lat);
      form.append("lng", coords.lng);
    }

    try {
      await submitAllClear.mutateAsync(form);
      toast.success("Layer 2 All Clear submitted for Admin review");
      onClose();
    } catch (e) {
      setErr((e as Error).message);
    }
  };

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Submit Layer 2 All Clear · {target.inventoryId}</DialogTitle>
        </DialogHeader>
        <div className="space-y-3 text-[13px]">
          <div className="space-y-1">
            <Label>Fresh site photo (cannot reuse Layer 1 installer photo)</Label>
            <Input
              type="file"
              accept="image/*"
              onChange={(e) => setFile(e.target.files?.[0] ?? null)}
            />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div className="space-y-1">
              <Label>Latitude</Label>
              <Input
                value={coords.lat}
                onChange={(e) => setCoords((c) => ({ ...c, lat: e.target.value }))}
              />
            </div>
            <div className="space-y-1">
              <Label>Longitude</Label>
              <Input
                value={coords.lng}
                onChange={(e) => setCoords((c) => ({ ...c, lng: e.target.value }))}
              />
            </div>
          </div>
          <Btn size="sm" variant="secondary" type="button" onClick={capture}>
            <MapPin size={13} />
            Capture device GPS
          </Btn>
          <div className="space-y-1">
            <Label>Owner confirmation note</Label>
            <Textarea rows={3} value={note} onChange={(e) => setNote(e.target.value)} />
          </div>
          <FormError message={err ?? undefined} />
        </div>
        <DialogFooter>
          <Btn variant="secondary" onClick={onClose}>
            Cancel
          </Btn>
          <Btn variant="primary" disabled={submitAllClear.isPending} onClick={() => void submit()}>
            Submit All Clear
          </Btn>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function MonitoringDialog({
  target,
  onClose,
}: {
  target: { campaignId: string; inventoryId: string; workOrderId?: string };
  onClose: () => void;
}) {
  const { submitMonitoring } = useVerificationActions();
  const { coords, setCoords, capture } = useGeoCapture();
  const [file, setFile] = useState<File | null>(null);
  const [visibilityRating, setVisibilityRating] = useState("5");
  const [illuminationWorking, setIlluminationWorking] = useState(true);
  const [damageObserved, setDamageObserved] = useState(false);
  const [obstructionObserved, setObstructionObserved] = useState(false);
  const [findings, setFindings] = useState("");
  const [err, setErr] = useState<string | null>(null);

  const submit = async () => {
    setErr(null);
    if (!file) return setErr("Attach an independent inspection photo");
    if (findings.trim().length < 5) return setErr("Provide inspection findings (at least 5 characters)");
    const form = new FormData();
    form.append("file", file);
    form.append("campaignId", target.campaignId);
    form.append("inventoryId", target.inventoryId);
    if (target.workOrderId) form.append("workOrderId", target.workOrderId);
    form.append("visibilityRating", visibilityRating);
    form.append("illuminationWorking", String(illuminationWorking));
    form.append("damageObserved", String(damageObserved));
    form.append("obstructionObserved", String(obstructionObserved));
    form.append("findings", findings.trim());
    form.append("capturedAt", new Date().toISOString());
    if (coords.lat && coords.lng) {
      form.append("lat", coords.lat);
      form.append("lng", coords.lng);
    }

    try {
      await submitMonitoring.mutateAsync(form);
      toast.success("Layer 3 monitoring inspection submitted");
      onClose();
    } catch (e) {
      setErr((e as Error).message);
    }
  };

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Layer 3 Monitoring Inspection · {target.inventoryId}</DialogTitle>
        </DialogHeader>
        <div className="space-y-3 text-[13px]">
          <div className="space-y-1">
            <Label>Fresh independent photo</Label>
            <Input
              type="file"
              accept="image/*"
              onChange={(e) => setFile(e.target.files?.[0] ?? null)}
            />
          </div>
          <div className="space-y-1">
            <Label>Visibility rating (1–5)</Label>
            <Input
              type="number"
              min={1}
              max={5}
              value={visibilityRating}
              onChange={(e) => setVisibilityRating(e.target.value)}
            />
          </div>
          <div className="space-y-1.5">
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={illuminationWorking}
                onChange={(e) => setIlluminationWorking(e.target.checked)}
              />
              <span>Illumination working</span>
            </label>
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={damageObserved}
                onChange={(e) => setDamageObserved(e.target.checked)}
              />
              <span>Damage observed</span>
            </label>
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={obstructionObserved}
                onChange={(e) => setObstructionObserved(e.target.checked)}
              />
              <span>Obstruction observed</span>
            </label>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div className="space-y-1">
              <Label>Latitude</Label>
              <Input
                value={coords.lat}
                onChange={(e) => setCoords((c) => ({ ...c, lat: e.target.value }))}
              />
            </div>
            <div className="space-y-1">
              <Label>Longitude</Label>
              <Input
                value={coords.lng}
                onChange={(e) => setCoords((c) => ({ ...c, lng: e.target.value }))}
              />
            </div>
          </div>
          <Btn size="sm" variant="secondary" type="button" onClick={capture}>
            <MapPin size={13} />
            Capture device GPS
          </Btn>
          <div className="space-y-1">
            <Label>Inspection findings</Label>
            <Textarea rows={3} value={findings} onChange={(e) => setFindings(e.target.value)} />
          </div>
          <FormError message={err ?? undefined} />
        </div>
        <DialogFooter>
          <Btn variant="secondary" onClick={onClose}>
            Cancel
          </Btn>
          <Btn variant="primary" disabled={submitMonitoring.isPending} onClick={() => void submit()}>
            Submit inspection
          </Btn>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
