import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type {
  ChecklistMarkInput,
  RoundDecisionInput,
  VerificationRoundView,
  VerifyCaseView,
  VerifyMethod,
  VerifyQueueItem,
} from "@oohrena/shared";
import { api } from "./api";

/** V1.13 verifier console. */
export const useVerifyQueue = () =>
  useQuery({
    queryKey: ["verify-queue"],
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
