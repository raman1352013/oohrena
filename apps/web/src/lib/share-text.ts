export const SHARE_COPY = {
  title: "Join OOHRENA — Global Media Kalpavriksha",
  vendorText:
    "List your outdoor media sites on OOHRENA and get verified inquiries from brands. Sign up with my referral link:",
  clientText:
    "Discover and book verified outdoor advertising sites across India on OOHRENA. Sign up with my referral link:",
  profileText: (name: string) =>
    `View ${name}'s verified outdoor media inventory on OOHRENA:`,
} as const;

export function buildReferralLink(baseUrl: string, code: string, target?: "vendor" | "client") {
  const u = new URL("/register", baseUrl);
  u.searchParams.set("ref", code);
  if (target === "vendor") u.searchParams.set("as", "vendor");
  return u.toString();
}

export function whatsappShareUrl(text: string, url: string) {
  return `https://wa.me/?text=${encodeURIComponent(`${text} ${url}`)}`;
}
