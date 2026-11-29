import { useEffect, useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, Moon, Search, Sun } from 'lucide-react';

interface HypothesisReview {
  statement: string;
  examinations: number;
  examined_at: number;
  questions: string[];
  contradictions: string[];
  wikipedia?: { source: string; excerpt: string } | null;
}

interface ConceptReview {
  label: string;
  question: string;
  contradictions: string[];
}

type NightItem =
  | { kind: 'Hypothesis'; value: HypothesisReview }
  | { kind: 'Concept'; value: ConceptReview };

interface NightReviewTableProps {
  apiBaseUrl?: string;
  onOpenMorningReport: () => void;
}

const PAGE_SIZE = 25;

export function NightReviewTable({
  apiBaseUrl = 'http://127.0.0.1:7789',
  onOpenMorningReport,
}: NightReviewTableProps) {
  const [items, setItems] = useState<NightItem[]>(() => {
    const cached = localStorage.getItem('kog_last_night_v2');
    return cached ? JSON.parse(cached) : [];
  });
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(1);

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

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return items;
    return items.filter((item) => {
      if (!item?.value) return false;
      if (item.kind === 'Hypothesis') {
        const v = item.value;
        return (
          v.statement.toLowerCase().includes(q) ||
          v.questions.some((s) => s.toLowerCase().includes(q)) ||
          v.contradictions.some((s) => s.toLowerCase().includes(q)) ||
          (v.wikipedia?.excerpt.toLowerCase().includes(q) ?? false)
        );
      } else {
        const v = item.value;
        return (
          v.label.toLowerCase().includes(q) ||
          v.question.toLowerCase().includes(q) ||
          v.contradictions.some((s) => s.toLowerCase().includes(q))
        );
      }
    });
  }, [items, query]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pageItems = filtered.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);

  return (
    <section className="bg-[#12151C] border border-zinc-800/80 rounded-lg p-4 space-y-3">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Moon className="w-4 h-4 text-indigo-400" />
          <h2 className="font-serif text-base font-semibold text-zinc-100">Night Review</h2>
          <span className="text-xs font-mono px-2 py-0.5 rounded bg-zinc-900 border border-zinc-800 text-zinc-400">
            {filtered.length}
          </span>
        </div>

        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
          <div className="relative w-full sm:w-64">
            <Search className="w-3.5 h-3.5 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setPage(1);
              }}
              placeholder="Search night review..."
              className="w-full bg-[#0B0D11] border border-zinc-800 rounded-md pl-8 pr-3 py-1.5 text-xs text-zinc-200 placeholder-zinc-500 focus:outline-none focus:border-zinc-600"
            />
          </div>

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
            {pageItems.length === 0 ? (
              <tr>
                <td colSpan={4} className="py-6 text-center text-zinc-500">
                  No night review entries found.
                </td>
              </tr>
            ) : (
              pageItems.map((item, idx) => {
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

      <div className="flex items-center justify-between pt-2 border-t border-zinc-800/60 text-xs text-zinc-400">
        <span className="font-mono text-[11px]">
          Page {safePage} / {totalPages}
        </span>
        <div className="flex items-center gap-1">
          <button
            type="button"
            disabled={safePage <= 1}
            onClick={() => setPage((p) => Math.max(1, p - 1))}
            className="p-1 rounded border border-zinc-800 bg-[#0B0D11] hover:border-zinc-700 disabled:opacity-30"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <button
            type="button"
            disabled={safePage >= totalPages}
            onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
            className="p-1 rounded border border-zinc-800 bg-[#0B0D11] hover:border-zinc-700 disabled:opacity-30"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
      </div>
    </section>
  );
}
