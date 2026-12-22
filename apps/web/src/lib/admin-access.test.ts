import { describe, expect, it } from "vitest";
import { ADMIN_SIDE_ROLES } from "./auth";
import { ADMIN_TABS, canOpen, firstTab, reportTabsFor } from "./admin-access";

const tabs = (role: (typeof ADMIN_SIDE_ROLES)[number], cityIds: string[] | null = null) =>
  ADMIN_TABS.filter((t) => canOpen({ role, cityIds }, t));

describe("admin menu follows the role", () => {
  it("Admin and Founder see every section the API opens for them", () => {
    // P3B-5: "My day" is for field and operations staff; management keeps the command centre.
    expect(tabs("admin")).toEqual(ADMIN_TABS.filter((t) => t !== "my-day"));
    expect(tabs("founder")).toEqual(ADMIN_TABS.filter((t) => t !== "verify" && t !== "my-day"));
  });

  it("My day is for staff without the command centre", () => {
    for (const role of ["founder", "director", "admin"] as const)
      expect(tabs(role), role).not.toContain("my-day");
    expect(tabs("city_manager", ["CTY-000001"])).not.toContain("my-day");
    for (const role of ["field_executive", "ops", "verifier", "auditor"] as const)
      expect(tabs(role, role === "field_executive" ? ["CTY-000001"] : null), role).toContain(
        "my-day",
      );
  });

  it("a Director gets no system, settings or verification work", () => {
    const t = tabs("director");
    for (const x of ["system", "locations", "verify"]) expect(t).not.toContain(x);
    for (const x of ["overview", "approvals", "users", "campaigns", "vendors"])
      expect(t).toContain(x);
  });

  it("a City Manager gets the city's work, no staff list and no company settings", () => {
    const t = tabs("city_manager", ["CTY-000001"]);
    for (const x of ["overview", "inbox", "campaigns", "listings", "issues", "cities"])
      expect(t).toContain(x);
    for (const x of ["users", "system", "locations", "rates", "media-rates"])
      expect(t).not.toContain(x);
  });

  it("tasks and daily reports are for all staff; sales leads and employees follow the role", () => {
    for (const role of ADMIN_SIDE_ROLES)
      for (const x of ["tasks", "reports-daily"]) expect(tabs(role), role).toContain(x);
    expect(tabs("field_executive", ["CTY-000001"])).toContain("crm");
    expect(tabs("field_executive", ["CTY-000001"])).not.toContain("employees");
    expect(tabs("city_manager", ["CTY-000001"])).toContain("employees");
    for (const x of ["crm", "employees"]) expect(tabs("verifier")).not.toContain(x);
    expect(firstTab({ role: "field_executive", cityIds: ["CTY-000001"] })).toBe("my-day");
  });

  it("company-wide sections close for an auditor limited to a city", () => {
    expect(tabs("auditor")).toContain("system");
    expect(tabs("auditor", ["CTY-000001"])).not.toContain("system");
    expect(reportTabsFor({ role: "auditor" }).map((t) => t.id)).toContain("audit");
    expect(reportTabsFor({ role: "auditor", cityIds: ["CTY-000001"] }).map((t) => t.id)).toEqual([
      "funnel",
      "revenue",
      "exceptions",
      "vendors",
      "proofs",
    ]);
  });

  it("lands each role on a section it may open", () => {
    for (const role of ADMIN_SIDE_ROLES) {
      const t = firstTab({ role, cityIds: null });
      if (t) expect(canOpen({ role, cityIds: null }, t)).toBe(true);
    }
    expect(firstTab({ role: "verifier", cityIds: null })).toBe("my-day");
    for (const role of ["founder", "director", "admin"] as const)
      expect(firstTab({ role, cityIds: null }), role).toBe("overview");
    expect(canOpen({ role: "admin", cityIds: null }, "nonsense")).toBe(false);
  });
});
