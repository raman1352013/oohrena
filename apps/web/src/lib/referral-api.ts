import { useQuery } from "@tanstack/react-query";
import type { CoinLedgerItem, ReferralListItem } from "@oohrena/shared";
import { api } from "./api";

export type MyReferralsResponse = {
  code: string | null;
  shareLink: string | null;
  rates: {
    b2b: number;
    b2c: number;
    c2c: number;
    c2v: number;
    welcomeBonus: number;
  };
  referrals: ReferralListItem[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    pages: number;
  };
};

export type MyWalletResponse = {
  available: number;
  pending: number;
  rows: CoinLedgerItem[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    pages: number;
  };
};

export const useMyReferrals = (page = 1) =>
  useQuery({
    queryKey: ["referrals", "me", page],
    queryFn: () => api<MyReferralsResponse>(`/referrals/me?page=${page}&limit=20`),
  });

export const useMyWallet = (page = 1) =>
  useQuery({
    queryKey: ["wallet", "me", page],
    queryFn: () => api<MyWalletResponse>(`/wallet/me?page=${page}&limit=20`),
  });
