import { useEffect, useState } from 'react';
import { CheckCircle2 } from 'lucide-react';
import type { Proposal } from './ProposalsTable';
import { TablePagination, TableToolbar } from './TableControls';
import { useTableControls } from './useTableControls';

interface ReadyProposalsTableProps {
  apiBaseUrl?: string;
}

export function ReadyProposalsTable({ apiBaseUrl = 'http://127.0.0.1:7789' }: ReadyProposalsTableProps) {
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

  const readyProposals = proposals.filter((proposal) =>
    typeof proposal.can_validate === 'boolean'
      ? proposal.can_validate
      : proposal.current_timestamp - proposal.created_at >= 12 * 3600 && !proposal.has_contradiction,
  );
  const controls = useTableControls(
    readyProposals,
    (proposal) => [proposal.statement, proposal.id],
    [
      { key: 'status', label: 'Status', getValue: (proposal) => proposal.status ?? 'Ready' },
      { key: 'brain', label: 'Brain', getValue: (proposal) => proposal.brain === undefined ? undefined : `Brain ${proposal.brain + 1}` },
      { key: 'stage', label: 'Stage', getValue: (proposal) => proposal.stage },
      { key: 'category', label: 'Category', getValue: (proposal) => proposal.category },
    ],
  );

  function formatAge(createdAt: number, now: number) {
    const hours = Math.max(0, Math.floor((now - createdAt) / 3600));
    if (hours < 24) return `${hours}h`;
    return `${Math.floor(hours / 24)}d`;
  }

  return (
    <section className="bg-[#12151C] border border-zinc-800/80 rounded-lg p-4 space-y-3">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-emerald-400" />
          <h2 className="font-serif text-base font-semibold text-zinc-100">
            Ready Proposals
          </h2>
          <span className="text-xs font-mono px-2 py-0.5 rounded bg-emerald-950/60 border border-emerald-800/60 text-emerald-300">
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
          searchPlaceholder="Filter ready proposals..."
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
              <th className="py-2 px-2 w-24 text-right">Age</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-zinc-800/50">
            {controls.pageItems.length === 0 ? (
              <tr>
                <td colSpan={5} className="py-6 text-center text-zinc-500">
                  No ready proposals found.
                </td>
              </tr>
            ) : (
              controls.pageItems.map((p) => (
                <tr key={p.id} className="hover:bg-zinc-900/50 transition-colors">
                  <td className="py-2 px-2 font-mono text-emerald-400/80">{p.id}</td>
                  <td className="py-2 px-2 text-zinc-200 max-w-xl truncate" title={p.statement}>
                    {p.statement}
                  </td>
                  <td className="py-2 px-2 font-mono text-zinc-400 text-center">
                    v{p.revision}
                  </td>
                  <td className="py-2 px-2 font-mono text-zinc-400 text-center">
                    {p.evidence_count}
                  </td>
                  <td className="py-2 px-2 font-mono text-zinc-400 text-right">
                    {formatAge(p.created_at, p.current_timestamp)}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      <TablePagination page={controls.page} totalPages={controls.totalPages} onPageChange={controls.setPage} />
    </section>
  );
}
