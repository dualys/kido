import { useEffect, useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, Search } from 'lucide-react';

export interface ReflectionEntry {
  brain: number;
  stage: string;
  examined_hypothesis: string;
  maieutic_question: string;
  interior_monologue: string;
  created_at: number;
}

interface ReflectionsTableProps {
  apiBaseUrl?: string;
}

const PAGE_SIZE = 25;

export function ReflectionsTable({ apiBaseUrl = 'http://127.0.0.1:7789' }: ReflectionsTableProps) {
  const [reflections, setReflections] = useState<ReflectionEntry[]>(() => {
    const cached = localStorage.getItem('kog_last_reflections');
    return cached ? JSON.parse(cached) : [];
  });
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(1);

  useEffect(() => {
    let active = true;

    async function fetchReflections() {
      try {
        const res = await fetch(`${apiBaseUrl}/reflections`);
        if (!res.ok) return;
        const data: ReflectionEntry[] = await res.json();
        if (active) {
          setReflections(data);
          localStorage.setItem('kog_last_reflections', JSON.stringify(data));
        }
      } catch {
        // Offline: keep cached data
      }
    }

    fetchReflections();
    const timer = setInterval(fetchReflections, 10000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [apiBaseUrl]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return reflections;
    return reflections.filter(
      (r) =>
        r.maieutic_question.toLowerCase().includes(q) ||
        r.examined_hypothesis.toLowerCase().includes(q) ||
        r.interior_monologue.toLowerCase().includes(q) ||
        r.stage.toLowerCase().includes(q)
    );
  }, [reflections, query]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const items = filtered.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);

  function formatDate(ts: number) {
    if (!ts) return '—';
    return new Date(ts * 1000).toLocaleString('en-GB', {
      day: '2-digit',
      month: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    });
  }

  return (
    <section className="bg-[#12151C] border border-zinc-800/80 rounded-lg p-4 space-y-3">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <h2 className="font-serif text-base font-semibold text-zinc-100">
            Reflections
          </h2>
          <span className="text-xs font-mono px-2 py-0.5 rounded bg-zinc-900 border border-zinc-800 text-zinc-400">
            {filtered.length}
          </span>
        </div>

        <div className="relative w-full sm:w-72">
          <Search className="w-3.5 h-3.5 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setPage(1);
            }}
            placeholder="Search reflections..."
            className="w-full bg-[#0B0D11] border border-zinc-800 rounded-md pl-8 pr-3 py-1.5 text-xs text-zinc-200 placeholder-zinc-500 focus:outline-none focus:border-zinc-600"
          />
        </div>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-left border-collapse text-xs">
          <thead>
            <tr className="border-b border-zinc-800 text-zinc-400 font-mono text-[11px]">
              <th className="py-2 px-2 w-24">Brain</th>
              <th className="py-2 px-2 w-32">Stage</th>
              <th className="py-2 px-2">Maieutic Question</th>
              <th className="py-2 px-2 hidden md:table-cell">Examined Hypothesis</th>
              <th className="py-2 px-2 w-28 text-right">Date</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-zinc-800/50">
            {items.length === 0 ? (
              <tr>
                <td colSpan={5} className="py-6 text-center text-zinc-500">
                  No reflections found.
                </td>
              </tr>
            ) : (
              items.map((r, idx) => (
                <tr key={`${r.created_at}-${idx}`} className="hover:bg-zinc-900/50 transition-colors">
                  <td className="py-2 px-2 font-mono text-zinc-300">
                    Brain {r.brain + 1}
                  </td>
                  <td className="py-2 px-2">
                    <span className="inline-block px-1.5 py-0.5 rounded text-[11px] bg-indigo-950/60 text-indigo-300 border border-indigo-800/60">
                      {r.stage}
                    </span>
                  </td>
                  <td
                    className="py-2 px-2 text-zinc-200 max-w-md truncate"
                    title={`${r.maieutic_question}\n\n${r.interior_monologue}`}
                  >
                    {r.maieutic_question}
                  </td>
                  <td
                    className="py-2 px-2 text-zinc-400 max-w-xs truncate hidden md:table-cell"
                    title={r.examined_hypothesis}
                  >
                    {r.examined_hypothesis}
                  </td>
                  <td className="py-2 px-2 font-mono text-zinc-500 text-right">
                    {formatDate(r.created_at)}
                  </td>
                </tr>
              ))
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
