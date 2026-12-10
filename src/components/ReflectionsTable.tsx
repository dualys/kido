import { useEffect, useState } from 'react';
import { TablePagination, TableToolbar } from './TableControls';
import { useTableControls } from './useTableControls';

export interface ReflectionEntry {
  brain: number;
  stage: string;
  examined_hypothesis: string;
  maieutic_question: string;
  interior_monologue: string;
  created_at: number;
  category?: string;
  status?: string;
}

interface ReflectionsTableProps {
  apiBaseUrl?: string;
}

export function ReflectionsTable({ apiBaseUrl = 'http://127.0.0.1:7789' }: ReflectionsTableProps) {
  const [reflections, setReflections] = useState<ReflectionEntry[]>(() => {
    const cached = localStorage.getItem('kog_last_reflections');
    return cached ? JSON.parse(cached) : [];
  });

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

  const controls = useTableControls(
    reflections,
    (reflection) => [
      reflection.maieutic_question,
      reflection.examined_hypothesis,
      reflection.interior_monologue,
      reflection.stage,
    ],
    [
      { key: 'status', label: 'Status', getValue: (reflection) => reflection.status },
      { key: 'brain', label: 'Brain', getValue: (reflection) => `Brain ${reflection.brain + 1}` },
      { key: 'stage', label: 'Stage', getValue: (reflection) => reflection.stage },
      { key: 'category', label: 'Category', getValue: (reflection) => reflection.category },
    ],
  );

  function formatDate(ts: number) {
    if (!ts) return '—';
    return new Date(ts * 1000).toLocaleString('en-US', {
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
          searchPlaceholder="Search reflections..."
        />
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
            {controls.pageItems.length === 0 ? (
              <tr>
                <td colSpan={5} className="py-6 text-center text-zinc-500">
                  No reflections found.
                </td>
              </tr>
            ) : (
              controls.pageItems.map((r, idx) => (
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

      <TablePagination page={controls.page} totalPages={controls.totalPages} onPageChange={controls.setPage} />
    </section>
  );
}
