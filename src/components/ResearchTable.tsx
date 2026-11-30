import { useEffect, useMemo, useState } from 'react';
import { BookOpen, ChevronLeft, ChevronRight, ExternalLink, Search } from 'lucide-react';
import { API_BASE_URL } from '../config';
export interface ResearchItem {
  id: string;
  topic: string;
  title: string;
  domain: string;
  source_url: string;
  snippet: string;
  imported: boolean;
  timestamp: number;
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

const PAGE_SIZE = 25;

export function ResearchTable({ apiBaseUrl = API_BASE_URL }: ResearchTableProps) {
  const [data, setData] = useState<ResearchPayload>(() => {
    const cached = localStorage.getItem('kog_last_research_v2');
    return cached
      ? JSON.parse(cached)
      : { pending_count: 0, visited_count: 0, next_topic_index: 0, items: [] };
  });
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(1);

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

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return data.items;
    return data.items.filter(
      (r) =>
        r.title.toLowerCase().includes(q) ||
        r.topic.toLowerCase().includes(q) ||
        r.snippet.toLowerCase().includes(q) ||
        r.domain.toLowerCase().includes(q)
    );
  }, [data.items, query]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pageItems = filtered.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);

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
      {/* Header + Queue Badges + Search */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <BookOpen className="w-4 h-4 text-sky-400" />
          <h2 className="font-serif text-base font-semibold text-zinc-100">
            Latest Research
          </h2>
          <span className="text-xs font-mono px-2 py-0.5 rounded bg-zinc-900 border border-zinc-800 text-zinc-400">
            {filtered.length}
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

        <div className="relative w-full sm:w-72">
          <Search className="w-3.5 h-3.5 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setPage(1);
            }}
            placeholder="Search research..."
            className="w-full bg-[#0B0D11] border border-zinc-800 rounded-md pl-8 pr-3 py-1.5 text-xs text-zinc-200 placeholder-zinc-500 focus:outline-none focus:border-zinc-600"
          />
        </div>
      </div>

      {/* Table (25 entries per page) */}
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
            {pageItems.length === 0 ? (
              <tr>
                <td colSpan={5} className="py-6 text-center text-zinc-500">
                  No research observations found.
                </td>
              </tr>
            ) : (
              pageItems.map((item) => (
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

      {/* Pagination */}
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
