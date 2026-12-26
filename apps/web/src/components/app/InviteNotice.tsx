import { Notice } from "@/components/app/kit";
import type { Invite } from "@/lib/crm-api";

/** Whether the set-password link left by email. */
export const InviteNotice = ({ i }: { i: Invite }) => (
  <Notice tone={i.inviteSent ? "verified" : "hold"}>
    {i.inviteSent ? "Invitation sent. The link works for 7 days." : "The invitation email failed."}
    {i.devInviteLink && (
      <div className="mt-1 break-all text-[12px]">
        Set-password link (development): {i.devInviteLink}
      </div>
    )}
  </Notice>
);
