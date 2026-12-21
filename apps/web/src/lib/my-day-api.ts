import { useQuery } from "@tanstack/react-query";
import type { MyDay } from "@oohrena/shared";
import { api } from "./api";

/** P3B-5, Mandate EMP-001: today's own work (tasks, visits, follow-ups, daily report, tickets). */
export const useMyDay = () =>
  useQuery({
    queryKey: ["tasks", "my-day"],
    queryFn: () => api<MyDay>("/my-day"),
    refetchInterval: 2 * 60_000,
  });
