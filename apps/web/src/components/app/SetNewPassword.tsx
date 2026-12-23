import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import type { SessionUser } from "@oohrena/shared";
import { AuthShell } from "@/components/app/AuthShell";
import { PasswordChangeForm } from "@/components/app/PasswordChangeForm";
import { SESSION_KEY, useLogout } from "@/lib/auth";

/**
 * Signed in with a temporary password a Central Admin gave: the API opens nothing else until the person chooses
 * their own, so every workspace shows this instead.
 */
export function SetNewPassword({ user }: { user: SessionUser }) {
  const qc = useQueryClient();
  const logout = useLogout();
  return (
    <AuthShell
      title="Choose a new password"
      footer={
        <button
          type="button"
          className="underline underline-offset-2 hover:text-ink"
          disabled={logout.isPending}
          onClick={() => logout.mutate()}
        >
          Sign out ({user.email})
        </button>
      }
    >
      <PasswordChangeForm
        currentLabel="Temporary password"
        submitLabel="Save password"
        onDone={() => {
          toast.success("Password changed");
          void qc.invalidateQueries({ queryKey: SESSION_KEY });
        }}
      />
    </AuthShell>
  );
}
