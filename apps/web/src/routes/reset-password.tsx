import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { resetPasswordInput } from "@oohrena/shared";
import { ApiError, api } from "@/lib/api";
import { AuthShell, Field, FormError } from "@/components/app/AuthShell";
import { Btn, btnClass } from "@/components/app/kit";

/** Opened from the password-reset email and from staff invite emails (`?token=…`). */
export const Route = createFileRoute("/reset-password")({
  validateSearch: (s: Record<string, unknown>): { token?: string } =>
    typeof s["token"] === "string" && s["token"] ? { token: s["token"] } : {},
  head: () => ({ meta: [{ title: "Set a new password — OOHRENA" }] }),
  component: ResetPasswordPage,
});

function ResetPasswordPage() {
  const { token } = Route.useSearch();
  const [form, setForm] = useState({ password: "", confirm: "" });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [askTerms, setAskTerms] = useState(false);
  const [accept, setAccept] = useState(false);
  const reset = useMutation({
    mutationFn: (body: { token: string; password: string; acceptTerms?: boolean | undefined }) =>
      api<{ message: string }>("/auth/reset-password", { method: "POST", body }),
    // An account a colleague made for a vendor: the person accepts the policies here, once.
    onError: (e) => {
      if (e instanceof ApiError && e.code === "CONSENT_REQUIRED") setAskTerms(true);
    },
  });
  const consent = reset.error instanceof ApiError && reset.error.code === "CONSENT_REQUIRED";

  const signIn = (
    <Link to="/login" className="text-saffron-deep font-semibold hover:underline">
      Go to sign in
    </Link>
  );

  if (!token) {
    return (
      <AuthShell
        title="Link incomplete"
        sub="This link is incomplete. Open it from your email again."
        footer={signIn}
      >
        <Link to="/forgot-password" className={btnClass({ className: "w-full" })}>
          Request a new link
        </Link>
      </AuthShell>
    );
  }

  if (reset.isSuccess) {
    return <AuthShell title="Password updated" sub={reset.data.message} footer={signIn} />;
  }

  function submit(e: React.FormEvent) {
    e.preventDefault();
    const parsed = resetPasswordInput.safeParse({
      token,
      password: form.password,
      ...(accept ? { acceptTerms: true } : {}),
    });
    const next: Record<string, string> = {};
    if (!parsed.success) {
      next["password"] =
        parsed.error.flatten().fieldErrors.password?.[0] ?? "Choose a stronger password";
    }
    if (form.password !== form.confirm) next["confirm"] = "Passwords don't match";
    setErrors(next);
    if (parsed.success && !next["confirm"]) reset.mutate(parsed.data);
  }

  return (
    <AuthShell title="Set a new password" footer={signIn}>
      <FormError
        message={
          consent
            ? "Accept the policies to continue"
            : reset.error
              ? `${reset.error.message}. If the link has expired, request a new one from “Forgot password”.`
              : undefined
        }
      />
      <form onSubmit={submit} noValidate className="space-y-4">
        <Field
          id="password"
          label="New password"
          type="password"
          autoComplete="new-password"
          value={form.password}
          error={errors["password"]}
          onChange={(e) => setForm({ ...form, password: e.target.value })}
        />
        <Field
          id="confirm"
          label="Confirm new password"
          type="password"
          autoComplete="new-password"
          value={form.confirm}
          error={errors["confirm"]}
          onChange={(e) => setForm({ ...form, confirm: e.target.value })}
        />
        {askTerms && (
          <label className="flex items-start gap-2.5 text-[13px] text-ink">
            <input
              type="checkbox"
              className="mt-0.5 size-4"
              checked={accept}
              onChange={(e) => setAccept(e.target.checked)}
            />
            <span>
              I accept the Privacy Policy, Terms of Use and the Confidentiality &amp;
              Anti-circumvention Agreement (v1.0).
            </span>
          </label>
        )}
        <Btn type="submit" className="w-full" disabled={reset.isPending}>
          {reset.isPending ? "Saving…" : "Save new password"}
        </Btn>
      </form>
    </AuthShell>
  );
}
