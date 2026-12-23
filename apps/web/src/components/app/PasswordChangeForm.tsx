import { useState } from "react";
import { changePasswordInput } from "@oohrena/shared";
import { Btn } from "@/components/app/kit";
import { Field, FormError } from "@/components/app/AuthShell";
import { useChangePassword } from "@/lib/auth";

/** Current password + new password twice. Used on Account and on the forced change after an admin reset. */
export function PasswordChangeForm({
  currentLabel = "Current password",
  submitLabel = "Change password",
  onDone,
}: {
  currentLabel?: string;
  submitLabel?: string;
  onDone: () => void;
}) {
  const change = useChangePassword();
  const [f, setF] = useState({ currentPassword: "", newPassword: "" });
  const [confirm, setConfirm] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string>();

  return (
    <form
      noValidate
      className="space-y-3"
      onSubmit={(e) => {
        e.preventDefault();
        setFormError(undefined);
        const p = changePasswordInput.safeParse(f);
        if (!p.success) {
          const fe = p.error.flatten().fieldErrors;
          return setErrors(
            Object.fromEntries(Object.entries(fe).map(([k, v]) => [k, v?.[0] ?? ""])),
          );
        }
        if (confirm !== f.newPassword) return setErrors({ confirm: "Passwords don't match" });
        if (f.newPassword === f.currentPassword)
          return setErrors({ newPassword: "Choose a new password, not the current one" });
        setErrors({});
        change.mutate(p.data, {
          onSuccess: () => {
            setF({ currentPassword: "", newPassword: "" });
            setConfirm("");
            onDone();
          },
          onError: (err) => setFormError(err.message),
        });
        return undefined;
      }}
    >
      <FormError message={formError} />
      <Field
        id="pw-current"
        label={currentLabel}
        type="password"
        autoComplete="current-password"
        value={f.currentPassword}
        error={errors["currentPassword"]}
        onChange={(e) => setF({ ...f, currentPassword: e.target.value })}
      />
      <Field
        id="pw-new"
        label="New password (10+ characters: A–Z, a–z, 0–9, symbol)"
        type="password"
        autoComplete="new-password"
        value={f.newPassword}
        error={errors["newPassword"]}
        onChange={(e) => setF({ ...f, newPassword: e.target.value })}
      />
      <Field
        id="pw-confirm"
        label="Confirm new password"
        type="password"
        autoComplete="new-password"
        value={confirm}
        error={errors["confirm"]}
        onChange={(e) => setConfirm(e.target.value)}
      />
      <div className="flex justify-end">
        <Btn type="submit" disabled={change.isPending}>
          {change.isPending ? "Saving…" : submitLabel}
        </Btn>
      </div>
    </form>
  );
}
