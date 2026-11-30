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
  X,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { Btn, Empty, Pill, Skeleton } from "@/components/app/kit";

export type ColumnDef<T> = {
  id: string;
  header: ReactNode | ((props: { sortOrder?: "asc" | "desc" | null }) => ReactNode);
  accessorKey?: keyof T;
  accessorFn?: (row: T) => any;
  cell?: (row: T, index: number) => ReactNode;
  sortable?: boolean;
  filterable?: boolean;
  filterOptions?: { label: string; value: string }[];
  filterPlaceholder?: string;
  className?: string;
  headerClassName?: string;
};

export type DataTableProps<T> = {
  data: T[];
  columns: ColumnDef<T>[];
  keyExtractor: (row: T, index: number) => string;
  loading?: boolean;
  searchPlaceholder?: string;
  searchFilterFn?: (row: T, query: string) => boolean;
  actions?: ReactNode;
  emptyTitle?: string;
  emptyDescription?: string;
  emptyAction?: ReactNode;
  defaultPageSize?: number;
  pageSizeOptions?: number[];
  exportable?: boolean;
  exportFilename?: string;
  /** Optional custom mobile card renderer. If supplied, phone screens display cards instead of wide table. */
  mobileCard?: (row: T, index: number) => ReactNode;
  className?: string;
  tableClassName?: string;
  hideToolbar?: boolean;
  title?: ReactNode;
};

export function DataTable<T>({
  data,
  columns,
  keyExtractor,
  loading = false,
  searchPlaceholder = "Search...",
  searchFilterFn,
  actions,
  emptyTitle = "No records found",
  emptyDescription,
  emptyAction,
  defaultPageSize = 10,
  pageSizeOptions = [10, 25, 50],
  exportable = false,
  exportFilename = "export.csv",
  mobileCard,
  className,
  tableClassName,
  hideToolbar = false,
  title,
}: DataTableProps<T>) {
  const [search, setSearch] = useState("");
  const [filters, setFilters] = useState<Record<string, string>>({});
  const [sortKey, setSortKey] = useState<string | null>(null);
  const [sortOrder, setSortOrder] = useState<"asc" | "desc" | null>(null);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(defaultPageSize);

  // Extract filterable columns
  const filterableColumns = useMemo(
    () => columns.filter((c) => c.filterable && c.filterOptions && c.filterOptions.length > 0),
    [columns],
  );

  const activeFilterCount = useMemo(
    () => Object.values(filters).filter(Boolean).length + (search ? 1 : 0),
    [filters, search],
  );

  const resetFilters = () => {
    setSearch("");
    setFilters({});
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

  // 1. Filter pipeline
  const filteredData = useMemo(() => {
    if (!data || !data.length) return [];
    return data.filter((row) => {
      // Global search
      if (search.trim()) {
        const q = search.trim().toLowerCase();
        if (searchFilterFn) {
          if (!searchFilterFn(row, q)) return false;
        } else {
          // Default: check all string/number columns
          const match = columns.some((col) => {
            let val: any;
            if (col.accessorFn) val = col.accessorFn(row);
            else if (col.accessorKey) val = row[col.accessorKey];
            if (val == null) return false;
            return String(val).toLowerCase().includes(q);
          });
          if (!match) return false;
        }
      }

      // Column filters
      for (const [colId, filterVal] of Object.entries(filters)) {
        if (!filterVal) continue;
        const col = columns.find((c) => c.id === colId);
        if (!col) continue;
        let cellVal: any;
        if (col.accessorFn) cellVal = col.accessorFn(row);
        else if (col.accessorKey) cellVal = row[col.accessorKey];
        if (cellVal == null || String(cellVal) !== filterVal) {
          return false;
        }
      }

      return true;
    });
  }, [data, search, searchFilterFn, filters, columns]);

  // 2. Sort pipeline
  const sortedData = useMemo(() => {
    if (!sortKey || !sortOrder) return filteredData;
    const col = columns.find((c) => c.id === sortKey);
    if (!col) return filteredData;

    return [...filteredData].sort((a, b) => {
      let aVal: any = col.accessorFn ? col.accessorFn(a) : col.accessorKey ? a[col.accessorKey] : undefined;
      let bVal: any = col.accessorFn ? col.accessorFn(b) : col.accessorKey ? b[col.accessorKey] : undefined;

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
  const handleExportCsv = () => {
    if (!sortedData.length) return;
    const headers = columns.map((c) => (typeof c.header === "string" ? c.header : c.id));
    const csvRows = [headers.join(",")];

    for (const row of sortedData) {
      const values = columns.map((col) => {
        let val: any;
        if (col.accessorFn) val = col.accessorFn(row);
        else if (col.accessorKey) val = row[col.accessorKey];
        const str = val == null ? "" : String(val).replace(/"/g, '""');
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

  return (
    <div className={cn("space-y-3", className)}>
      {/* ── Toolbar: Search, Filters, Actions ── */}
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
                  setPage(1);
                }}
                placeholder={searchPlaceholder}
                className="h-9 w-full rounded-lg border border-line bg-card pl-9 pr-8 text-[13px] text-ink transition-colors placeholder:text-mute focus:border-navy focus:outline-none focus:ring-1 focus:ring-navy"
              />
              {search && (
                <button
                  type="button"
                  onClick={() => setSearch("")}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-mute hover:text-ink"
                  aria-label="Clear search"
                >
                  <X size={14} />
                </button>
              )}
            </div>

            {/* Filter Dropdowns */}
            {filterableColumns.map((col) => {
              const currentVal = filters[col.id] || "";
              return (
                <div key={col.id} className="relative">
                  <select
                    value={currentVal}
                    onChange={(e) => handleFilterChange(col.id, e.target.value)}
                    className={cn(
                      "h-9 appearance-none rounded-lg border bg-card pl-3 pr-8 text-[12px] font-medium transition-colors focus:border-navy focus:outline-none",
                      currentVal
                        ? "border-navy text-navy font-semibold bg-navy/5"
                        : "border-line text-mute hover:text-ink hover:border-ink/20",
                    )}
                  >
                    <option value="">
                      {col.filterPlaceholder || `All ${typeof col.header === "string" ? col.header : col.id}`}
                    </option>
                    {col.filterOptions?.map((opt) => (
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

            {/* Clear All Pill Button */}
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
              <span className="text-[12px] text-mute hidden lg:inline-block ml-1">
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
                onClick={handleExportCsv}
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
        {/* Optional Title Bar */}
        {title && (
          <div className="border-b border-line px-5 py-3">
            <h3 className="font-semibold text-[14px] text-ink">{title}</h3>
          </div>
        )}

        {/* Loading State */}
        {loading ? (
          <div className="divide-y divide-line p-4 space-y-3" role="status" aria-label="Loading table">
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
          /* Empty Initial State */
          <div className="py-12 px-4 text-center">
            <Empty title={emptyTitle} />
            {emptyDescription && (
              <p className="mt-1 text-[12px] text-mute max-w-sm mx-auto">{emptyDescription}</p>
            )}
            {emptyAction && <div className="mt-4 flex justify-center">{emptyAction}</div>}
          </div>
        ) : !filteredData.length ? (
          /* Filtered to Zero State */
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
            {/* ── Mobile Card View (if mobileCard prop provided) ── */}
            {mobileCard && (
              <div className="divide-y divide-line sm:hidden">
                {paginatedData.map((row, idx) => (
                  <div key={keyExtractor(row, startIndex + idx)} className="p-4 hover:bg-canvas/40 transition-colors">
                    {mobileCard(row, startIndex + idx)}
                  </div>
                ))}
              </div>
            )}

            {/* ── Desktop / Tablet Full Table ── */}
            <div className={cn("overflow-x-auto", mobileCard ? "hidden sm:block" : "")}>
              <table className={cn("w-full text-left text-[13px]", tableClassName)}>
                <thead>
                  <tr className="border-b border-line bg-canvas/40 text-[12px] font-medium text-mute">
                    {columns.map((col) => {
                      const isSorted = sortKey === col.id;
                      const HeaderContent =
                        typeof col.header === "function"
                          ? col.header({ sortOrder: isSorted ? sortOrder : null })
                          : col.header;

                      return (
                        <th
                          key={col.id}
                          className={cn(
                            "px-4 py-3 font-normal whitespace-nowrap",
                            col.sortable &&
                              "cursor-pointer select-none transition-colors hover:text-ink hover:bg-canvas/80",
                            col.headerClassName,
                          )}
                          onClick={() => handleSort(col)}
                        >
                          <div className="inline-flex items-center gap-1.5">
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
                </thead>
                <tbody className="divide-y divide-line">
                  {paginatedData.map((row, idx) => (
                    <tr
                      key={keyExtractor(row, startIndex + idx)}
                      className="align-middle hover:bg-canvas/50 transition-colors"
                    >
                      {columns.map((col) => {
                        let cellContent: ReactNode;
                        if (col.cell) {
                          cellContent = col.cell(row, startIndex + idx);
                        } else if (col.accessorFn) {
                          cellContent = col.accessorFn(row);
                        } else if (col.accessorKey) {
                          cellContent = row[col.accessorKey] as unknown as ReactNode;
                        } else {
                          cellContent = null;
                        }

                        return (
                          <td key={col.id} className={cn("px-4 py-3 align-top", col.className)}>
                            {cellContent}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* ── Pagination Footer ── */}
            {totalPages > 1 || totalItems > pageSizeOptions[0]! ? (
              <div className="flex flex-col sm:flex-row items-center justify-between gap-3 border-t border-line px-4 py-3 text-[12px] text-mute">
                <div className="flex items-center gap-2">
                  <span>
                    Showing{" "}
                    <strong className="font-semibold text-ink">{startIndex + 1}</strong> to{" "}
                    <strong className="font-semibold text-ink">
                      {Math.min(startIndex + pageSize, totalItems)}
                    </strong>{" "}
                    of <strong className="font-semibold text-ink">{totalItems}</strong> entries
                  </span>

                  {/* Rows per page selector */}
                  <div className="hidden sm:flex items-center gap-1.5 ml-3 border-l border-line pl-3">
                    <span>Rows:</span>
                    <select
                      value={pageSize}
                      onChange={(e) => {
                        setPageSize(Number(e.target.value));
                        setPage(1);
                      }}
                      className="h-7 rounded border border-line bg-card px-1.5 text-[11px] font-medium text-ink focus:border-navy focus:outline-none"
                    >
                      {pageSizeOptions.map((opt) => (
                        <option key={opt} value={opt}>
                          {opt}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                {/* Page Navigation Buttons */}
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

                  {/* Page Indicator Number */}
                  <div className="flex items-center gap-1 px-1">
                    {Array.from({ length: totalPages }, (_, i) => i + 1)
                      .filter((p) => {
                        // Show current, first, last, and immediate siblings
                        return (
                          p === 1 ||
                          p === totalPages ||
                          Math.abs(p - currentPage) <= 1
                        );
                      })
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
            ) : null}
          </>
        )}
      </div>
    </div>
  );
}
