import { useEffect, useMemo, useState } from 'react';
import { get, set } from 'idb-keyval';
import { getWikiConcepts, type Knowledge } from './useKnowledge';
import type { useSeeds } from './useSeeds';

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
  const characterCount = Array.from(text.trim()).length;

  useEffect(() => {
    void get<Draft[]>('kido-wiki-drafts').then((savedDrafts) => {
      setDrafts(savedDrafts ?? []);
    }).catch(() => setMessage('Stockage local des brouillons indisponible.'));
  }, []);

  const concepts = useMemo(() => getWikiConcepts(data), [data]);
  const current = concepts.find((concept) => concept.id === selected) ?? concepts[0];
  const filtered = concepts.filter((concept) =>
    `${concept.label} ${concept.description}`.toLocaleLowerCase().includes(query.toLocaleLowerCase()) &&
    (origin === 'Tous' || concept.origin?.toLocaleLowerCase() === origin.toLocaleLowerCase()));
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
      setMessage('Brouillon enregistré localement ; aucun envoi au moteur n’a été effectué.');
    } catch {
      setMessage('Impossible d’enregistrer le brouillon localement.');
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
      return match && !startsInsideWord && !endsInsideWord ? <button className="text-sky-300 underline" key={index} onClick={() => onSelect(match.id)}>{part}</button> : part;
    });
  }

  return <section className="space-y-3">
    <h1 className="text-xl font-semibold">Arche du Savoir</h1>
    {message && <p role="status" className="text-amber-300 text-sm">{message}</p>}
    <div className="grid gap-3 lg:grid-cols-[minmax(12rem,1fr)_minmax(20rem,2fr)_minmax(12rem,1fr)]">
      <aside className="wiki-panel space-y-3">
        <h2>Index &amp; Graines</h2>
        <input aria-label="Rechercher un concept" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Rechercher..." className="wiki-input" />
        <select aria-label="Origine" value={origin} onChange={(e) => setOrigin(e.target.value)}>
          {['Tous', 'Famille', 'Récolté Web', 'Oracles de Rêve'].map((value) => <option key={value}>{value}</option>)}
        </select>
        {origin !== 'Tous' && <p className="text-xs text-zinc-400">Le service kj actuel ne fournit pas la provenance des concepts.</p>}
        <ul className="max-h-80 overflow-auto">{filtered.slice(0, 200).map((concept) => <li key={concept.id}><button className="text-left text-sky-300 hover:underline" onClick={() => onSelect(concept.id)}>{concept.label}</button></li>)}</ul>
        {filtered.length > 200 && <p className="text-xs text-zinc-400">200 / {filtered.length} concepts — affinez la recherche.</p>}
        <h3>Graines en attente</h3>
        <form onSubmit={(e) => { e.preventDefault(); const value = topic.trim(); if (value) void seeds.add(value).then((saved) => { if (saved) setTopic(''); }); }} className="flex gap-1">
          <input aria-label="Nouvelle graine" maxLength={200} value={topic} onChange={(e) => setTopic(e.target.value)} className="wiki-input min-w-0" />
          <button disabled={!seeds.ready} className="wiki-button">+</button>
        </form>
        <p className="text-xs text-zinc-400">Les graines sont transmises à klm lors du retour en ligne lorsque cette interface est ouverte.</p>
        {seeds.notice && <p role="status" className="text-xs text-amber-300">{seeds.notice}</p>}
        <ul>{seeds.seeds.map((seed) => <li key={seed.id} className="flex justify-between gap-2"><span>{seed.topic}{seed.error && <small className="block text-amber-300">{seed.error}</small>}</span><button aria-label={`Supprimer ${seed.topic}`} onClick={() => void seeds.remove(seed.id)}>×</button></li>)}</ul>
      </aside>
      <article className="wiki-panel space-y-4">
        {current ? <>
          <h2 className="text-lg font-semibold">{current.label}</h2>
          <p className="whitespace-pre-wrap leading-relaxed" onMouseUp={(e) => {
            const selection = window.getSelection();
            if (selection && e.currentTarget.contains(selection.anchorNode) && e.currentTarget.contains(selection.focusNode)) setPassage(selection.toString().trim());
          }}>{linkedText(current.description || 'Aucune synthèse disponible.')}</p>
          {passage && <div className="space-y-2 border-t border-zinc-700 pt-3">
            <blockquote className="text-zinc-400">{passage}</blockquote>
            <select aria-label="Type de contribution" value={kind} onChange={(e) => setKind(e.target.value)}><option>Enseignement</option><option>Contradiction</option></select>
            <textarea aria-label="Contribution" className="wiki-input" value={text} onChange={(e) => setText(e.target.value)} />
            <p className={characterCount >= 72 ? 'text-emerald-400' : 'text-amber-400'}>{characterCount} / 72 caractères minimum</p>
            <button className="wiki-button" disabled={characterCount < 72} onClick={() => void saveDraft()}>Enregistrer le brouillon</button>
          </div>}
        </> : <p>Aucun concept disponible dans le cache ou l’API.</p>}
        {data.lessons.length > 0 && <details><summary>Leçons locales ({data.lessons.length})</summary>{data.lessons.map((lesson) => <details key={lesson.name}><summary>{lesson.name}</summary><pre className="whitespace-pre-wrap break-words">{lesson.content}</pre></details>)}</details>}
        {current && drafts.some((draft) => draft.concept === current.id) && <details><summary>Brouillons locaux</summary>{drafts.filter((draft) => draft.concept === current.id).map((draft, index) => <div key={index} className="border-t border-zinc-700 py-2"><strong>{draft.kind}</strong><blockquote className="text-zinc-400">{draft.passage}</blockquote><p className="whitespace-pre-wrap">{draft.text}</p></div>)}</details>}
      </article>
      <aside className="wiki-panel space-y-3">
        <h2>Mémoire Vivante</h2>
        <p>Confiance : {current && Number.isFinite(current.confidence) ? `${Math.round(current.confidence * 100)} %` : '—'}</p>
        <p>Cerveaux : {[...new Set(brains)].map((brain) => `Brain ${brain}`).join(', ') || '—'}</p>
        <h3>Relations</h3>
        <ul>{links.map((edge, index) => {
          const target = concepts.find((concept) => concept.id === (edge.from === current?.id ? edge.to : edge.from));
          const relation = edge.relation === 'GrowsFrom' ? edge.from === current?.id ? 'Parent' : 'Enfant' : edge.relation;
          return target && <li key={index}><span className="text-zinc-400">{relation} : </span><button className="text-sky-300 underline" onClick={() => onSelect(target.id)}>{target.label}</button></li>;
        })}</ul>
        <h3>Hypothèses liées</h3>
        {linkedHypotheses.map((hypothesis) => <p key={hypothesis.id} className="text-sm text-zinc-300">{hypothesis.statement}</p>)}
        <h3>Réflexions socratiques</h3>
        {linkedReflections.map((reflection, index) => <p key={index} className="text-sm text-zinc-300">{reflection.maieutic_question}</p>)}
      </aside>
    </div>
  </section>;
}
