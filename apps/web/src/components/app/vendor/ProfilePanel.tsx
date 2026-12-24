import { useRef, useState } from "react";
import { toast } from "sonner";
import { Link } from "@tanstack/react-router";
import { ExternalLink, ImagePlus } from "lucide-react";
import { vendorProfileInput, type VendorProfileView } from "@oohrena/shared";
import { Btn, KCard, Loading, Row } from "@/components/app/kit";
import { Field, FormError } from "@/components/app/AuthShell";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { ApiError, assetUrl } from "@/lib/api";
import { useSaveVendorProfile, useUploadVendorLogo, useVendorProfile } from "@/lib/inventory-api";

type Form = {
  displayName: string;
  about: string;
  contactPhone: string;
  contactEmail: string;
  website: string;
  cities: string;
};
const toForm = (p: VendorProfileView): Form => ({
  displayName: p.displayName ?? "",
  about: p.about ?? "",
  contactPhone: p.contactPhone ?? "",
  contactEmail: p.contactEmail ?? "",
  website: p.website ?? "",
  cities: p.cities.join(", "),
});

/** The vendor's public page (/v/<VendorID>): name, logo, about, contact, cities (test report 14 Dec). */
export function ProfilePanel({
  vendorId,
  legalName,
  canEdit,
}: {
  vendorId: string;
  legalName: string;
  canEdit: boolean;
}) {
  const q = useVendorProfile();
  const save = useSaveVendorProfile();
  const logo = useUploadVendorLogo();
  const fileRef = useRef<HTMLInputElement>(null);
  const [f, setF] = useState<Form | null>(null);
  const [errs, setErrs] = useState<Partial<Record<keyof Form, string>>>({});
  const [formError, setFormError] = useState<string>();

  if (q.isPending)
    return (
      <KCard title="Public profile">
        <Loading />
      </KCard>
    );
  if (q.isError)
    return (
      <KCard title="Public profile">
        <FormError message={q.error.message} />
      </KCard>
    );
  const p = q.data;

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!f) return;
    setFormError(undefined);
    const opt = (v: string) => (v.trim() ? v.trim() : undefined);
    const body = {
      displayName: opt(f.displayName),
      about: opt(f.about),
      contactPhone: opt(f.contactPhone),
      contactEmail: opt(f.contactEmail),
      website: opt(f.website),
      cities: f.cities
        .split(",")
        .map((c) => c.trim())
        .filter(Boolean),
    };
    const r = vendorProfileInput.safeParse(body);
    if (!r.success) {
      const fe = r.error.flatten().fieldErrors as Record<string, string[] | undefined>;
      return setErrs(Object.fromEntries(Object.entries(fe).map(([k, v]) => [k, v?.[0] ?? ""])));
    }
    setErrs({});
    save.mutate(r.data, {
      onSuccess: () => {
        toast.success("Profile saved");
        setF(null);
      },
      onError: (err) => {
        if (err instanceof ApiError && Object.keys(err.fieldErrors).length)
          setErrs(
            Object.fromEntries(Object.entries(err.fieldErrors).map(([k, v]) => [k, v[0] ?? ""])),
          );
        else setFormError(err.message);
      },
    });
    return undefined;
  }

  return (
    <KCard
      title="Public profile"
      right={
        <div className="flex gap-2">
          <Link
            to="/v/$vendorId"
            params={{ vendorId }}
            className="inline-flex h-8 items-center gap-1 px-2 text-[12px] text-mute hover:text-ink"
          >
            <ExternalLink size={13} /> View
          </Link>
          {canEdit && !f && (
            <Btn size="sm" variant="secondary" onClick={() => setF(toForm(p))}>
              Edit
            </Btn>
          )}
        </div>
      }
    >
      <div className="flex items-center gap-4 mb-4">
        {p.logoUrl ? (
          <img
            src={assetUrl(p.logoUrl)}
            alt="Logo"
            className="size-16 rounded-xl border border-line object-cover"
          />
        ) : (
          <div className="size-16 rounded-xl bg-muted grid place-items-center text-mute text-[11px]">
            No logo
          </div>
        )}
        {canEdit && (
          <>
            <Btn
              size="sm"
              variant="secondary"
              disabled={logo.isPending}
              onClick={() => fileRef.current?.click()}
            >
              <ImagePlus size={14} />{" "}
              {logo.isPending ? "Uploading…" : p.logoUrl ? "Change logo" : "Add logo"}
            </Btn>
            <input
              ref={fileRef}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file)
                  logo.mutate(file, {
                    onSuccess: () => toast.success("Logo saved"),
                    onError: (err) => toast.error(err.message),
                    onSettled: () => {
                      if (fileRef.current) fileRef.current.value = "";
                    },
                  });
              }}
            />
          </>
        )}
      </div>
      {f ? (
        <form onSubmit={submit} noValidate className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="sm:col-span-2">
            <FormError message={formError} />
          </div>
          <Field
            id="pp-name"
            label={`Display name (legal: ${legalName})`}
            value={f.displayName}
            error={errs.displayName}
            onChange={(e) => setF({ ...f, displayName: e.target.value })}
          />
          <Field
            id="pp-web"
            label="Website"
            value={f.website}
            error={errs.website}
            onChange={(e) => setF({ ...f, website: e.target.value })}
          />
          <Field
            id="pp-phone"
            label="Contact mobile"
            type="tel"
            value={f.contactPhone}
            error={errs.contactPhone}
            onChange={(e) => setF({ ...f, contactPhone: e.target.value })}
          />
          <Field
            id="pp-email"
            label="Contact email"
            type="email"
            value={f.contactEmail}
            error={errs.contactEmail}
            onChange={(e) => setF({ ...f, contactEmail: e.target.value })}
          />
          <Field
            id="pp-cities"
            label="Cities you operate in (comma separated)"
            className="sm:col-span-2"
            value={f.cities}
            error={errs.cities}
            onChange={(e) => setF({ ...f, cities: e.target.value })}
          />
          <div className="sm:col-span-2 space-y-1.5">
            <Label htmlFor="pp-about" className="text-[13px] text-ink">
              About
            </Label>
            <Textarea
              id="pp-about"
              rows={4}
              value={f.about}
              aria-invalid={!!errs.about}
              onChange={(e) => setF({ ...f, about: e.target.value })}
            />
            {errs.about && <p className="text-[12px] text-destructive">{errs.about}</p>}
          </div>
          <div className="sm:col-span-2 flex justify-end gap-2">
            <Btn type="button" variant="secondary" onClick={() => setF(null)}>
              Cancel
            </Btn>
            <Btn type="submit" disabled={save.isPending}>
              {save.isPending ? "Saving…" : "Save"}
            </Btn>
          </div>
        </form>
      ) : (
        <div className="divide-y divide-line text-[13px]">
          <Row k="Display name" v={p.displayName ?? legalName} />
          <Row k="About" v={p.about ?? "—"} />
          <Row
            k="Contact"
            v={[p.contactPhone, p.contactEmail].filter(Boolean).join(" · ") || "—"}
          />
          <Row k="Website" v={p.website ?? "—"} />
          <Row k="Cities" v={p.cities.length ? p.cities.join(", ") : "—"} />
        </div>
      )}
    </KCard>
  );
}
