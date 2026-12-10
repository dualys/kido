import { useEffect, useMemo, useRef, useState } from 'react';
import { get, set } from 'idb-keyval';
import { getWikiConcepts, type Knowledge } from './useKnowledge';
import type { useSeeds } from './useSeeds';
import { normalizeSearch } from './text';

const linkClass = 'cursor-pointer text-sky-300 underline-offset-2 hover:text-sky-100 hover:underline';

interface Draft { concept: string; passage: string; kind: string; text: string }

export function KnowledgeWiki({ data, selected, onSelect, seeds }: {
  data: Knowledge;
  selected: string;
  onSelect: (id: string) => void;
  seeds: ReturnType<typeof useSeeds>;
}) {
  const [query, setQuery] = useState('');
  const [origin, setOrigin] = useState('Tous');
  const [drafts, setDrafts] = useState<Draft[]>([]);
  const [topic, setTopic] = useState('');
  const [passage, setPassage] = useState('');
  const [text, setText] = useState('');
  const [kind, setKind] = useState('Enseignement');
  const [message, setMessage] = useState('');
  const articleRef = useRef<HTMLElement>(null);
  const memoryRef = useRef<HTMLElement>(null);
  const characterCount = Array.from(text.trim()).length;

  useEffect(() => {
    void get<Draft[]>('kido-wiki-drafts').then((savedDrafts) => {
      setDrafts(savedDrafts ?? []);
    }).catch(() => setMessage('Local draft storage is unavailable.'));
  }, []);

  const concepts = useMemo(() => getWikiConcepts(data), [data]);
  const current = concepts.find((concept) => concept.id === selected) ?? concepts[0];
  const normalizedQuery = normalizeSearch(query.trim());
  const filtered = concepts.filter((concept) =>
    normalizeSearch(`${concept.label} ${concept.description}`).includes(normalizedQuery) &&
    (origin === 'Tous' || concept.origin?.toLocaleLowerCase() === origin.toLocaleLowerCase()));
  useEffect(() => {
    articleRef.current?.scrollTo({ top: 0 });
    memoryRef.current?.scrollTo({ top: 0 });
  }, [current?.id]);

  const links = current ? data.edges.filter((edge) => edge.from === current.id || edge.to === current.id) : [];
  const brains = current ? data.concepts.filter((concept) => concept.id === current.id && concept.brain >= 0 && concept.brain < 8).map((concept) => concept.brain) : [];
  const linkedReflections = current ? data.reflections.filter((reflection) =>
    `${reflection.examined_hypothesis} ${reflection.maieutic_question} ${reflection.interior_monologue}`.toLocaleLowerCase().includes(current.label.toLocaleLowerCase())) : [];
  const linkedHypotheses = current ? data.hypotheses.filter((hypothesis) =>
    hypothesis.statement.toLocaleLowerCase().includes(current.label.toLocaleLowerCase())) : [];

  async function saveDraft() {
    if (!current || characterCount < 72) return;
    try {
      const saved = await get<Draft[]>('kido-wiki-drafts') ?? [];
      const next = [...saved, { concept: current.id, passage, kind, text }];
      await set('kido-wiki-drafts', next);
      setDrafts(next);
      setText('');
      setPassage('');
      setMessage('Draft saved locally; it was not sent to the engine.');
    } catch {
      setMessage('Could not save the draft locally.');
    }
  }

  function linkedText(description: string) {
    const lowerDescription = description.toLocaleLowerCase();
    const names = concepts.filter((c) => c.id !== current?.id && c.label.trim() && lowerDescription.includes(c.label.toLocaleLowerCase())).sort((a, b) => b.label.length - a.label.length);
    if (!names.length) return description;
    const pattern = new RegExp(`(${names.map((c) => c.label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})`, 'giu');
    let offset = 0;
    return description.split(pattern).map((part, index) => {
      const match = names.find((c) => c.label.toLocaleLowerCase() === part.toLocaleLowerCase());
      const start = offset;
      offset += part.length;
      const before = description.slice(0, start);
      const after = description.slice(offset);
      const startsInsideWord = /^[\p{L}\p{N}_]/u.test(part) && /[\p{L}\p{N}_]$/u.test(before);
      const endsInsideWord = /[\p{L}\p{N}_]$/u.test(part) && /^[\p{L}\p{N}_]/u.test(after);
      return match && !startsInsideWord && !endsInsideWord ? <button className={linkClass} key={index} onClick={() => onSelect(match.id)}>{part}</button> : part;
    });
  }

  return <section className="flex flex-col gap-3 lg:h-[calc(100vh-4rem)] lg:overflow-hidden">
    <h1 className="shrink-0 text-xl font-semibold">Knowledge Ark</h1>
    {message && <p role="status" className="text-amber-300 text-sm">{message}</p>}
    <div className="grid gap-3 lg:min-h-0 lg:flex-1 lg:grid-rows-1 lg:grid-cols-[minmax(12rem,1fr)_minmax(20rem,2fr)_minmax(12rem,1fr)]">
      <aside className="wiki-panel space-y-3 lg:overflow-y-auto">
        <h2>Index &amp; Seeds</h2>
        <input aria-label="Search concepts" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search..." className="wiki-input" />
        <select aria-label="Origin" value={origin} onChange={(e) => setOrigin(e.target.value)}>
          {[['Tous', 'All'], ['Famille', 'Family'], ['Récolté Web', 'Web Harvest'], ['Oracles de Rêve', 'Dream Oracles']].map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select>
        {origin !== 'Tous' && <p className="text-xs text-zinc-400">The current kj service does not provide concept origins.</p>}
        <ul className="max-h-80 overflow-auto">{filtered.slice(0, 200).map((concept) => <li key={concept.id}><button className={`text-left ${linkClass}`} onClick={() => onSelect(concept.id)}>{concept.label}</button></li>)}</ul>
        {filtered.length > 200 && <p className="text-xs text-zinc-400">200 / {filtered.length} concepts — refine your search.</p>}
        <h3>Pending Seeds</h3>
        <form onSubmit={(e) => { e.preventDefault(); const value = topic.trim(); if (value) void seeds.add(value).then((saved) => { if (saved) setTopic(''); }); }} className="flex gap-1">
          <input aria-label="New seed" maxLength={200} value={topic} onChange={(e) => setTopic(e.target.value)} className="wiki-input min-w-0" />
          <button aria-label="Add seed" disabled={!seeds.ready} className="wiki-button">+</button>
        </form>
        <p className="text-xs text-zinc-400">Seeds are sent to klm when online while this interface is open.</p>
        {seeds.notice && <p role="status" className="text-xs text-amber-300">{seeds.notice}</p>}
        <ul>{seeds.seeds.map((seed) => <li key={seed.id} className="flex justify-between gap-2"><span>{seed.topic}{seed.error && <small className="block text-amber-300">{seed.error}</small>}</span><button aria-label={`Remove ${seed.topic}`} onClick={() => void seeds.remove(seed.id)}>×</button></li>)}</ul>
      </aside>
      <article ref={articleRef} className="wiki-panel space-y-4 lg:overflow-y-auto">
        {current ? <>
          <h2 className="text-lg font-semibold">{current.label}</h2>
          <p className="whitespace-pre-wrap leading-relaxed" onMouseUp={(e) => {
            const selection = window.getSelection();
            if (selection && e.currentTarget.contains(selection.anchorNode) && e.currentTarget.contains(selection.focusNode)) setPassage(selection.toString().trim());
          }}>{linkedText(current.description || 'No summary available.')}</p>
          {passage && <div className="space-y-2 border-t border-zinc-700 pt-3">
            <blockquote className="text-zinc-400">{passage}</blockquote>
            <select aria-label="Contribution type" value={kind} onChange={(e) => setKind(e.target.value)}><option value="Enseignement">Teaching</option><option value="Contradiction">Contradiction</option></select>
            <textarea aria-label="Contribution" className="wiki-input" value={text} onChange={(e) => setText(e.target.value)} />
            <p className={characterCount >= 72 ? 'text-emerald-400' : 'text-amber-400'}>{characterCount} / 72 characters minimum</p>
            <button className="wiki-button" disabled={characterCount < 72} onClick={() => void saveDraft()}>Save draft</button>
          </div>}
        </> : <p>No concepts available in the cache or API.</p>}
        {data.lessons.length > 0 && <details><summary>Local lessons ({data.lessons.length})</summary>{data.lessons.map((lesson) => <details key={lesson.name}><summary>{lesson.name}</summary><pre className="whitespace-pre-wrap break-words">{lesson.content}</pre></details>)}</details>}
        {current && drafts.some((draft) => draft.concept === current.id) && <details><summary>Local drafts</summary>{drafts.filter((draft) => draft.concept === current.id).map((draft, index) => <div key={index} className="border-t border-zinc-700 py-2"><strong>{draft.kind === 'Enseignement' ? 'Teaching' : draft.kind}</strong><blockquote className="text-zinc-400">{draft.passage}</blockquote><p className="whitespace-pre-wrap">{draft.text}</p></div>)}</details>}
      </article>
      <aside ref={memoryRef} className="wiki-panel space-y-3 lg:overflow-y-auto">
        <h2>Living Memory</h2>
        <p>Confidence: {current && Number.isFinite(current.confidence) ? `${Math.round(current.confidence * 100)}%` : '—'}</p>
        <p>Brains: {[...new Set(brains)].map((brain) => `Brain ${brain}`).join(', ') || '—'}</p>
        <h3>Relations</h3>
        <ul>{links.map((edge, index) => {
          const target = concepts.find((concept) => concept.id === (edge.from === current?.id ? edge.to : edge.from));
          const relation = edge.relation === 'GrowsFrom' ? edge.from === current?.id ? 'Parent' : 'Child' : edge.relation;
          return target && <li key={index}><span className="text-zinc-400">{relation} : </span><button className={linkClass} onClick={() => onSelect(target.id)}>{target.label}</button></li>;
        })}</ul>
        <h3>Related Hypotheses</h3>
        {linkedHypotheses.map((hypothesis) => <p key={hypothesis.id} className="text-sm text-zinc-300">{hypothesis.statement}</p>)}
        <h3>Socratic Reflections</h3>
        {linkedReflections.map((reflection, index) => <p key={index} className="text-sm text-zinc-300">{reflection.maieutic_question}</p>)}
      </aside>
    </div>
  </section>;
}
