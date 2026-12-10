import { useEffect, useState } from 'react';
import { TablePagination, TableToolbar } from './TableControls';
import { useTableControls } from './useTableControls';

export interface Proposal {
  id: number;
  statement: string;
  revision: number;
  created_at: number;
  evidence_count: number;
  has_contradiction: boolean;
  can_validate?: boolean;
  current_timestamp: number;
  brain?: number;
  stage?: string;
  category?: string;
  status?: string;
}

interface ProposalsTableProps {
  apiBaseUrl?: string;
}

export function ProposalsTable({ apiBaseUrl = 'http://127.0.0.1:7789' }: ProposalsTableProps) {
  const [proposals, setProposals] = useState<Proposal[]>(() => {
    const cached = localStorage.getItem('kog_last_proposals');
    return cached ? JSON.parse(cached) : [];
  });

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

  function isReady(p: Proposal) {
    if (typeof p.can_validate === 'boolean') return p.can_validate;
    const age = p.current_timestamp - p.created_at;
    return age >= 12 * 3600 && !p.has_contradiction;
  }

  const controls = useTableControls(
    proposals,
    (proposal) => [proposal.statement, proposal.id],
    [
      { key: 'status', label: 'Status', getValue: (proposal) => proposal.status ?? (isReady(proposal) ? 'Ready' : proposal.has_contradiction ? 'Contradiction' : 'Maturing') },
      { key: 'brain', label: 'Brain', getValue: (proposal) => proposal.brain === undefined ? undefined : `Brain ${proposal.brain + 1}` },
      { key: 'stage', label: 'Stage', getValue: (proposal) => proposal.stage },
      { key: 'category', label: 'Category', getValue: (proposal) => proposal.category },
    ],
  );

  return (
    <section className="bg-[#12151C] border border-zinc-800/80 rounded-lg p-4 space-y-3">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <h2 className="font-serif text-base font-semibold text-zinc-100">
            Hypotheses
          </h2>
          <span className="text-xs font-mono px-2 py-0.5 rounded bg-zinc-900 border border-zinc-800 text-zinc-400">
            {controls.filteredItems.length}
          </span>
        </div>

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
          searchPlaceholder="Search hypotheses..."
        />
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
            {controls.pageItems.length === 0 ? (
              <tr>
                <td colSpan={5} className="py-6 text-center text-zinc-500">
                  No hypotheses found.
                </td>
              </tr>
            ) : (
              controls.pageItems.map((p) => {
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

      <TablePagination page={controls.page} totalPages={controls.totalPages} onPageChange={controls.setPage} />
    </section>
  );
}
