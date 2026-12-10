import { useMemo, useState } from 'react';
import { normalizeSearch } from './text';

export const PAGE_SIZES = [10, 25, 50, 100] as const;

export interface TableFilterField<T> {
  key: string;
  label: string;
  getValue: (item: T) => string | number | boolean | null | undefined;
}

export interface TableFilterControl {
  key: string;
  label: string;
  value: string;
  options: string[];
  onChange: (value: string) => void;
}

export function useTableControls<T>(
  items: T[],
  getSearchValues: (item: T) => Array<string | number | null | undefined>,
  fields: TableFilterField<T>[] = [],
) {
  const [query, setQuery] = useState('');
  const [selectedFilters, setSelectedFilters] = useState<Record<string, string>>({});
  const [pageSize, setPageSize] = useState<number>(25);
  const [page, setPage] = useState(1);

  const filteredItems = useMemo(() => {
    const normalizedQuery = normalizeSearch(query.trim());
    return items.filter((item) => {
      const matchesQuery =
        !normalizedQuery ||
        getSearchValues(item).some((value) =>
          normalizeSearch(value).includes(normalizedQuery),
        );
      if (!matchesQuery) return false;

      return fields.every((field) => {
        const selected = selectedFilters[field.key];
        return !selected || String(field.getValue(item) ?? '') === selected;
      });
    });
  }, [fields, getSearchValues, items, query, selectedFilters]);

  const totalPages = Math.max(1, Math.ceil(filteredItems.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const pageItems = filteredItems.slice((safePage - 1) * pageSize, safePage * pageSize);

  const filterControls: TableFilterControl[] = fields.map((field) => {
    const options = Array.from(
      new Set(
        items
          .map((item) => field.getValue(item))
          .filter((value): value is string | number | boolean => value !== null && value !== undefined && String(value) !== '')
          .map(String),
      ),
    ).sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
    return {
      key: field.key,
      label: field.label,
      value: selectedFilters[field.key] ?? '',
      options,
      onChange: (value) => {
        setSelectedFilters((current) => ({ ...current, [field.key]: value }));
        setPage(1);
      },
    };
  });

  function updateQuery(value: string) {
    setQuery(value);
    setPage(1);
  }

  function updatePageSize(value: number) {
    setPageSize(value);
    setPage(1);
  }

  function stepPageSize(direction: -1 | 1) {
    const index = PAGE_SIZES.indexOf(pageSize as (typeof PAGE_SIZES)[number]);
    const nextIndex = Math.max(0, Math.min(PAGE_SIZES.length - 1, index + direction));
    updatePageSize(PAGE_SIZES[nextIndex]);
  }

  return {
    query,
    setQuery: updateQuery,
    pageSize,
    setPageSize: updatePageSize,
    stepPageSize,
    page: safePage,
    setPage,
    totalPages,
    filteredItems,
    pageItems,
    filterControls,
  };
}
