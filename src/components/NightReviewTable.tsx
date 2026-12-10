import { useEffect, useState } from 'react';
import { Moon, Sun } from 'lucide-react';
import { TablePagination, TableToolbar } from './TableControls';
import { useTableControls } from './useTableControls';

interface HypothesisReview {
  statement: string;
  examinations: number;
  examined_at: number;
  questions: string[];
  contradictions: string[];
  wikipedia?: { source: string; excerpt: string } | null;
  brain?: number;
  stage?: string;
}

interface ConceptReview {
  label: string;
  question: string;
  contradictions: string[];
  brain?: number;
  stage?: string;
}

type NightItem =
  | { kind: 'Hypothesis'; value: HypothesisReview }
  | { kind: 'Concept'; value: ConceptReview };

interface NightReviewTableProps {
  apiBaseUrl?: string;
  onOpenMorningReport: () => void;
}

export function NightReviewTable({
  apiBaseUrl = 'http://127.0.0.1:7789',
  onOpenMorningReport,
}: NightReviewTableProps) {
  const [items, setItems] = useState<NightItem[]>(() => {
    const cached = localStorage.getItem('kog_last_night_v2');
    return cached ? JSON.parse(cached) : [];
  });

  useEffect(() => {
    let active = true;
    async function fetchNight() {
      try {
        const res = await fetch(`${apiBaseUrl}/night`);
        if (!res.ok) return;
        const data = await res.json();
        const list: NightItem[] = data.items ?? [];
        if (active) {
          setItems(list);
          localStorage.setItem('kog_last_night_v2', JSON.stringify(list));
        }
      } catch {
        // Offline: keep cached data
      }
    }
    fetchNight();
    const timer = setInterval(fetchNight, 15000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [apiBaseUrl]);

  const controls = useTableControls(
    items,
    (item) => item.kind === 'Hypothesis'
      ? [item.value.statement, ...item.value.questions, ...item.value.contradictions, item.value.wikipedia?.excerpt]
      : [item.value.label, item.value.question, ...item.value.contradictions],
    [
      { key: 'status', label: 'Status', getValue: (item) => item.value.contradictions.length > 0 ? 'Flagged' : 'Clear' },
      { key: 'brain', label: 'Brain', getValue: (item) => item.value.brain === undefined ? undefined : `Brain ${item.value.brain + 1}` },
      { key: 'stage', label: 'Stage', getValue: (item) => item.value.stage },
      { key: 'category', label: 'Category', getValue: (item) => item.kind },
    ],
  );

  return (
    <section className="bg-[#12151C] border border-zinc-800/80 rounded-lg p-4 space-y-3">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Moon className="w-4 h-4 text-indigo-400" />
          <h2 className="font-serif text-base font-semibold text-zinc-100">Night Review</h2>
          <span className="text-xs font-mono px-2 py-0.5 rounded bg-zinc-900 border border-zinc-800 text-zinc-400">
            {controls.filteredItems.length}
          </span>
        </div>

        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
          <TableToolbar
            query={controls.query}
            onQueryChange={controls.setQuery}
            filters={controls.filterControls}
            pageSize={controls.pageSize}
            onPageSizeChange={controls.setPageSize}
            onPageSizeStep={controls.stepPageSize}
            page={controls.page}
            totalPages={controls.totalPages}
            onPageChange={controls.setPage}
            searchPlaceholder="Search night review..."
          />
          <button
            type="button"
            onClick={onOpenMorningReport}
            className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium bg-amber-950/50 text-amber-300 border border-amber-800/60 hover:bg-amber-900/50 transition-colors cursor-pointer"
          >
            <Sun className="w-3.5 h-3.5" />
            Morning Report
          </button>
        </div>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-left border-collapse text-xs">
          <thead>
            <tr className="border-b border-zinc-800 text-zinc-400 font-mono text-[11px]">
              <th className="py-2 px-2 w-28">Kind</th>
              <th className="py-2 px-2">Subject</th>
              <th className="py-2 px-2 hidden md:table-cell">Question / Wikipedia</th>
              <th className="py-2 px-2 w-32 text-right">Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-zinc-800/50">
            {controls.pageItems.length === 0 ? (
              <tr>
                <td colSpan={4} className="py-6 text-center text-zinc-500">
                  No night review entries found.
                </td>
              </tr>
            ) : (
              controls.pageItems.map((item, idx) => {
                if (!item?.value) return null;
                const isHyp = item.kind === 'Hypothesis';
                const title = isHyp ? item.value.statement : item.value.label;
                const detail = isHyp
                  ? (item.value.wikipedia?.excerpt ?? item.value.questions?.[0] ?? '—')
                  : item.value.question;
                const contradictions = item.value.contradictions?.length ?? 0;

                return (
                  <tr key={idx} className="hover:bg-zinc-900/50 transition-colors">
                    <td className="py-2 px-2 font-mono text-zinc-400">{item.kind}</td>
                    <td className="py-2 px-2 text-zinc-200 max-w-md truncate" title={title}>
                      {title}
                    </td>
                    <td className="py-2 px-2 text-zinc-400 max-w-sm truncate hidden md:table-cell" title={detail}>
                      {detail}
                    </td>
                    <td className="py-2 px-2 text-right">
                      {contradictions > 0 ? (
                        <span className="inline-block px-2 py-0.5 rounded text-[11px] bg-red-950/60 text-red-300 border border-red-800/60">
                          {contradictions} Flagged
                        </span>
                      ) : (
                        <span className="inline-block px-2 py-0.5 rounded text-[11px] bg-emerald-950/60 text-emerald-300 border border-emerald-800/60">
                          {isHyp ? `Examined ×${item.value.examinations}` : 'Clear'}
                        </span>
                      )}
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      <TablePagination page={controls.page} totalPages={controls.totalPages} onPageChange={controls.setPage} />
    </section>
  );
}
