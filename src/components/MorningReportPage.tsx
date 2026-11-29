import { useEffect, useMemo, useState } from 'react';
import { ArrowLeft, ChevronLeft, ChevronRight, Search, Sun } from 'lucide-react';

interface MorningSummary {
  date: string;
  cycles: number;
  concept_examinations: number;
  hypothesis_examinations: number;
  last_run: number;
  subjects_count: number;
  flagged_count: number;
}

interface MorningSubject {
  label: string;
  kind: string;
  contradictions: string[];
}

interface MorningReportPageProps {
  apiBaseUrl?: string;
  onBack: () => void;
}

const PAGE_SIZE = 25;

function formatKindBadge(rawKind: string) {
  // Transforme "Hypothèse #100 · révision 0" en badge compact "#100 · v0"
  const hypMatch = rawKind.match(/#(\d+).*?(\d+)/);
  if (hypMatch) {
    return { tag: 'Hypothesis', sub: `#${hypMatch[1]} · v${hypMatch[2]}` };
  }
  const brainMatch = rawKind.match(/Cerveau\s+(\d+)/i);
  if (brainMatch) {
    return { tag: 'Concept', sub: `Brain ${Number(brainMatch[1]) + 1}` };
  }
  return { tag: rawKind, sub: '' };
}

export function MorningReportPage({
  apiBaseUrl = 'http://127.0.0.1:7789',
  onBack,
}: MorningReportPageProps) {
  const [data, setData] = useState<{ summary: MorningSummary | null; subjects: MorningSubject[] }>(() => {
    const cached = localStorage.getItem('kog_last_morning_v2');
    return cached ? JSON.parse(cached) : { summary: null, subjects: [] };
  });
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(1);

  useEffect(() => {
    let active = true;
    async function fetchMorning() {
      try {
        const res = await fetch(`${apiBaseUrl}/morning`);
        if (!res.ok) return;
        const json = await res.json();
        if (active) {
          setData(json);
          localStorage.setItem('kog_last_morning_v2', JSON.stringify(json));
        }
      } catch {
        // Offline: keep cached data
      }
    }
    fetchMorning();
    return () => {
      active = false;
    };
  }, [apiBaseUrl]);

  const { summary, subjects } = data;

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return subjects;
    return subjects.filter(
      (s) =>
        s.label.toLowerCase().includes(q) ||
        s.kind.toLowerCase().includes(q) ||
        s.contradictions.some((c) => c.toLowerCase().includes(q))
    );
  }, [subjects, query]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pageItems = filtered.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between bg-[#12151C] border border-zinc-800/80 rounded-lg p-4">
        <div className="flex items-center gap-2.5">
          <Sun className="w-5 h-5 text-amber-400" />
          <div>
            <h1 className="font-serif text-lg font-semibold text-zinc-100">
              Morning Report {summary ? `· ${summary.date}` : ''}
            </h1>
            <p className="text-xs text-zinc-400">
              Nocturnal synthesis & contradiction audit
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium bg-[#0B0D11] text-zinc-200 border border-zinc-800 hover:border-zinc-600 transition-colors cursor-pointer"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          Back to Dashboard
        </button>
      </div>

      {!summary ? (
        <div className="bg-[#12151C] border border-zinc-800/80 rounded-lg p-6 text-xs text-zinc-500">
          No morning report available yet.
        </div>
      ) : (
        <>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
            <div className="bg-[#12151C] border border-zinc-800/80 rounded-lg p-3">
              <div className="text-[11px] font-mono text-zinc-400">Date</div>
              <div className="text-sm font-mono font-semibold text-zinc-100 mt-1">{summary.date}</div>
            </div>
            <div className="bg-[#12151C] border border-zinc-800/80 rounded-lg p-3">
              <div className="text-[11px] font-mono text-zinc-400">Night Cycles</div>
              <div className="text-base font-mono font-semibold text-zinc-100 mt-1">{summary.cycles}</div>
            </div>
            <div className="bg-[#12151C] border border-zinc-800/80 rounded-lg p-3">
              <div className="text-[11px] font-mono text-zinc-400">Distinct Subjects</div>
              <div className="text-base font-mono font-semibold text-zinc-100 mt-1">{summary.subjects_count}</div>
            </div>
            <div className="bg-[#12151C] border border-zinc-800/80 rounded-lg p-3">
              <div className="text-[11px] font-mono text-zinc-400">Concept Exams</div>
              <div className="text-base font-mono font-semibold text-zinc-100 mt-1">{summary.concept_examinations}</div>
            </div>
            <div className="bg-[#12151C] border border-zinc-800/80 rounded-lg p-3">
              <div className="text-[11px] font-mono text-zinc-400">Hypothesis Exams</div>
              <div className="text-base font-mono font-semibold text-zinc-100 mt-1">{summary.hypothesis_examinations}</div>
            </div>
            <div className="bg-[#12151C] border border-zinc-800/80 rounded-lg p-3">
              <div className="text-[11px] font-mono text-zinc-400">Flagged Subjects</div>
              <div className="text-base font-mono font-semibold text-amber-300 mt-1">{summary.flagged_count}</div>
            </div>
          </div>

          <section className="bg-[#12151C] border border-zinc-800/80 rounded-lg p-4 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <h2 className="font-serif text-base font-semibold text-zinc-100">
                Examined Subjects ({filtered.length})
              </h2>
              <div className="relative w-full sm:w-72">
                <Search className="w-3.5 h-3.5 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={query}
                  onChange={(e) => {
                    setQuery(e.target.value);
                    setPage(1);
                  }}
                  placeholder="Search morning report..."
                  className="w-full bg-[#0B0D11] border border-zinc-800 rounded-md pl-8 pr-3 py-1.5 text-xs text-zinc-200 placeholder-zinc-500 focus:outline-none focus:border-zinc-600"
                />
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-zinc-800 text-zinc-400 font-mono text-[11px]">
                    <th className="py-2 px-2 w-36 whitespace-nowrap">Kind</th>
                    <th className="py-2 px-2">Subject</th>
                    <th className="py-2 px-2 w-32 text-right whitespace-nowrap">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-800/50">
                  {pageItems.map((sub, i) => {
                    const badge = formatKindBadge(sub.kind);
                    return (
                      <tr key={i} className="hover:bg-zinc-900/50 transition-colors">
                        <td className="py-2 px-2 font-mono whitespace-nowrap" title={sub.kind}>
                          <span className="text-zinc-300">{badge.tag}</span>
                          {badge.sub && (
                            <span className="ml-1.5 text-[11px] text-zinc-500">
                              {badge.sub}
                            </span>
                          )}
                        </td>
                        <td className="py-2 px-2 text-zinc-200 max-w-2xl truncate" title={sub.label}>
                          {sub.label}
                        </td>
                        <td className="py-2 px-2 text-right whitespace-nowrap">
                          {sub.contradictions.length > 0 ? (
                            <span
                              className="inline-block px-2 py-0.5 rounded text-[11px] bg-red-950/60 text-red-300 border border-red-800/60"
                              title={sub.contradictions.join(' · ')}
                            >
                              {sub.contradictions.length} Flagged
                            </span>
                          ) : (
                            <span className="inline-block px-2 py-0.5 rounded text-[11px] bg-emerald-950/60 text-emerald-300 border border-emerald-800/60">
                              Clear
                            </span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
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
        </>
      )}
    </div>
  );
}
