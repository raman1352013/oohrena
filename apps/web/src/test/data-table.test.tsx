// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DataTable, type ColumnDef } from "@/components/app/DataTable";

type Row = { id: string; name: string; city: string; rate: number };

const ROWS: Row[] = [
  { id: "1", name: "Central Hoarding", city: "Gwalior", rate: 40000 },
  { id: "2", name: "Station Unipole", city: "Jhansi", rate: 25000 },
  { id: "3", name: "Airport LED", city: "Gwalior", rate: 65000 },
  { id: "4", name: "Bus Shelter A", city: "Orai", rate: 12000 },
  { id: "5", name: "Mall Hoarding", city: "Guna", rate: 30000 },
  { id: "6", name: "Market Kiosk", city: "Shivpuri", rate: 15000 },
];

const COLUMNS: ColumnDef<Row>[] = [
  { id: "name", header: "Name", accessorKey: "name", sortable: true },
  { id: "city", header: "City", accessorKey: "city", sortable: true, filterable: true },
  { id: "rate", header: "Rate", accessorKey: "rate", sortable: true },
];

function setNativeValue(el: HTMLInputElement | HTMLSelectElement, value: string) {
  const proto =
    el instanceof HTMLSelectElement ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
  const setter = Object.getOwnPropertyDescriptor(proto, "value")?.set;
  setter?.call(el, value);
  el.dispatchEvent(
    new Event(el instanceof HTMLSelectElement ? "change" : "input", { bubbles: true }),
  );
}

describe("DataTable", () => {
  let host: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    host = document.createElement("div");
    document.body.appendChild(host);
    root = createRoot(host);
  });

  afterEach(() => {
    act(() => root.unmount());
    host.remove();
  });

  it("Export CSV: reports the export first, writes formula-like names as text, and saves nothing when refused", async () => {
    const files: string[] = [];
    // jsdom's Blob can't be read back.
    vi.stubGlobal(
      "Blob",
      class {
        constructor(parts: string[]) {
          files.push(parts.join(""));
        }
      },
    );
    const calls: { url: string; body: unknown }[] = [];
    let status = 201;
    vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
      calls.push({ url, body: JSON.parse(String(init.body)) });
      return new Response(JSON.stringify({ data: { exportId: "EXP-2026-000001" } }), { status });
    });
    URL.createObjectURL = () => "blob:x";
    URL.revokeObjectURL = () => {};
    HTMLAnchorElement.prototype.click = () => {};
    act(() => {
      root.render(
        <DataTable
          data={[{ id: "1", name: '=HYPERLINK("http://x")', city: "Orai", rate: -5 }]}
          columns={COLUMNS}
          keyExtractor={(r) => r.id}
          exportable
          exportFilename="vendors-directory.csv"
        />,
      );
    });
    const button = [...host.querySelectorAll("button")].find((b) =>
      b.textContent?.includes("Export CSV"),
    )!;
    await act(async () => button.click());
    await vi.waitFor(() => expect(files).toHaveLength(1));
    expect(calls[0]).toMatchObject({
      url: "/api/v1/reports/exports",
      body: { table: "vendors-directory", rows: 1 },
    });
    expect(files[0]!.split("\n")[1]).toBe(`"'=HYPERLINK(""http://x"")","Orai","-5"`);
    status = 403;
    await act(async () => button.click());
    await vi.waitFor(() => expect(calls).toHaveLength(2));
    expect(files).toHaveLength(1);
    vi.unstubAllGlobals();
  });

  it("opens with the choice a figure asked for, several states as one, and can be reset", () => {
    act(() => {
      root.render(
        <DataTable
          data={ROWS}
          columns={COLUMNS}
          keyExtractor={(r) => r.id}
          startFilters={{ city: { label: "Bundelkhand", values: ["Jhansi", "Orai"] } }}
        />,
      );
    });
    expect(host.textContent).toContain("Showing 1 to 2 of 2");
    expect(host.textContent).toContain("Station Unipole");
    expect(host.textContent).not.toContain("Airport LED");
    const choice = host.querySelector<HTMLSelectElement>('select[aria-label="City"]')!;
    expect(choice.selectedOptions[0]!.textContent).toBe("Bundelkhand");
    act(() => setNativeValue(choice, ""));
    expect(host.textContent).toContain("of 6");
  });

  it("paginates rows, changes page size, sorts and filters columns", () => {
    act(() => {
      root.render(
        <DataTable
          data={ROWS}
          columns={COLUMNS}
          keyExtractor={(r) => r.id}
          defaultPageSize={2}
          pageSizeOptions={[2, 5, 10]}
        />,
      );
    });

    // Page 1 shows first 2 entries
    expect(host.textContent).toContain("Central Hoarding");
    expect(host.textContent).not.toContain("Airport LED");
    expect(host.querySelector('select[aria-label="Rows per page"]')).toBeTruthy();

    // Navigate to page 2
    const page2Btn = Array.from(host.querySelectorAll("button")).find(
      (b) => b.textContent === "2",
    )!;
    act(() => page2Btn.click());
    expect(host.textContent).toContain("Airport LED");
    expect(host.textContent).not.toContain("Central Hoarding");

    // Change page size to 5 (resets to page 1 and shows 5 rows)
    const rowsSelect = host.querySelector(
      'select[aria-label="Rows per page"]',
    ) as HTMLSelectElement;
    act(() => setNativeValue(rowsSelect, "5"));
    expect(host.textContent).toContain("Mall Hoarding");
    expect(host.textContent).not.toContain("Market Kiosk");

    // Sort by Rate ascending -> lowest rate row (Bus Shelter A) becomes first tbody row
    const rateHeader = Array.from(host.querySelectorAll("th")).find((h) =>
      h.textContent?.includes("Rate"),
    )!;
    act(() => rateHeader.click());
    const firstRow = host.querySelector("tbody tr");
    expect(firstRow?.textContent).toContain("Bus Shelter A");

    // Auto-derived toolbar City dropdown filter -> only Gwalior rows
    const citySelect = host.querySelector('select[aria-label="City"]') as HTMLSelectElement;
    act(() => setNativeValue(citySelect, "Gwalior"));
    expect(host.textContent).toContain("Central Hoarding");
    expect(host.textContent).toContain("Airport LED");
    expect(host.textContent).not.toContain("Bus Shelter A");

    // Reset filters restores rows; inline per-column filter row is visible by default
    const resetBtn = Array.from(host.querySelectorAll("button")).find((b) =>
      b.textContent?.includes("Reset filters"),
    )!;
    act(() => resetBtn.click());
    const nameInput = host.querySelector('input[aria-label="Filter Name"]') as HTMLInputElement;
    expect(nameInput).toBeTruthy();
    act(() => setNativeValue(nameInput, "hoard"));
    expect(host.textContent).toContain("Central Hoarding");
    expect(host.textContent).toContain("Mall Hoarding");
    expect(host.textContent).not.toContain("Station Unipole");

    // Column filters toggle collapses and restores inline header filter row
    const colToggle = Array.from(host.querySelectorAll("button")).find((b) =>
      b.textContent?.includes("Column filters"),
    )!;
    act(() => colToggle.click());
    expect(host.querySelector('input[aria-label="Filter Name"]')).toBeNull();
    act(() => colToggle.click());
    expect(host.querySelector('input[aria-label="Filter Name"]')).toBeTruthy();
  });

  it("keeps pagination footer visible even when rows fit on one page", () => {
    act(() => {
      root.render(
        <DataTable
          data={ROWS.slice(0, 2)}
          columns={COLUMNS}
          keyExtractor={(r) => r.id}
          defaultPageSize={10}
        />,
      );
    });

    expect(host.querySelector('select[aria-label="Rows per page"]')).toBeTruthy();
    const nextBtn = host.querySelector('button[aria-label="Next page"]') as HTMLButtonElement;
    expect(nextBtn.disabled).toBe(true);
  });

  it("applies a column's minimum width, labels status codes and right-aligns amounts and actions", () => {
    const cols: ColumnDef<Row>[] = [
      { ...COLUMNS[0]!, minWidth: 260 },
      COLUMNS[1]!,
      { ...COLUMNS[2]!, align: "right" },
      { id: "actions", header: "", cell: () => <button>Edit</button> },
    ];
    act(() => {
      root.render(<DataTable data={ROWS} columns={cols} keyExtractor={(r) => r.id} />);
    });
    const headers = Array.from(host.querySelectorAll("thead tr:first-child th"));
    expect((headers[0] as HTMLElement).style.minWidth).toBe("260px");
    expect((headers[1] as HTMLElement).style.minWidth).toBe("");
    expect(headers[1]!.className).not.toContain("text-right");
    expect(headers[2]!.className).toContain("text-right");
    expect(headers[3]!.className).toContain("text-right");
    expect(headers[3]!.className).toContain("whitespace-nowrap");
    const firstRow = host.querySelectorAll("tbody tr")[0]!.querySelectorAll("td");
    expect((firstRow[1] as HTMLElement).style.minWidth).toBe("");
    expect(firstRow[2]!.className).toContain("text-right");
    expect((firstRow[0] as HTMLElement).style.minWidth).toBe("260px");
    // The actions column stays pinned to the right edge (with a solid background) when the table scrolls sideways.
    expect(headers[3]!.className).toContain("sticky");
    expect(headers[3]!.className).toContain("right-0");
    expect(firstRow[3]!.className).toContain("sticky");
    expect(firstRow[3]!.className).toContain("bg-card");
    expect(headers[2]!.className).not.toContain("sticky");
    expect(firstRow[2]!.className).not.toContain("sticky");
  });

  it("shows auto-built filter options for status codes as words", () => {
    type S = { id: string; status: string };
    act(() => {
      root.render(
        <DataTable<S>
          data={[
            { id: "a", status: "under_review" },
            { id: "b", status: "live" },
          ]}
          columns={[{ id: "status", header: "Status", accessorKey: "status", filterable: true }]}
          keyExtractor={(r) => r.id}
        />,
      );
    });
    const opts = Array.from(host.querySelectorAll("option")).map((o) => [o.value, o.textContent]);
    expect(opts).toContainEqual(["under_review", "Under review"]);
    expect(opts).toContainEqual(["live", "Live"]);
  });
});
