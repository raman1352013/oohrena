import { useState, type ReactNode } from "react";
import { LocateFixed, Paperclip, X } from "lucide-react";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Field, FormError } from "@/components/app/AuthShell";
import { Btn } from "@/components/app/kit";
import { ApiError } from "@/lib/api";
import { selectCls } from "@/lib/format";
import { captureLocation, type Fix } from "@/lib/location";
import { cn } from "@/lib/utils";

/** The labelled inputs `Field` doesn't cover: choice, long text, date with time, files with a location. */
function Wrap({
  id,
  label,
  required,
  error,
  className,
  children,
}: {
  id: string;
  label: string;
  required?: boolean | undefined;
  error?: string | undefined;
  className?: string | undefined;
  children: ReactNode;
}) {
  return (
    <div className={cn("space-y-1.5", className)}>
      <Label htmlFor={id} className="text-[13px] text-ink">
        {label}
        {required && (
          <span aria-hidden className="text-destructive">
            {" "}
            *
          </span>
        )}
      </Label>
      {children}
      {error && (
        <p id={`${id}-err`} className="text-[12px] text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}

export type Option = { value: string; label: string };
export function SelectField({
  id,
  label,
  value,
  onChange,
  options,
  empty,
  error,
  required,
  disabled,
  className,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (v: string) => void;
  options: readonly Option[];
  /** Text of the "nothing chosen" option; leave out when a choice is always made. */
  empty?: string | undefined;
  error?: string | undefined;
  required?: boolean | undefined;
  disabled?: boolean | undefined;
  className?: string | undefined;
}) {
  return (
    <Wrap id={id} label={label} required={required} error={error} className={className}>
      <select
        id={id}
        value={value}
        disabled={disabled}
        aria-invalid={!!error}
        onChange={(e) => onChange(e.target.value)}
        className={cn(selectCls, error && "border-destructive")}
      >
        {empty !== undefined && <option value="">{empty}</option>}
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </Wrap>
  );
}

export function AreaField({
  id,
  label,
  value,
  onChange,
  error,
  required,
  rows = 3,
  className,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (v: string) => void;
  error?: string | undefined;
  required?: boolean | undefined;
  rows?: number | undefined;
  className?: string | undefined;
}) {
  return (
    <Wrap id={id} label={label} required={required} error={error} className={className}>
      <Textarea
        id={id}
        rows={rows}
        value={value}
        aria-invalid={!!error}
        onChange={(e) => onChange(e.target.value)}
        className={cn("bg-card", error && "border-destructive")}
      />
    </Wrap>
  );
}

/** Date with time, shown and typed in Indian time ("2026-12-21T10:30"). */
export const WhenField = (p: {
  id: string;
  label: string;
  value: string;
  onChange: (v: string) => void;
  error?: string | undefined;
  required?: boolean | undefined;
  min?: string | undefined;
  className?: string | undefined;
}) => (
  <Field
    id={p.id}
    label={p.label}
    type="datetime-local"
    value={p.value}
    min={p.min}
    required={p.required}
    error={p.error}
    className={p.className ?? ""}
    onChange={(e) => p.onChange(e.target.value)}
  />
);

/** Photos or documents, with the position of the phone when the person adds it. */
export function EvidenceInput({
  id,
  label,
  accept,
  files,
  onFiles,
  fix,
  onFix,
  error,
  max,
}: {
  id: string;
  label: string;
  accept: string;
  files: File[];
  onFiles: (f: File[]) => void;
  fix: Fix | null;
  onFix: (f: Fix | null) => void;
  error?: string | undefined;
  max: number;
}) {
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string>();
  async function locate() {
    setBusy(true);
    setProblem(undefined);
    try {
      onFix(await captureLocation());
    } catch (e) {
      setProblem(e instanceof Error ? e.message : "Couldn't find the location");
    } finally {
      setBusy(false);
    }
  }
  return (
    <Wrap id={id} label={label} error={error ?? problem}>
      <div className="flex flex-wrap gap-2">
        <label
          htmlFor={id}
          className="h-11 px-4 rounded-lg border border-line bg-card inline-flex items-center gap-2 text-[13px] font-semibold cursor-pointer hover:bg-canvas"
        >
          <Paperclip size={15} aria-hidden />
          {files.length ? "Add more" : "Choose files"}
        </label>
        <input
          id={id}
          type="file"
          multiple
          accept={accept}
          className="sr-only"
          onChange={(e) => {
            onFiles([...files, ...Array.from(e.target.files ?? [])].slice(0, max));
            e.target.value = "";
          }}
        />
        <Btn type="button" variant="secondary" loading={busy} onClick={() => void locate()}>
          <LocateFixed size={15} aria-hidden />
          {fix ? `Location ±${Math.round(fix.accuracyM)} m` : "Add location"}
        </Btn>
      </div>
      {files.length > 0 && (
        <ul className="space-y-1 text-[12px]">
          {files.map((f, i) => (
            <li key={`${f.name}-${i}`} className="flex items-center gap-2">
              <span className="truncate">{f.name}</span>
              <button
                type="button"
                aria-label={`Remove ${f.name}`}
                className="p-1 text-mute hover:text-ink"
                onClick={() => onFiles(files.filter((_, x) => x !== i))}
              >
                <X size={13} aria-hidden />
              </button>
            </li>
          ))}
        </ul>
      )}
    </Wrap>
  );
}

export type Errors = Record<string, string | undefined>;
/** One line of what went wrong, plus the message for each field the server refused. */
// eslint-disable-next-line react-refresh/only-export-components -- helper shared by the form components here, used in many screens
export function problemsOf(e: unknown): { message: string; fields: Errors } {
  const fields =
    e instanceof ApiError
      ? Object.fromEntries(Object.entries(e.fieldErrors).map(([k, v]) => [k, v?.[0]]))
      : {};
  return { message: e instanceof Error ? e.message : String(e), fields };
}

/** A form in a dialog: title, error line, Cancel and one action. */
export function FormDialog({
  title,
  action,
  busy,
  disabled,
  error,
  wide,
  danger,
  onSubmit,
  onClose,
  children,
}: {
  title: string;
  action: string;
  busy: boolean;
  /** Nothing to submit yet. */
  disabled?: boolean | undefined;
  error?: string | undefined;
  wide?: boolean | undefined;
  danger?: boolean | undefined;
  onSubmit: () => void;
  onClose: () => void;
  children: ReactNode;
}) {
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent
        className={cn("max-h-[90vh] overflow-y-auto", wide ? "max-w-2xl" : "max-w-md")}
      >
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
        </DialogHeader>
        <form
          noValidate
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            onSubmit();
          }}
        >
          <FormError message={error} />
          {children}
          <div className="flex justify-end gap-2 pt-1">
            <Btn type="button" variant="secondary" onClick={onClose}>
              Cancel
            </Btn>
            <Btn
              type="submit"
              variant={danger ? "danger" : "primary"}
              loading={busy}
              disabled={disabled}
            >
              {action}
            </Btn>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
