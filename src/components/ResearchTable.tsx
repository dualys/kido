import { useEffect, useState } from 'react';
import { BookOpen, ExternalLink } from 'lucide-react';
import { API_BASE_URL } from '../config';
import { TablePagination, TableToolbar } from './TableControls';
import { useTableControls } from './useTableControls';
export interface ResearchItem {
  id: string;
  topic: string;
  title: string;
  domain: string;
  source_url: string;
  snippet: string;
  imported: boolean;
  timestamp: number;
  brain?: number;
  stage?: string;
  category?: string;
}

interface ResearchPayload {
  pending_count: number;
  visited_count: number;
  next_topic_index: number;
  items: ResearchItem[];
}

interface ResearchTableProps {
  apiBaseUrl?: string;
}

export function ResearchTable({ apiBaseUrl = API_BASE_URL }: ResearchTableProps) {
  const [data, setData] = useState<ResearchPayload>(() => {
    const cached = localStorage.getItem('kog_last_research_v2');
    return cached
      ? JSON.parse(cached)
      : { pending_count: 0, visited_count: 0, next_topic_index: 0, items: [] };
  });

  useEffect(() => {
    let active = true;

    async function fetchResearch() {
      try {
        const res = await fetch(`${apiBaseUrl}/research`);
        if (!res.ok) return;
        const json: ResearchPayload = await res.json();
        if (active) {
          setData(json);
          localStorage.setItem('kog_last_research_v2', JSON.stringify(json));
        }
      } catch {
        // Offline: keep cached data
      }
    }

    fetchResearch();
    const timer = setInterval(fetchResearch, 10000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [apiBaseUrl]);

  const controls = useTableControls(
    data.items,
    (item) => [item.title, item.topic, item.snippet, item.domain],
    [
      { key: 'status', label: 'Status', getValue: (item) => item.imported ? 'Woven' : 'Pending' },
      { key: 'brain', label: 'Brain', getValue: (item) => item.brain === undefined ? undefined : `Brain ${item.brain + 1}` },
      { key: 'stage', label: 'Stage', getValue: (item) => item.stage },
      { key: 'category', label: 'Category', getValue: (item) => item.category ?? item.domain },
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
      {/* Header + Queue Badges + Search */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <BookOpen className="w-4 h-4 text-sky-400" />
          <h2 className="font-serif text-base font-semibold text-zinc-100">
            Latest Research
          </h2>
          <span className="text-xs font-mono px-2 py-0.5 rounded bg-zinc-900 border border-zinc-800 text-zinc-400">
            {controls.filteredItems.length}
          </span>
          <span
            className="text-[11px] font-mono px-2 py-0.5 rounded bg-sky-950/60 border border-sky-800/60 text-sky-300"
            title="Topics waiting in queue.state"
          >
            Queue: {data.pending_count}
          </span>
          <span
            className="text-[11px] font-mono px-2 py-0.5 rounded bg-zinc-900 border border-zinc-800 text-zinc-400"
            title="Total articles visited"
          >
            Visited: {data.visited_count}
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
          searchPlaceholder="Search research..."
        />
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-left border-collapse text-xs">
          <thead>
            <tr className="border-b border-zinc-800 text-zinc-400 font-mono text-[11px]">
              <th className="py-2 px-2 w-36 whitespace-nowrap">Topic</th>
              <th className="py-2 px-2">Article</th>
              <th className="py-2 px-2 hidden md:table-cell">Excerpt</th>
              <th className="py-2 px-2 w-28 text-center whitespace-nowrap">Status</th>
              <th className="py-2 px-2 w-28 text-right whitespace-nowrap">Date</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-zinc-800/50">
            {controls.pageItems.length === 0 ? (
              <tr>
                <td colSpan={5} className="py-6 text-center text-zinc-500">
                  No research observations found.
                </td>
              </tr>
            ) : (
              controls.pageItems.map((item) => (
                <tr key={item.id} className="hover:bg-zinc-900/50 transition-colors">
                  <td className="py-2 px-2 font-mono text-sky-300/90 whitespace-nowrap">
                    {item.topic}
                  </td>
                  <td className="py-2 px-2 text-zinc-200 max-w-xs truncate">
                    <a
                      href={item.source_url}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 hover:text-sky-300 transition-colors"
                      title={`${item.title} (${item.domain})`}
                    >
                      <span className="truncate">{item.title}</span>
                      <ExternalLink className="w-3 h-3 shrink-0 text-zinc-500" />
                    </a>
                  </td>
                  <td
                    className="py-2 px-2 text-zinc-400 max-w-md truncate hidden md:table-cell"
                    title={item.snippet}
                  >
                    {item.snippet}
                  </td>
                  <td className="py-2 px-2 text-center whitespace-nowrap">
                    {item.imported ? (
                      <span className="inline-block px-2 py-0.5 rounded text-[11px] bg-emerald-950/60 text-emerald-300 border border-emerald-800/60">
                        Woven
                      </span>
                    ) : (
                      <span className="inline-block px-2 py-0.5 rounded text-[11px] bg-amber-950/60 text-amber-300 border border-amber-800/60">
                        Pending
                      </span>
                    )}
                  </td>
                  <td className="py-2 px-2 font-mono text-zinc-500 text-right whitespace-nowrap">
                    {formatDate(item.timestamp)}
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
