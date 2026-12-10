import { ChevronLeft, ChevronRight, Search } from 'lucide-react';
import { PAGE_SIZES, type TableFilterControl } from './useTableControls';

export function TableToolbar({
  query,
  onQueryChange,
  filters,
  pageSize,
  onPageSizeChange,
  onPageSizeStep,
  page,
  totalPages,
  onPageChange,
  searchPlaceholder,
}: {
  query: string;
  onQueryChange: (value: string) => void;
  filters: TableFilterControl[];
  pageSize: number;
  onPageSizeChange: (value: number) => void;
  onPageSizeStep: (direction: -1 | 1) => void;
  page: number;
  totalPages: number;
  onPageChange: (page: number) => void;
  searchPlaceholder: string;
}) {
  return (
    <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center sm:justify-end">
      <div className="relative w-full sm:w-56">
        <Search className="absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-zinc-500" />
        <input
          type="search"
          value={query}
          onChange={(event) => onQueryChange(event.target.value)}
          placeholder={searchPlaceholder}
          className="w-full rounded-md border border-zinc-800 bg-[#0B0D11] py-1.5 pl-8 pr-3 text-xs text-zinc-200 placeholder-zinc-500 focus-visible:outline focus-visible:outline-2 focus-visible:outline-sky-400"
        />
      </div>
      {filters.filter((filter) => filter.options.length > 0).map((filter) => (
        <select
          key={filter.key}
          value={filter.value}
          onChange={(event) => filter.onChange(event.target.value)}
          aria-label={`Filter by ${filter.label}`}
          className="min-w-28 text-xs"
        >
          <option value="">All {filter.label}</option>
          {filter.options.map((option) => (
            <option key={option} value={option}>
              {option}
            </option>
          ))}
        </select>
      ))}
      <div className="flex items-center gap-1 self-start sm:self-auto">
        <span className="mr-1 whitespace-nowrap text-[11px] text-zinc-500">Per page</span>
        <button
          type="button"
          onClick={() => onPageSizeStep(-1)}
          disabled={pageSize === PAGE_SIZES[0]}
          aria-label="Show fewer rows per page"
          className="rounded border border-zinc-800 bg-[#0B0D11] px-2 py-1 text-xs hover:border-zinc-600 disabled:opacity-40"
        >
          −
        </button>
        <select
          value={pageSize}
          onChange={(event) => onPageSizeChange(Number(event.target.value))}
          aria-label="Rows per page"
          className="text-xs"
        >
          {PAGE_SIZES.map((size) => (
            <option key={size} value={size}>{size}</option>
          ))}
        </select>
        <button
          type="button"
          onClick={() => onPageSizeStep(1)}
          disabled={pageSize === PAGE_SIZES[PAGE_SIZES.length - 1]}
          aria-label="Show more rows per page"
          className="rounded border border-zinc-800 bg-[#0B0D11] px-2 py-1 text-xs hover:border-zinc-600 disabled:opacity-40"
        >
          +
        </button>
      </div>
      <div className="flex items-center gap-1 self-start sm:self-auto">
        <button
          type="button"
          onClick={() => onPageChange(Math.max(1, page - 1))}
          disabled={page <= 1}
          className="cursor-pointer rounded border border-zinc-800 bg-[#0B0D11] px-2 py-1 text-xs hover:border-zinc-600 disabled:cursor-default disabled:opacity-40"
        >
          &lt; Prev
        </button>
        <span className="whitespace-nowrap px-1 font-mono text-[11px] text-zinc-400">Page {page} of {totalPages}</span>
        <button
          type="button"
          onClick={() => onPageChange(Math.min(totalPages, page + 1))}
          disabled={page >= totalPages}
          className="cursor-pointer rounded border border-zinc-800 bg-[#0B0D11] px-2 py-1 text-xs hover:border-zinc-600 disabled:cursor-default disabled:opacity-40"
        >
          Next &gt;
        </button>
      </div>
    </div>
  );
}

export function TablePagination({
  page,
  totalPages,
  onPageChange,
}: {
  page: number;
  totalPages: number;
  onPageChange: (page: number) => void;
}) {
  return (
    <div className="flex items-center justify-between border-t border-zinc-800/60 pt-2 text-xs text-zinc-400">
      <span className="font-mono text-[11px]">Page {page} / {totalPages}</span>
      <div className="flex items-center gap-1">
        <button
          type="button"
          disabled={page <= 1}
          onClick={() => onPageChange(Math.max(1, page - 1))}
          aria-label="Previous page"
          className="rounded border border-zinc-800 bg-[#0B0D11] p-1 hover:border-zinc-700 disabled:opacity-30"
        >
          <ChevronLeft className="h-4 w-4" />
        </button>
        <button
          type="button"
          disabled={page >= totalPages}
          onClick={() => onPageChange(Math.min(totalPages, page + 1))}
          aria-label="Next page"
          className="rounded border border-zinc-800 bg-[#0B0D11] p-1 hover:border-zinc-700 disabled:opacity-30"
        >
          <ChevronRight className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}
