import { useEffect, useState } from "react";
import { Gift } from "lucide-react";
import type { OnboardingReward } from "@oohrena/shared";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { Btn, Pill } from "@/components/app/kit";
import { cn } from "@/lib/utils";

export function GiftBox({
  reward,
  onShare,
  onClose,
}: {
  reward: OnboardingReward;
  onShare: () => void;
  onClose: () => void;
}) {
  const total = reward ? reward.welcomeBonus + reward.pendingReferralCoins : 0;
  const [opened, setOpened] = useState(false);
  const [count, setCount] = useState(0);

  useEffect(() => {
    if (!reward) return;
    const reduced =
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    if (reduced) {
      setOpened(true);
      setCount(total);
      return;
    }
    const openTimer = window.setTimeout(() => setOpened(true), 600);
    return () => window.clearTimeout(openTimer);
  }, [reward, total]);

  useEffect(() => {
    if (!opened || !reward) return;
    const reduced =
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    if (reduced || total <= 0) {
      setCount(total);
      return;
    }
    const start = performance.now();
    const duration = 800;
    let raf = 0;
    const tick = (now: number) => {
      const p = Math.min(1, (now - start) / duration);
      setCount(Math.round(total * p));
      if (p < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [opened, reward, total]);

  if (!reward) return null;

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-sm text-center bg-navy text-navy-foreground border-navy-foreground/15 p-8">
        <DialogTitle className="sr-only">Welcome reward</DialogTitle>
        <div className="flex flex-col items-center gap-5">
          <button
            type="button"
            onClick={() => setOpened(true)}
            aria-label="Open reward box"
            className={cn(
              "size-24 rounded-2xl grid place-items-center border-2 transition-transform duration-500",
              opened
                ? "scale-110 bg-verified/20 border-verified text-verified"
                : "bg-saffron/20 border-saffron text-saffron animate-bounce",
            )}
          >
            <Gift size={44} strokeWidth={1.6} />
          </button>

          <div aria-live="polite" className="space-y-2">
            {opened ? (
              <>
                <div className="text-4xl font-bold tabular-nums tracking-tight">
                  {count} coins
                </div>
                <Pill tone="hold">Pending — unlocks after KYC approval</Pill>
                <div className="text-[13px] text-navy-foreground/75 pt-1">
                  Saved to your wallet
                </div>
              </>
            ) : (
              <div className="text-[14px] text-navy-foreground/80">Opening your reward…</div>
            )}
          </div>

          {opened && (
            <div className="flex flex-col w-full gap-2 pt-2">
              <Btn onClick={onShare}>Share & earn more</Btn>
              <Btn
                variant="ghost"
                className="text-navy-foreground/75 hover:text-navy-foreground"
                onClick={onClose}
              >
                Go to dashboard
              </Btn>
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
