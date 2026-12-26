import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { toast } from "sonner";
import { Btn, KCard, Loading, Pill, Row } from "@/components/app/kit";
import { Field, FormError } from "@/components/app/AuthShell";
import { PasswordChangeForm } from "@/components/app/PasswordChangeForm";
import { TwoFactorSetup } from "@/components/app/TwoFactorSetup";
import {
  ROLE_HOME,
  ROLE_LABEL,
  isAdminSide,
  useLogout,
  useSession,
  useTwoFactor,
} from "@/lib/auth";
import { WorkspaceShell } from "@/components/app/WorkspaceShell";
import { AdminShell } from "@/components/app/admin/AdminShell";
import { VendorShell } from "@/components/app/vendor/VendorShell";
import type { VendorRole } from "@oohrena/shared";
import { BarChart3, LayoutDashboard } from "lucide-react";

export const Route = createFileRoute("/account")({
  head: () => ({ meta: [{ title: "Account — OOHRENA" }] }),
  component: AccountPage,
});

function AccountPage() {
  const { data: user } = useSession();
  if (!user) return <Loading />;
  const content = (
    <main className="max-w-[720px] mx-auto px-4 md:px-8 py-6 space-y-5">
      <h1 className="text-[22px] font-semibold">Account</h1>
      <KCard title="Profile" bodyClass="px-5 divide-y divide-line">
        <Row k="Name" v={user.fullName} />
        <Row k="Email" v={user.email} />
        <Row k="Role" v={ROLE_LABEL[user.role]} />
        <Row k="User ID" v={<span className="font-mono">{user.userId}</span>} />
      </KCard>
      <TwoFactorCard enabled={!!user.twoFactorEnabled} />
      <PasswordCard />
      <DevicesCard />
    </main>
  );
  // Live test 17 Dec (A25, PT6, C5): the account page keeps the role's own menu where it has a shared layout.
  if (isAdminSide(user.role)) return <AdminShell tab="overview">{content}</AdminShell>;
  if (user.role === "vendor")
    return (
      <VendorShell tab="account" vendorRole={(user.vendorRole ?? "owner") as VendorRole}>
        {content}
      </VendorShell>
    );
  return (
    <WorkspaceShell
      label={ROLE_LABEL[user.role]}
      groups={[
        {
          items: [
            {
              id: "home",
              label: "My workspace",
              icon: LayoutDashboard,
              to: ROLE_HOME[user.role],
              active: false,
            },
            // Partners have no reports; "Account & Security" at the foot of the menu is this page.
            ...(user.role === "growth_partner"
              ? []
              : [
                  {
                    id: "reports",
                    label: "Reports",
                    icon: BarChart3,
                    to: "/reports" as const,
                    active: false,
                  },
                ]),
          ],
        },
      ]}
    >
      {content}
    </WorkspaceShell>
  );
}

function TwoFactorCard({ enabled }: { enabled: boolean }) {
  const tf = useTwoFactor();
  const [mode, setMode] = useState<"idle" | "setup" | "disable">("idle");
  const [f, setF] = useState({ password: "", code: "" });
  const [error, setError] = useState<string>();

  return (
    <KCard
      title="Two-factor"
      right={<Pill tone={enabled ? "verified" : "neutral"}>{enabled ? "On" : "Off"}</Pill>}
    >
      {mode === "setup" ? (
        <TwoFactorSetup
          start={() => tf.setup.mutateAsync()}
          verify={(code) =>
            tf.verify.mutateAsync(code).then(() => {
              toast.success("Two-factor is on");
              setMode("idle");
            })
          }
          busy={tf.verify.isPending}
        />
      ) : mode === "disable" ? (
        <form
          noValidate
          className="space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            setError(undefined);
            tf.disable.mutate(f, {
              onSuccess: () => {
                toast.success("Two-factor is off");
                setF({ password: "", code: "" });
                setMode("idle");
              },
              onError: (err) => setError(err.message),
            });
          }}
        >
          <FormError message={error} />
          <Field
            id="tf-password"
            label="Password"
            type="password"
            autoComplete="current-password"
            value={f.password}
            onChange={(e) => setF({ ...f, password: e.target.value })}
          />
          <Field
            id="tf-code"
            label="Code or recovery code"
            autoComplete="one-time-code"
            value={f.code}
            onChange={(e) => setF({ ...f, code: e.target.value })}
          />
          <div className="flex justify-end gap-2">
            <Btn type="button" variant="secondary" onClick={() => setMode("idle")}>
              Back
            </Btn>
            <Btn type="submit" variant="danger" disabled={tf.disable.isPending}>
              Turn off
            </Btn>
          </div>
        </form>
      ) : enabled ? (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <span className="text-[13px]">Sign-in asks for a code from your app.</span>
          <Btn size="sm" variant="secondary" onClick={() => setMode("disable")}>
            Turn off
          </Btn>
        </div>
      ) : (
        <div className="flex justify-end">
          <Btn size="sm" onClick={() => setMode("setup")}>
            Turn on
          </Btn>
        </div>
      )}
    </KCard>
  );
}

function PasswordCard() {
  return (
    <KCard title="Password">
      <PasswordChangeForm
        onDone={() => toast.success("Password changed. Other devices are signed out.")}
      />
    </KCard>
  );
}

/** Ends every session of this account, this one too (UAT-SC-01). */
function DevicesCard() {
  const nav = useNavigate();
  const out = useLogout({ everywhere: true });
  const signOut = () =>
    out.mutateAsync().then(
      () => {
        toast.success("Signed out on every device");
        void nav({ to: "/login", replace: true });
      },
      (e: Error) => toast.error(e.message),
    );
  return (
    <KCard title="Signed-in devices">
      <div className="flex justify-end">
        <Btn size="sm" variant="secondary" loading={out.isPending} onClick={() => void signOut()}>
          Sign out everywhere
        </Btn>
      </div>
    </KCard>
  );
}
