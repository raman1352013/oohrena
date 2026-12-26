import { useMemo, useState, type ReactNode } from "react";
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  Download,
  Filter,
  Search,
  SlidersHorizontal,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { csvSafe, type TableExportInput } from "@oohrena/shared";
import { api } from "@/lib/api";
import { cn } from "@/lib/utils";
import { Btn, Empty, Skeleton } from "@/components/app/kit";

export type ColumnDef<T> = {
  id: string;
  header: ReactNode | ((props: { sortOrder?: "asc" | "desc" | null }) => ReactNode);
  accessorKey?: keyof T | undefined;
  accessorFn?: ((row: T) => unknown) | undefined;
  /** Optional raw value extractor for accurate numeric/date sorting while keeping formatted text. */
  sortValue?: ((row: T) => string | number | null | undefined) | undefined;
  /** Optional value extractor for exact dropdown/column filter matching. */
  filterAccessor?: ((row: T) => string | number | null | undefined) | undefined;
  /** Optional custom predicate when a column filter is active. */
  filterFn?: ((row: T, filterValue: string) => boolean) | undefined;
  cell?: ((row: T, index: number) => ReactNode) | undefined;
  sortable?: boolean | undefined;
  /** Set `true` to show a toolbar dropdown + column filter; set `false` to opt out of column filter input. */
  filterable?: boolean | undefined;
  filterOptions?: { label: string; value: string }[] | undefined;
  filterPlaceholder?: string | undefined;
  className?: string | undefined;
  headerClassName?: string | undefined;
  /** Minimum width in px, for a column whose main text must not be squeezed (e.g. a listing title). */
  minWidth?: number | undefined;
  /** "right" for amounts and the actions column. A column with id "actions" is right-aligned and never wraps. */
  align?: "left" | "right" | undefined;
};

/**
 * The actions column stays pinned to the right edge while a wide table scrolls sideways, so its
 * buttons (Review & decide, Raise invoice, Verify…) are visible on a laptop without scrolling.
 * A pinned cell needs a solid background: these mix the row's tint into the card colour.
 */
const STICKY_ACTIONS = "sticky right-0 z-[1] shadow-[-6px_0_6px_-6px_rgba(15,23,42,0.18)]";
const STICKY_BG = {
  head: "bg-[color-mix(in_oklab,var(--canvas)_60%,var(--card))]",
  filter: "bg-[color-mix(in_oklab,var(--canvas)_40%,var(--card))]",
  body: "bg-card group-hover:bg-[color-mix(in_oklab,var(--canvas)_50%,var(--card))]",
} as const;

/** Shared column layout: width, alignment and wrapping, so every table in the app looks the same. */
function colLayout<T>(col: ColumnDef<T>) {
  const isActions = col.id === "actions";
  const minWidth = col.minWidth;
  const right = col.align === "right" || isActions;
  return {
    right,
    sticky: isActions,
    style: minWidth ? { minWidth } : undefined,
    cls: cn(right && "text-right", isActions && cn("whitespace-nowrap w-px", STICKY_ACTIONS)),
  };
}

export type DataTableProps<T> = {
  data: T[];
  columns: ColumnDef<T>[];
  keyExtractor: (row: T, index: number) => string;
  loading?: boolean | undefined;
  searchPlaceholder?: string | undefined;
  searchFilterFn?: ((row: T, query: string) => boolean) | undefined;
  /** Also tells the page what was typed, for a server-side search over rows not yet loaded. */
  onSearchChange?: ((query: string) => void) | undefined;
  actions?: ReactNode | undefined;
  emptyTitle?: string | undefined;
  emptyDescription?: string | undefined;
  emptyAction?: ReactNode | undefined;
  defaultPageSize?: number | undefined;
  pageSizeOptions?: number[] | undefined;
  defaultColumnFilters?: boolean | undefined;
  /**
   * Dropdown choices the list opens with, by column: a figure on the Overview opens the records it counted.
   * Several values make one choice ("Confirmed or live").
   */
  startFilters?: Record<string, { label: string; values: readonly string[] }> | undefined;
  exportable?: boolean | undefined;
  exportFilename?: string | undefined;
  /** Optional custom mobile card renderer. If supplied, phone screens display cards instead of wide table. */
  mobileCard?: ((row: T, index: number) => ReactNode) | undefined;
  className?: string | undefined;
  tableClassName?: string | undefined;
  hideToolbar?: boolean | undefined;
  title?: ReactNode | undefined;
};

function readRaw<T>(col: ColumnDef<T>, row: T): unknown {
  if (col.accessorFn) return col.accessorFn(row);
  if (col.accessorKey) return row[col.accessorKey];
  return undefined;
}

/** "under_review" → "Under review": auto-built filter options show status codes like the pills do. */
function optionLabel(v: string): string {
  if (!/^[a-z][a-z0-9_]*$/.test(v)) return v;
  const words = v.replace(/_/g, " ");
  return words.charAt(0).toUpperCase() + words.slice(1);
}

function readFilterRaw<T>(col: ColumnDef<T>, row: T): unknown {
  if (col.filterAccessor) return col.filterAccessor(row);
  return readRaw(col, row);
}

function readSortRaw<T>(col: ColumnDef<T>, row: T): unknown {
  if (col.sortValue) return col.sortValue(row);
  return readRaw(col, row);
}

export function DataTable<T>({
  data,
  columns,
  keyExtractor,
  loading = false,
  searchPlaceholder = "Search...",
  onSearchChange,
  searchFilterFn,
  actions,
  emptyTitle = "No records found",
  emptyDescription,
  emptyAction,
  defaultPageSize = 10,
  pageSizeOptions = [5, 10, 25, 50],
  defaultColumnFilters = true,
  startFilters,
  exportable = false,
  exportFilename = "export.csv",
  mobileCard,
  className,
  tableClassName,
  hideToolbar = false,
  title,
}: DataTableProps<T>) {
  const [search, setSearch] = useState("");
  const [filters, setFilters] = useState<Record<string, string>>(() =>
    Object.fromEntries(
      Object.entries(startFilters ?? {}).map(([id, f]) => [id, f.values.join("|")]),
    ),
  );
  const [colFilters, setColFilters] = useState<Record<string, string>>({});
  const [showColFilters, setShowColFilters] = useState(defaultColumnFilters);
  const [sortKey, setSortKey] = useState<string | null>(null);
  const [sortOrder, setSortOrder] = useState<"asc" | "desc" | null>(null);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(defaultPageSize);

  const normalizedPageSizes = useMemo(() => {
    const merged = new Set([...pageSizeOptions, defaultPageSize]);
    return [...merged].sort((a, b) => a - b);
  }, [pageSizeOptions, defaultPageSize]);

  // Resolve options for every column with `filterable: true` (explicit OR auto-derived from `data`)
  const columnOptionsMap = useMemo(() => {
    const map = new Map<string, { label: string; value: string }[]>();
    for (const col of columns) {
      if (!col.filterable) continue;
      if (col.filterOptions && col.filterOptions.length > 0) {
        map.set(col.id, col.filterOptions);
        continue;
      }
      const unique = new Set<string>();
      for (const row of data) {
        const val = readFilterRaw(col, row);
        if (val != null) {
          const s = String(val).trim();
          if (s && s !== "—") unique.add(s);
        }
      }
      if (unique.size > 0) {
        map.set(
          col.id,
          [...unique]
            .sort((a, b) => a.localeCompare(b))
            .map((v) => ({ label: optionLabel(v), value: v })),
        );
      }
    }
    for (const [id, f] of Object.entries(startFilters ?? {})) {
      const value = f.values.join("|");
      const known = map.get(id) ?? [];
      if (!known.some((o) => o.value === value)) map.set(id, [...known, { label: f.label, value }]);
    }
    return map;
  }, [columns, data, startFilters]);

  const filterableColumns = useMemo(
    () => columns.filter((c) => c.filterable && (columnOptionsMap.get(c.id)?.length ?? 0) > 0),
    [columns, columnOptionsMap],
  );

  const hasAnyColumnFilterTarget = useMemo(
    () =>
      columns.some(
        (c) =>
          c.filterable !== false &&
          Boolean(c.accessorKey || c.accessorFn || c.filterAccessor || c.filterFn),
      ),
    [columns],
  );

  const activeFilterCount = useMemo(
    () =>
      Object.values(filters).filter(Boolean).length +
      Object.values(colFilters).filter((v) => v.trim().length > 0).length +
      (search.trim() ? 1 : 0),
    [filters, colFilters, search],
  );

  const resetFilters = () => {
    setSearch("");
    setFilters({});
    setColFilters({});
    setPage(1);
  };

  const handleFilterChange = (colId: string, val: string) => {
    setFilters((prev) => {
      const next = { ...prev };
      if (!val) delete next[colId];
      else next[colId] = val;
      return next;
    });
    setPage(1);
  };

  const handleColTextFilterChange = (colId: string, val: string) => {
    setColFilters((prev) => {
      const next = { ...prev };
      if (!val) delete next[colId];
      else next[colId] = val;
      return next;
    });
    setPage(1);
  };

  const handleSort = (col: ColumnDef<T>) => {
    if (!col.sortable) return;
    if (sortKey !== col.id) {
      setSortKey(col.id);
      setSortOrder("asc");
    } else if (sortOrder === "asc") {
      setSortOrder("desc");
    } else {
      setSortKey(null);
      setSortOrder(null);
    }
    setPage(1);
  };

  // 1. Filter pipeline (global search + toolbar dropdowns + inline column filters)
  const filteredData = useMemo(() => {
    if (!data || !data.length) return [];
    return data.filter((row) => {
      if (search.trim()) {
        const q = search.trim().toLowerCase();
        if (searchFilterFn) {
          if (!searchFilterFn(row, q)) return false;
        } else {
          const match = columns.some((col) => {
            const val = readRaw(col, row);
            const fVal = col.filterAccessor ? col.filterAccessor(row) : undefined;
            const hay = `${val ?? ""} ${fVal ?? ""}`.toLowerCase();
            return hay.includes(q);
          });
          if (!match) return false;
        }
      }

      for (const [colId, filterVal] of Object.entries(filters)) {
        if (!filterVal) continue;
        const col = columns.find((c) => c.id === colId);
        if (!col) continue;
        if (col.filterFn) {
          if (!col.filterFn(row, filterVal)) return false;
          continue;
        }
        const cellVal = readFilterRaw(col, row);
        if (cellVal == null || !filterVal.split("|").includes(String(cellVal))) return false;
      }

      for (const [colId, rawQuery] of Object.entries(colFilters)) {
        const q = rawQuery.trim().toLowerCase();
        if (!q) continue;
        const col = columns.find((c) => c.id === colId);
        if (!col) continue;
        if (col.filterFn) {
          if (!col.filterFn(row, rawQuery.trim())) return false;
          continue;
        }
        const cellVal = readFilterRaw(col, row) ?? readRaw(col, row);
        if (cellVal == null || !String(cellVal).toLowerCase().includes(q)) return false;
      }

      return true;
    });
  }, [data, search, searchFilterFn, filters, colFilters, columns]);

  // 2. Sort pipeline
  const sortedData = useMemo(() => {
    if (!sortKey || !sortOrder) return filteredData;
    const col = columns.find((c) => c.id === sortKey);
    if (!col) return filteredData;

    return [...filteredData].sort((a, b) => {
      const aVal = readSortRaw(col, a);
      const bVal = readSortRaw(col, b);

      if (aVal == null && bVal == null) return 0;
      if (aVal == null) return 1;
      if (bVal == null) return -1;

      if (typeof aVal === "number" && typeof bVal === "number") {
        return sortOrder === "asc" ? aVal - bVal : bVal - aVal;
      }

      const aStr = String(aVal).toLowerCase();
      const bStr = String(bVal).toLowerCase();
      if (aStr < bStr) return sortOrder === "asc" ? -1 : 1;
      if (aStr > bStr) return sortOrder === "asc" ? 1 : -1;
      return 0;
    });
  }, [filteredData, sortKey, sortOrder, columns]);

  // 3. Pagination calculation
  const totalItems = sortedData.length;
  const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));
  const currentPage = Math.min(page, totalPages);
  const startIndex = (currentPage - 1) * pageSize;
  const paginatedData = useMemo(
    () => sortedData.slice(startIndex, startIndex + pageSize),
    [sortedData, startIndex, pageSize],
  );

  // CSV Export utility
  const handleExportCsv = async () => {
    if (!sortedData.length) return;
    // Every export is in the export log (AGENTS §4.4): no entry, no file.
    const body: TableExportInput = {
      table: exportFilename
        .replace(/\.csv$/, "")
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .slice(0, 80),
      rows: sortedData.length,
      search: search.slice(0, 200),
    };
    try {
      await api("/reports/exports", { method: "POST", body });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Export failed");
      return;
    }
    const exportCols = columns.filter(
      (c) =>
        c.accessorKey ||
        c.accessorFn ||
        c.filterAccessor ||
        (typeof c.header === "string" && c.header !== ""),
    );
    const headers = exportCols.map(
      (c) => `"${(typeof c.header === "string" ? c.header : c.id).replace(/"/g, '""')}"`,
    );
    const csvRows = [headers.join(",")];

    for (const row of sortedData) {
      const values = exportCols.map((col) => {
        const val = readRaw(col, row) ?? readFilterRaw(col, row);
        const text = val == null ? "" : String(val);
        const str = (typeof val === "number" ? text : csvSafe(text)).replace(/"/g, '""');
        return `"${str}"`;
      });
      csvRows.push(values.join(","));
    }

    const blob = new Blob([csvRows.join("\n")], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.setAttribute("href", url);
    link.setAttribute("download", exportFilename);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const inlineColsActive = showColFilters && hasAnyColumnFilterTarget;
  const colFilterCount = Object.values(colFilters).filter((v) => v.trim().length > 0).length;

  return (
    <div className={cn("space-y-3", className)}>
      {/* ── Toolbar: Search, Dropdown Filters, Column Filters Toggle, Export ── */}
      {!hideToolbar && (
        <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-1 flex-wrap items-center gap-2">
            {/* Search Input */}
            <div className="relative min-w-[200px] flex-1 sm:max-w-xs">
              <Search
                size={15}
                className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-mute"
                aria-hidden
              />
              <input
                type="text"
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  onSearchChange?.(e.target.value);
                  setPage(1);
                }}
                placeholder={searchPlaceholder}
                aria-label="Search"
                className="h-9 w-full rounded-lg border border-line bg-card pl-9 pr-8 text-[13px] text-ink transition-colors placeholder:text-mute focus:border-navy focus:outline-none focus:ring-1 focus:ring-navy"
              />
              {search && (
                <button
                  type="button"
                  onClick={() => {
                    setSearch("");
                    onSearchChange?.("");
                    setPage(1);
                  }}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-mute hover:text-ink"
                  aria-label="Clear search"
                >
                  <X size={14} />
                </button>
              )}
            </div>

            {/* Category/Status Toolbar Filter Dropdowns */}
            {filterableColumns.map((col) => {
              const currentVal = filters[col.id] || "";
              const opts = columnOptionsMap.get(col.id) ?? [];
              return (
                <div key={col.id} className="relative max-w-full">
                  <select
                    aria-label={typeof col.header === "string" ? col.header : col.id}
                    value={currentVal}
                    onChange={(e) => handleFilterChange(col.id, e.target.value)}
                    className={cn(
                      "h-9 max-w-full appearance-none truncate rounded-lg border bg-card pl-3 pr-8 text-[12px] font-medium transition-colors focus:border-navy focus:outline-none",
                      currentVal
                        ? "border-navy text-navy font-semibold bg-navy/5"
                        : "border-line text-mute hover:text-ink hover:border-ink/20",
                    )}
                  >
                    <option value="">
                      {col.filterPlaceholder ||
                        `All ${typeof col.header === "string" ? col.header : col.id}`}
                    </option>
                    {opts.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                  <Filter
                    size={12}
                    className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-mute"
                    aria-hidden
                  />
                </div>
              );
            })}

            {/* Inline Per-Column Filter Row Toggle */}
            {hasAnyColumnFilterTarget && (
              <button
                type="button"
                onClick={() => setShowColFilters((v) => !v)}
                aria-pressed={inlineColsActive}
                className={cn(
                  "inline-flex h-9 items-center gap-1.5 rounded-lg border px-2.5 text-[12px] font-medium transition-colors",
                  inlineColsActive || colFilterCount > 0
                    ? "border-navy bg-navy/5 text-navy font-semibold"
                    : "border-line bg-card text-mute hover:text-ink hover:border-ink/20",
                )}
                title="Toggle per-column filters"
              >
                <SlidersHorizontal size={13} />
                <span className="hidden sm:inline">Column filters</span>
                {colFilterCount > 0 && (
                  <span className="rounded bg-navy px-1.5 py-0.5 text-[10px] font-semibold text-white">
                    {colFilterCount}
                  </span>
                )}
              </button>
            )}

            {/* Reset Filters Pill */}
            {activeFilterCount > 0 && (
              <button
                type="button"
                onClick={resetFilters}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg px-2.5 text-[12px] font-medium text-mute hover:bg-canvas hover:text-ink transition-colors"
              >
                <X size={13} />
                Reset filters
                <span className="rounded bg-muted px-1.5 py-0.5 text-[10px] font-semibold">
                  {activeFilterCount}
                </span>
              </button>
            )}

            {/* Total Results Count */}
            {!loading && totalItems > 0 && (
              <span className="text-[12px] text-mute hidden lg:inline-block ml-1 tabular-nums">
                {totalItems} {totalItems === 1 ? "result" : "results"}
              </span>
            )}
          </div>

          {/* Right Actions Slot & Export Button */}
          <div className="flex items-center gap-2 self-end sm:self-auto">
            {exportable && sortedData.length > 0 && (
              <Btn
                variant="secondary"
                size="sm"
                className="h-9 gap-1.5 text-[12px]"
                onClick={() => void handleExportCsv()}
                title="Export filtered records to CSV"
              >
                <Download size={14} />
                Export CSV
              </Btn>
            )}
            {actions}
          </div>
        </div>
      )}

      {/* ── Table Container ── */}
      <div className="overflow-hidden rounded-xl border border-line bg-card shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
        {title && (
          <div className="border-b border-line px-5 py-3">
            <h3 className="font-semibold text-[14px] text-ink">{title}</h3>
          </div>
        )}

        {loading ? (
          <div
            className="divide-y divide-line p-4 space-y-3"
            role="status"
            aria-label="Loading table"
          >
            {Array.from({ length: pageSize > 5 ? 5 : pageSize }, (_, i) => (
              <div key={i} className="flex items-center gap-4 pt-3 first:pt-0">
                <Skeleton className="h-5 w-1/4" />
                <Skeleton className="h-5 flex-1" />
                <Skeleton className="h-5 w-24 shrink-0" />
                <Skeleton className="h-5 w-16 shrink-0" />
              </div>
            ))}
          </div>
        ) : !data.length ? (
          <div className="py-12 px-4 text-center">
            <Empty title={emptyTitle} />
            {emptyDescription && (
              <p className="mt-1 text-[12px] text-mute max-w-sm mx-auto">{emptyDescription}</p>
            )}
            {emptyAction && <div className="mt-4 flex justify-center">{emptyAction}</div>}
          </div>
        ) : !filteredData.length ? (
          <div className="py-12 px-4 text-center">
            <Empty title="No matching results" />
            <p className="mt-1 text-[12px] text-mute">
              Try adjusting your search query or removing active filters.
            </p>
            <div className="mt-4 flex justify-center">
              <Btn variant="secondary" size="sm" onClick={resetFilters}>
                Clear filters
              </Btn>
            </div>
          </div>
        ) : (
          <>
            {/* ── Mobile Card View ── */}
            {mobileCard && (
              <div className="divide-y divide-line sm:hidden">
                {paginatedData.map((row, idx) => (
                  <div
                    key={keyExtractor(row, startIndex + idx)}
                    className="p-4 hover:bg-canvas/40 transition-colors"
                  >
                    {mobileCard(row, startIndex + idx)}
                  </div>
                ))}
              </div>
            )}

            {/* ── Desktop / Tablet Full Table ── */}
            <div className={cn("overflow-x-auto", mobileCard ? "hidden sm:block" : "")}>
              <table className={cn("w-full text-left text-[13px]", tableClassName)}>
                <thead>
                  <tr className="border-b border-line bg-canvas/60 text-[11px] font-semibold uppercase tracking-wide text-mute">
                    {columns.map((col) => {
                      const lay = colLayout(col);
                      const isSorted = sortKey === col.id;
                      const HeaderContent =
                        typeof col.header === "function"
                          ? col.header({ sortOrder: isSorted ? sortOrder : null })
                          : col.header;

                      return (
                        <th
                          key={col.id}
                          style={lay.style}
                          className={cn(
                            "px-4 py-2.5 whitespace-nowrap",
                            lay.cls,
                            lay.sticky && STICKY_BG.head,
                            col.sortable &&
                              "cursor-pointer select-none transition-colors hover:text-ink hover:bg-canvas/80",
                            col.headerClassName,
                          )}
                          onClick={() => handleSort(col)}
                        >
                          <div
                            className={cn(
                              "inline-flex items-center gap-1.5",
                              lay.right && "justify-end",
                            )}
                          >
                            <span>{HeaderContent}</span>
                            {col.sortable && (
                              <span className="text-mute/70">
                                {isSorted && sortOrder === "asc" ? (
                                  <ArrowUp size={13} className="text-navy font-bold" />
                                ) : isSorted && sortOrder === "desc" ? (
                                  <ArrowDown size={13} className="text-navy font-bold" />
                                ) : (
                                  <ArrowUpDown size={12} className="opacity-40 hover:opacity-100" />
                                )}
                              </span>
                            )}
                          </div>
                        </th>
                      );
                    })}
                  </tr>

                  {/* Inline Per-Column Filter Row */}
                  {inlineColsActive && (
                    <tr className="border-b border-line bg-canvas/40">
                      {columns.map((col) => {
                        const canFilter =
                          col.filterable !== false &&
                          Boolean(
                            col.accessorKey || col.accessorFn || col.filterAccessor || col.filterFn,
                          );
                        const opts = columnOptionsMap.get(col.id);
                        const sticky = colLayout(col).sticky;
                        return (
                          <th
                            key={`${col.id}-filter`}
                            className={cn(
                              "px-3 py-2 font-normal",
                              sticky && cn(STICKY_ACTIONS, STICKY_BG.filter),
                            )}
                          >
                            {!canFilter ? null : opts && opts.length > 0 ? (
                              <select
                                aria-label={`Filter ${typeof col.header === "string" ? col.header : col.id}`}
                                value={filters[col.id] || ""}
                                onChange={(e) => handleFilterChange(col.id, e.target.value)}
                                className="h-7 w-full min-w-[72px] rounded border border-line bg-card px-2 text-[11px] font-normal normal-case tracking-normal text-ink focus:border-navy focus:outline-none"
                              >
                                <option value="">All</option>
                                {opts.map((opt) => (
                                  <option key={opt.value} value={opt.value}>
                                    {opt.label}
                                  </option>
                                ))}
                              </select>
                            ) : (
                              <input
                                type="text"
                                aria-label={`Filter ${typeof col.header === "string" ? col.header : col.id}`}
                                value={colFilters[col.id] || ""}
                                onChange={(e) => handleColTextFilterChange(col.id, e.target.value)}
                                placeholder={
                                  col.filterPlaceholder ??
                                  `Filter ${typeof col.header === "string" && col.header ? col.header.toLowerCase() : "column"}...`
                                }
                                className="h-7 w-full min-w-[72px] rounded border border-line bg-card px-2 text-[11px] font-normal normal-case tracking-normal text-ink placeholder:text-mute/70 focus:border-navy focus:outline-none"
                              />
                            )}
                          </th>
                        );
                      })}
                    </tr>
                  )}
                </thead>
                <tbody className="divide-y divide-line">
                  {paginatedData.map((row, idx) => (
                    <tr
                      key={keyExtractor(row, startIndex + idx)}
                      className="group hover:bg-canvas/50 transition-colors"
                    >
                      {columns.map((col) => {
                        const lay = colLayout(col);
                        let cellContent: ReactNode;
                        if (col.cell) {
                          cellContent = col.cell(row, startIndex + idx);
                        } else if (col.accessorFn) {
                          cellContent = col.accessorFn(row) as ReactNode;
                        } else if (col.accessorKey) {
                          cellContent = row[col.accessorKey] as unknown as ReactNode;
                        } else {
                          cellContent = null;
                        }

                        return (
                          <td
                            key={col.id}
                            style={lay.style}
                            className={cn(
                              "px-4 py-3 align-middle",
                              lay.cls,
                              lay.sticky && STICKY_BG.body,
                              col.className,
                            )}
                          >
                            {cellContent}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* ── Pagination Footer (always shown when rows > 0) ── */}
            {totalItems > 0 && (
              <div className="flex flex-col sm:flex-row items-center justify-between gap-3 border-t border-line px-4 py-3 text-[12px] text-mute">
                <div className="flex items-center gap-2">
                  <span>
                    Showing <strong className="font-semibold text-ink">{startIndex + 1}</strong> to{" "}
                    <strong className="font-semibold text-ink">
                      {Math.min(startIndex + pageSize, totalItems)}
                    </strong>{" "}
                    of <strong className="font-semibold text-ink">{totalItems}</strong> entries
                  </span>

                  <div className="flex items-center gap-1.5 ml-3 border-l border-line pl-3">
                    <span>Rows:</span>
                    <select
                      aria-label="Rows per page"
                      value={pageSize}
                      onChange={(e) => {
                        setPageSize(Number(e.target.value));
                        setPage(1);
                      }}
                      className="h-7 rounded border border-line bg-card px-1.5 text-[11px] font-medium text-ink focus:border-navy focus:outline-none"
                    >
                      {normalizedPageSizes.map((opt) => (
                        <option key={opt} value={opt}>
                          {opt}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => setPage(1)}
                    disabled={currentPage <= 1}
                    className="size-8 rounded-md grid place-items-center border border-line bg-card text-mute hover:text-ink hover:bg-canvas disabled:opacity-30 disabled:pointer-events-none transition-colors"
                    aria-label="First page"
                  >
                    <ChevronsLeft size={14} />
                  </button>
                  <button
                    type="button"
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                    disabled={currentPage <= 1}
                    className="size-8 rounded-md grid place-items-center border border-line bg-card text-mute hover:text-ink hover:bg-canvas disabled:opacity-30 disabled:pointer-events-none transition-colors"
                    aria-label="Previous page"
                  >
                    <ChevronLeft size={14} />
                  </button>

                  <div className="flex items-center gap-1 px-1">
                    {Array.from({ length: totalPages }, (_, i) => i + 1)
                      .filter((p) => p === 1 || p === totalPages || Math.abs(p - currentPage) <= 1)
                      .map((p, index, array) => {
                        const showEllipsis = index > 0 && p - array[index - 1]! > 1;
                        return (
                          <div key={p} className="flex items-center">
                            {showEllipsis && <span className="px-1 text-mute">…</span>}
                            <button
                              type="button"
                              onClick={() => setPage(p)}
                              className={cn(
                                "size-8 rounded-md text-[12px] font-medium transition-colors",
                                p === currentPage
                                  ? "bg-navy text-navy-foreground font-semibold shadow-xs"
                                  : "text-mute hover:text-ink hover:bg-canvas border border-transparent",
                              )}
                            >
                              {p}
                            </button>
                          </div>
                        );
                      })}
                  </div>

                  <button
                    type="button"
                    onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                    disabled={currentPage >= totalPages}
                    className="size-8 rounded-md grid place-items-center border border-line bg-card text-mute hover:text-ink hover:bg-canvas disabled:opacity-30 disabled:pointer-events-none transition-colors"
                    aria-label="Next page"
                  >
                    <ChevronRight size={14} />
                  </button>
                  <button
                    type="button"
                    onClick={() => setPage(totalPages)}
                    disabled={currentPage >= totalPages}
                    className="size-8 rounded-md grid place-items-center border border-line bg-card text-mute hover:text-ink hover:bg-canvas disabled:opacity-30 disabled:pointer-events-none transition-colors"
                    aria-label="Last page"
                  >
                    <ChevronsRight size={14} />
                  </button>
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
