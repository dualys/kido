import { useEffect, useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, Search } from 'lucide-react';

export interface Proposal {
  id: number;
  statement: string;
  revision: number;
  created_at: number;
  evidence_count: number;
  has_contradiction: boolean;
  can_validate?: boolean;
  current_timestamp: number;
}

interface ProposalsTableProps {
  apiBaseUrl?: string;
}

const PAGE_SIZE = 25;

export function ProposalsTable({ apiBaseUrl = 'http://127.0.0.1:7789' }: ProposalsTableProps) {
  const [proposals, setProposals] = useState<Proposal[]>(() => {
    const cached = localStorage.getItem('kog_last_proposals');
    return cached ? JSON.parse(cached) : [];
  });
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(1);

  useEffect(() => {
    let active = true;

    async function fetchProposals() {
      try {
        const res = await fetch(`${apiBaseUrl}/proposals`);
        if (!res.ok) return;
        const data: Proposal[] = await res.json();
        if (active) {
          setProposals(data);
          localStorage.setItem('kog_last_proposals', JSON.stringify(data));
        }
      } catch {
        // Offline: keep cached data
      }
    }

    fetchProposals();
    const timer = setInterval(fetchProposals, 10000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [apiBaseUrl]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return proposals;
    return proposals.filter(
      (p) =>
        p.statement.toLowerCase().includes(q) ||
        String(p.id).includes(q)
    );
  }, [proposals, query]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const items = filtered.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);

  function isReady(p: Proposal) {
    if (typeof p.can_validate === 'boolean') return p.can_validate;
    const age = p.current_timestamp - p.created_at;
    return age >= 12 * 3600 && !p.has_contradiction;
  }

  return (
    <section className="bg-[#12151C] border border-zinc-800/80 rounded-lg p-4 space-y-3">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <h2 className="font-serif text-base font-semibold text-zinc-100">
            Hypotheses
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
            placeholder="Search hypotheses..."
            className="w-full bg-[#0B0D11] border border-zinc-800 rounded-md pl-8 pr-3 py-1.5 text-xs text-zinc-200 placeholder-zinc-500 focus:outline-none focus:border-zinc-600"
          />
        </div>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-left border-collapse text-xs">
          <thead>
            <tr className="border-b border-zinc-800 text-zinc-400 font-mono text-[11px]">
              <th className="py-2 px-2 w-16">#ID</th>
              <th className="py-2 px-2">Statement</th>
              <th className="py-2 px-2 w-20 text-center">Rev.</th>
              <th className="py-2 px-2 w-24 text-center">Evidence</th>
              <th className="py-2 px-2 w-32 text-right">Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-zinc-800/50">
            {items.length === 0 ? (
              <tr>
                <td colSpan={5} className="py-6 text-center text-zinc-500">
                  No hypotheses found.
                </td>
              </tr>
            ) : (
              items.map((p) => {
                const ready = isReady(p);
                return (
                  <tr key={p.id} className="hover:bg-zinc-900/50 transition-colors">
                    <td className="py-2 px-2 font-mono text-zinc-500">{p.id}</td>
                    <td className="py-2 px-2 text-zinc-200 max-w-xl truncate" title={p.statement}>
                      {p.statement}
                    </td>
                    <td className="py-2 px-2 font-mono text-zinc-400 text-center">
                      v{p.revision}
                    </td>
                    <td className="py-2 px-2 font-mono text-zinc-400 text-center">
                      {p.evidence_count}
                    </td>
                    <td className="py-2 px-2 text-right">
                      {p.has_contradiction ? (
                        <span className="inline-block px-2 py-0.5 rounded text-[11px] bg-red-950/60 text-red-300 border border-red-800/60">
                          Contradiction
                        </span>
                      ) : ready ? (
                        <span className="inline-block px-2 py-0.5 rounded text-[11px] bg-emerald-950/60 text-emerald-300 border border-emerald-800/60">
                          Ready
                        </span>
                      ) : (
                        <span className="inline-block px-2 py-0.5 rounded text-[11px] bg-amber-950/60 text-amber-300 border border-amber-800/60">
                          Maturing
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
