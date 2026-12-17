import { toast } from "sonner";
import { Copy, MessageCircle, Share2 } from "lucide-react";
import type { CoinReason, ReferralKind, ReferralStatus, Role } from "@oohrena/shared";
import { fmtDate } from "@/lib/format";
import { useMyReferrals, useMyWallet } from "@/lib/referral-api";
import { buildReferralLink, SHARE_COPY, whatsappShareUrl } from "@/lib/share-text";
import { Btn, Empty, KCard, Loading, Pill, Row, Stats } from "@/components/app/kit";

const REF_STATUS_LABEL: Record<ReferralStatus, string> = {
  pending: "Pending",
  qualified: "Earned",
  rewarded: "Earned",
  rejected: "Not eligible",
};
const REF_STATUS_TONE: Record<ReferralStatus, "saffron" | "verified" | "neutral"> = {
  pending: "saffron",
  qualified: "verified",
  rewarded: "verified",
  rejected: "neutral",
};

const KIND_LABEL: Record<ReferralKind, string> = {
  b2b: "Vendor",
  b2c: "Client",
  c2c: "Client",
  c2v: "Vendor",
  sv: "Partner",
};

const REASON_LABEL: Record<CoinReason, string> = {
  welcome_bonus: "Welcome bonus",
  referral_reward: "Referral reward",
  release: "Coins unlocked",
  reversal: "Reversal",
  admin_adjust: "Wallet adjustment",
};

export function WalletPanel({ role }: { role: Role }) {
  const wallet = useMyWallet();
  const ref = useMyReferrals();

  if (wallet.isPending || ref.isPending) return <Loading rows={4} />;
  if (wallet.isError)
    return <div className="text-destructive text-[13px]">{wallet.error.message}</div>;
  if (ref.isError) return <div className="text-destructive text-[13px]">{ref.error.message}</div>;

  const w = wallet.data;
  const r = ref.data;
  const code = r.code ?? "";
  const origin = typeof window !== "undefined" ? window.location.origin : "https://oohrena.com";
  const vendorLink = code ? buildReferralLink(origin, code, "vendor") : "";
  const clientLink = code ? buildReferralLink(origin, code, "client") : "";

  const copyLink = async (url: string) => {
    try {
      await navigator.clipboard.writeText(url);
      toast.success("Link copied");
    } catch {
      toast.error("Copy failed");
    }
  };

  const shareNative = async (text: string, url: string) => {
    if (typeof navigator !== "undefined" && typeof navigator.share === "function") {
      try {
        await navigator.share({ title: SHARE_COPY.title, text, url });
        return;
      } catch {
        // User cancelled or share unsupported; fall back to copy
      }
    }
    await copyLink(url);
  };

  const isPartner = role === "growth_partner";

  return (
    <div className="space-y-5">
      <Stats
        items={[
          { label: "Available coins", value: w.available, tone: "verified" },
          { label: "Pending coins", value: w.pending, tone: w.pending > 0 ? "hold" : undefined },
        ]}
      />

      {code && (
        <KCard title="Share & earn">
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-line bg-canvas px-4 py-3">
              <div>
                <div className="text-[12px] text-mute">Your code</div>
                <div className="font-mono text-[18px] font-semibold tracking-wider text-ink">
                  {code}
                </div>
              </div>
              <Btn
                variant="secondary"
                size="sm"
                onClick={() => void copyLink(role === "vendor" ? vendorLink : clientLink)}
              >
                <Copy size={14} />
                Copy link
              </Btn>
            </div>

            <div className="flex flex-wrap gap-2">
              <Btn
                size="sm"
                onClick={() =>
                  void shareNative(
                    role === "vendor" ? SHARE_COPY.vendorText : SHARE_COPY.clientText,
                    role === "vendor" ? vendorLink : clientLink,
                  )
                }
              >
                <Share2 size={14} />
                {role === "vendor" ? "Invite a vendor" : "Invite a client"}
              </Btn>
              <a
                href={whatsappShareUrl(
                  role === "vendor" ? SHARE_COPY.vendorText : SHARE_COPY.clientText,
                  role === "vendor" ? vendorLink : clientLink,
                )}
                target="_blank"
                rel="noreferrer"
              >
                <Btn variant="secondary" size="sm" type="button">
                  <MessageCircle size={14} />
                  WhatsApp
                </Btn>
              </a>
              {role === "vendor" && (
                <Btn
                  variant="secondary"
                  size="sm"
                  onClick={() => void shareNative(SHARE_COPY.clientText, clientLink)}
                >
                  <Share2 size={14} />
                  Invite a client
                </Btn>
              )}
            </div>
          </div>
        </KCard>
      )}

      {!isPartner && (
        <KCard title="Rewards" bodyClass="px-5 divide-y divide-line">
          <Row k="Vendor joins" v={`${role === "vendor" ? r.rates.b2b : r.rates.c2v} coins`} />
          <Row k="Client joins" v={`${role === "vendor" ? r.rates.b2c : r.rates.c2c} coins`} />
        </KCard>
      )}

      <KCard title="Sign-ups with your code" bodyClass="divide-y divide-line">
        {!r.referrals.length ? (
          <Empty title="No sign-ups with your code" />
        ) : (
          r.referrals.map((item) => (
            <div
              key={item.id}
              className="px-5 py-3 flex flex-wrap items-center justify-between gap-3 text-[13px]"
            >
              <div>
                <div className="font-medium text-ink">{item.refereeName}</div>
                <div className="text-[12px] text-mute">
                  {KIND_LABEL[item.kind]} · {fmtDate(item.createdAt)}
                </div>
              </div>
              <div className="flex items-center gap-3">
                <Pill tone={REF_STATUS_TONE[item.status]}>{REF_STATUS_LABEL[item.status]}</Pill>
                <span className="font-semibold tabular-nums">{item.coins}</span>
              </div>
            </div>
          ))
        )}
      </KCard>

      <KCard title="History" bodyClass="px-5 divide-y divide-line">
        {!w.rows.length ? (
          <Empty title="No transactions" />
        ) : (
          w.rows.map((row) => (
            <Row
              key={row.id}
              k={
                <div>
                  <div className="font-medium text-ink">
                    {REASON_LABEL[row.reason] ?? row.reason}
                  </div>
                  <div className="text-[12px] text-mute">
                    {fmtDate(row.createdAt)} · {row.bucket === "pending" ? "Pending" : "Available"}
                  </div>
                </div>
              }
              v={
                <span
                  className={
                    row.delta >= 0
                      ? "font-semibold text-verified tabular-nums"
                      : "font-semibold text-destructive tabular-nums"
                  }
                >
                  {row.delta >= 0 ? `+${row.delta}` : row.delta}
                </span>
              }
            />
          ))
        )}
      </KCard>
    </div>
  );
}
