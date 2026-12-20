import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type {
  ChecklistMarkInput,
  ReverifyItem,
  ReverifyOverview,
  RoundDecisionInput,
  VerificationRoundView,
  VerifyCaseView,
  VerifyMethod,
  VerifyQueueItem,
} from "@oohrena/shared";
import { api } from "./api";

/** V1.13 verifier console. */
export const useVerifyQueue = (enabled = true) =>
  useQuery({
    queryKey: ["verify-queue"],
    enabled,
    queryFn: () => api<VerifyQueueItem[]>("/admin/verifications/queue"),
  });

export const useVerifyCase = (inventoryId: string | undefined) =>
  useQuery({
    queryKey: ["verify-case", inventoryId ?? ""],
    enabled: !!inventoryId,
    queryFn: () => api<VerifyCaseView>(`/admin/verifications/listings/${inventoryId}`),
  });

function useVerifyMutation<A, R>(fn: (a: A) => Promise<R>) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["verify-queue"] });
      void qc.invalidateQueries({ queryKey: ["verify-case"] });
      void qc.invalidateQueries({ queryKey: ["admin", "inventory"] });
      void qc.invalidateQueries({ queryKey: ["reverify"] });
    },
  });
}

export const useStartRound = () =>
  useVerifyMutation(({ inventoryId, method }: { inventoryId: string; method: VerifyMethod }) =>
    api<VerificationRoundView>(`/admin/verifications/listings/${inventoryId}/rounds`, {
      method: "POST",
      body: { method },
    }),
  );

export const useMarkItem = () =>
  useVerifyMutation(({ roundId, ...body }: ChecklistMarkInput & { roundId: string }) =>
    api<VerificationRoundView>(`/admin/verifications/rounds/${roundId}/checklist`, {
      method: "PATCH",
      body,
    }),
  );

export const useDecideRound = () =>
  useVerifyMutation(({ roundId, ...body }: RoundDecisionInput & { roundId: string }) =>
    api<{ round: VerificationRoundView }>(`/admin/verifications/rounds/${roundId}/decision`, {
      method: "POST",
      body,
    }),
  );

/** V1.17: live listings due for re-verification, asked for, or expired because the date passed. */
export const useReverifyQueue = () =>
  useQuery({
    queryKey: ["reverify", "queue"],
    queryFn: () => api<ReverifyOverview>("/admin/verifications/reverification"),
  });

export const useAdminAskReverify = () =>
  useVerifyMutation(({ inventoryId, reason }: { inventoryId: string; reason: string }) =>
    api<ReverifyItem>(`/admin/verifications/listings/${inventoryId}/reverification-request`, {
      body: { reason },
    }),
  );

export const useStartReverifyCycle = () =>
  useVerifyMutation((reason: string) =>
    api<{ started: number; dueOn: string }>("/admin/verifications/reverification/start-cycle", {
      body: { reason },
    }),
  );
