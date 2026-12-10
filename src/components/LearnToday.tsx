import { useEffect, useState } from 'react';
import { ArrowUpRight, BookOpen } from 'lucide-react';
import { API_BASE_URL } from '../config';
import type { ResearchItem } from './ResearchTable';

function readCachedArticles(): ResearchItem[] {
  try {
    const cached = localStorage.getItem('kog_last_research_v2');
    const parsed: { items?: ResearchItem[] } | null = cached ? JSON.parse(cached) : null;
    return Array.isArray(parsed?.items) ? parsed.items : [];
  } catch {
    return [];
  }
}

function safeArticleUrl(value: string) {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' || url.protocol === 'http:' ? url.href : undefined;
  } catch {
    return undefined;
  }
}

export function LearnToday({ onOpenArticle }: { onOpenArticle: (article: ResearchItem) => void }) {
  const [articles, setArticles] = useState<ResearchItem[]>(readCachedArticles);

  useEffect(() => {
    let active = true;
    async function loadArticles() {
      try {
        const response = await fetch(`${API_BASE_URL}/research`);
        if (!response.ok) return;
        const payload: { items?: ResearchItem[] } = await response.json();
        if (active && Array.isArray(payload.items)) setArticles(payload.items);
      } catch {
        // Keep the most recent locally cached recommendations while offline.
      }
    }

    void loadArticles();
    return () => {
      active = false;
    };
  }, []);

  const recommendations = articles.slice(0, 10);

  return (
    <section
      aria-labelledby="learn-today-title"
      className="space-y-3 rounded-lg border border-sky-900/60 bg-[#101923] p-4"
    >
      <div className="flex items-center gap-2">
        <BookOpen className="h-4 w-4 text-sky-300" />
        <h2 id="learn-today-title" className="text-base font-semibold text-zinc-100">
          Learn Today&apos;s Articles
        </h2>
        <span className="rounded border border-sky-800/60 bg-sky-950/60 px-2 py-0.5 font-mono text-[11px] text-sky-200">
          Top 10
        </span>
      </div>

      {recommendations.length === 0 ? (
        <p className="text-sm text-zinc-400">
          No research articles are available yet. Recommendations will appear here when the local research API has articles.
        </p>
      ) : (
        <ol className="grid gap-2 md:grid-cols-2 xl:grid-cols-5">
          {recommendations.map((article) => {
            const href = safeArticleUrl(article.source_url);
            return (
              <li
                key={article.id}
                className="flex min-w-0 flex-col justify-between gap-3 rounded-md border border-zinc-800 bg-[#0B0D11] p-3"
              >
                <div className="min-w-0 space-y-1.5">
                  <p className="text-[11px] font-medium text-sky-300">
                    {article.topic || article.domain || 'Research'}
                  </p>
                  <h3 className="line-clamp-2 text-sm font-medium text-zinc-100" title={article.title}>
                    <button className="text-left hover:underline" onClick={() => onOpenArticle(article)}>{article.title}</button>
                  </h3>
                  <p className="line-clamp-3 text-xs leading-relaxed text-zinc-400">
                    {article.snippet || 'Open the source article to read more.'}
                  </p>
                  <p className="text-[11px] text-zinc-500">
                    {article.imported ? 'Already ingested' : 'Not ingested'}
                  </p>
                </div>
                {href ? (
                  <a
                    href={href}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex w-fit items-center gap-1 rounded border border-sky-800/70 px-2.5 py-1.5 text-xs text-sky-200 hover:bg-sky-950/60 focus-visible:outline focus-visible:outline-2 focus-visible:outline-sky-400"
                  >
                    Read article
                    <ArrowUpRight className="h-3.5 w-3.5" />
                  </a>
                ) : (
                  <span className="text-xs text-zinc-500">No safe article URL available</span>
                )}
              </li>
            );
          })}
        </ol>
      )}
    </section>
  );
}
