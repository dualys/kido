import { useEffect, useMemo, useState } from 'react';
import { BookOpen, Boxes, Command, Disc3, FlaskConical, HardDrive, LayoutDashboard, Menu, TerminalSquare, X } from 'lucide-react';
import { BrainsBar } from './components/BrainsBar';
import { KlmTerminal } from './components/KlmTerminal';
import { MorningReportPage } from './components/MorningReportPage';
import { NightReviewTable } from './components/NightReviewTable';
import { ProposalsTable } from './components/ProposalsTable';
import { ReadyProposalsTable } from './components/ReadyProposalsTable';
import { ReflectionsTable } from './components/ReflectionsTable';
import { ResearchTable } from './components/ResearchTable';
import type { ResearchItem } from './components/ResearchTable';
import { StatusBar } from './components/StatusBar';
import { KnowledgeConstellation } from './components/Tree';
import { EditionStudio } from './components/EditionStudio';
import { LearnToday } from './components/LearnToday';
import { ExhalisPortal } from './components/ExhalisPortal';
import { UsbManagerPage } from './components/UsbManagerPage';
import { KnowledgeImagePage } from './components/KnowledgeImagePage';
import { KnowledgeWiki } from './components/KnowledgeWiki';
import { getWikiConcepts, useKnowledge } from './components/useKnowledge';
import { normalizeSearch } from './components/text';
import { useSeeds } from './components/useSeeds';
import { useBattery } from './components/useBattery';
import { PlaybackProvider } from './components/playback';
import { SanctuaryPlayerBar } from './components/SanctuaryPlayerBar';
import { NocturnePlaylists } from './components/NocturnePlaylists';

type Page = 'dashboard' | 'wiki' | 'research' | 'terminal' | 'exhalis' | 'system' | 'morning' | 'image' | 'nocturne';
const pages = [
  { id: 'dashboard', label: 'Sanctuary & Constellation', icon: LayoutDashboard },
  { id: 'nocturne', label: 'Nocturne Playlists', icon: Disc3 },
  { id: 'wiki', label: 'Knowledge Ark', icon: BookOpen },
  { id: 'research', label: 'Research & Reflections', icon: FlaskConical },
  { id: 'terminal', label: 'KLM Terminal & Cycles', icon: TerminalSquare },
  { id: 'exhalis', label: 'Exhalis Portal', icon: Boxes },
  { id: 'system', label: 'System, USB & QEMU Images', icon: HardDrive },
] as const;

export default function App() {
  const [page, setPage] = useState<Page>('dashboard');
  const [terminalStarted, setTerminalStarted] = useState(false);
  const [drawer, setDrawer] = useState(false);
  const [palette, setPalette] = useState(false);
  const [query, setQuery] = useState('');
  const [activeResult, setActiveResult] = useState(0);
  const [selected, setSelected] = useState('');
  const [article, setArticle] = useState<ResearchItem | null>(null);
  const [sleep, setSleep] = useState(false);
  const [online, setOnline] = useState(navigator.onLine);
  const { data, notice } = useKnowledge();
  const seeds = useSeeds();
  const battery = useBattery();
  const wikiConcepts = useMemo(() => getWikiConcepts(data), [data]);

  useEffect(() => {
    const keydown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') { setDrawer(false); setPalette(false); }
      if (event.ctrlKey && event.key.toLowerCase() === 'k') { event.preventDefault(); setPalette((value) => !value); setQuery(''); setActiveResult(0); }
      if (event.altKey && event.key.toLowerCase() === 's') { event.preventDefault(); setSleep((value) => !value); }
    };
    const updateOnline = () => setOnline(navigator.onLine);
    window.addEventListener('keydown', keydown);
    window.addEventListener('online', updateOnline);
    window.addEventListener('offline', updateOnline);
    return () => { window.removeEventListener('keydown', keydown); window.removeEventListener('online', updateOnline); window.removeEventListener('offline', updateOnline); };
  }, []);

  function navigate(next: Page) { if (next === 'terminal') setTerminalStarted(true); setPage(next); setDrawer(false); setPalette(false); setSleep(false); }
  function openConcept(id: string) { setSelected(id); navigate('wiki'); }
  const search = normalizeSearch(query.trim());
  const matchingPages = pages.filter((item) => normalizeSearch(item.label).includes(search));
  const sleepAction = 'Toggle Sanctuary Mode';
  const showSleepAction = normalizeSearch(`${sleepAction} alt s`).includes(search);
  const matchingConcepts = palette ? wikiConcepts.filter((concept) =>
      normalizeSearch(`${concept.label} ${concept.description}`).includes(search)).slice(0, 20) : [];
  const results = [
    ...matchingPages.map((item) => ({ key: `view:${item.id}`, label: item.label, category: 'View', run: () => navigate(item.id) })),
    ...(showSleepAction ? [{ key: 'action:sleep', label: sleepAction, category: 'Action', run: () => { setSleep((value) => !value); setPalette(false); } }] : []),
    ...matchingConcepts.map((concept) => ({ key: `concept:${concept.id}`, label: concept.label, category: 'Concept', run: () => openConcept(concept.id) })),
  ];
  const selectedResult = Math.min(activeResult, Math.max(0, results.length - 1));

  return <PlaybackProvider concepts={wikiConcepts} onOpenConcept={openConcept} suspended={sleep}>
    <div className="min-h-screen bg-[#0B0D11] text-zinc-100 pb-28 pl-16">
    <nav className="icon-bar" aria-label="Main navigation">
      <button className="icon-bar-button" data-tooltip="Command Palette (Ctrl+K)" aria-label="Open Command Palette" onClick={() => { setQuery(''); setActiveResult(0); setPalette(true); }}><Command /></button>
      <div className="icon-bar-separator" role="separator" />
      {pages.map(({ id, label, icon: Icon }) => <button className="icon-bar-button" data-tooltip={label} key={id} aria-label={label} aria-current={page === id ? 'page' : undefined} onClick={() => navigate(id)}><Icon /></button>)}
      <button className="icon-bar-button" data-tooltip="Open menu" aria-label="Open menu" onClick={() => setDrawer(true)}><Menu /></button>
    </nav>
    <BrainsBar />
    {drawer && <div className="overlay" onClick={() => setDrawer(false)}>
      <aside className="drawer" aria-label="Menu" onClick={(event) => event.stopPropagation()}>
        <button aria-label="Close menu" onClick={() => setDrawer(false)}><X /></button>
        <h2 className="text-xl font-semibold">Kido</h2>
        {pages.map(({ id, label }) => <button className="drawer-link" key={id} onClick={() => navigate(id)}>{label}</button>)}
        <p>Ctrl+K · Command Palette<br />Alt+S · Sanctuary Mode<br />Esc · Close</p>
        <div>
          <p>Offline battery · {online ? 'online' : 'offline'}</p>
          {battery ? <>
            <progress className="w-full accent-sky-400" aria-label="Battery level" max={100} value={Math.round(battery.level * 100)} />
            <p className="text-sm">{Math.round(battery.level * 100)}% · {battery.charging ? 'charging' : Number.isFinite(battery.seconds) ? `about ${Math.floor(battery.seconds / 3600)} hr ${Math.floor(battery.seconds % 3600 / 60)} min` : 'time remaining unknown'}</p>
          </> : <p className="text-sm text-zinc-400">Battery information is unavailable in this browser.</p>}
        </div>
      </aside>
    </div>}
    {palette && <div className="overlay palette-overlay" onClick={() => setPalette(false)}>
      <div className="palette" role="dialog" aria-modal="true" aria-label="Command Palette" onClick={(event) => event.stopPropagation()} onKeyDown={(event) => {
        const inInput = event.target instanceof HTMLInputElement;
        const next = event.key === 'ArrowDown' || (!inInput && event.key === 'j');
        const previous = event.key === 'ArrowUp' || (!inInput && event.key === 'k');
        if ((next || previous) && results.length) {
          event.preventDefault();
          const index = (selectedResult + (next ? 1 : -1) + results.length) % results.length;
          setActiveResult(index);
          document.getElementById(`palette-result-${index}`)?.scrollIntoView({ block: 'nearest' });
          if (!inInput) document.getElementById(`palette-result-${index}`)?.focus();
        } else if (event.key === 'Enter' && inInput && results[selectedResult]) {
          event.preventDefault();
          results[selectedResult].run();
        }
      }}>
        <input autoFocus className="wiki-input" role="combobox" aria-label="Search commands" aria-expanded="true" aria-controls="palette-results" aria-activedescendant={results.length ? `palette-result-${selectedResult}` : undefined} value={query} onChange={(event) => { setQuery(event.target.value); setActiveResult(0); }} placeholder="Search views, concepts, or commands..." />
        <div id="palette-results" role="listbox" aria-label="Search results" className="max-h-96 overflow-auto">
          {results.map((result, index) => <button id={`palette-result-${index}`} role="option" aria-selected={selectedResult === index} className="palette-result" key={result.key} onFocus={() => setActiveResult(index)} onMouseEnter={() => setActiveResult(index)} onClick={result.run}><span>{result.label}</span><span className="palette-badge">{result.category}</span></button>)}
          {!results.length && <p className="p-3 text-sm text-zinc-400">No results found.</p>}
        </div>
        <p className="px-2 pt-2 text-xs text-zinc-500">↑ ↓ to navigate · j/k on results · Enter to open · Esc to close</p>
      </div>
    </div>}
    <main className="p-4 space-y-4">
      {sleep ? <div className="grid min-h-[65vh] place-items-center text-zinc-500">Sanctuary Mode · Press Alt+S to resume</div> : <>
        {page === 'dashboard' && <><LearnToday onOpenArticle={(article) => {
          const found = wikiConcepts.find((concept) => concept.label.toLocaleLowerCase() === article.topic.toLocaleLowerCase() || concept.label.toLocaleLowerCase() === article.title.toLocaleLowerCase());
          if (found) openConcept(found.id);
          else { setArticle(article); openConcept(`research:${article.id}`); }
        }} /><KnowledgeConstellation /></>}
        {page === 'wiki' && <>{notice && <p role="status" className="text-sm text-amber-300">{notice}</p>}<KnowledgeWiki data={article ? { ...data, concepts: [...data.concepts, { id: `research:${article.id}`, label: article.title, description: article.snippet, confidence: NaN, brain: article.brain ?? -1, origin: 'Récolté Web' }] } : data} selected={selected} onSelect={setSelected} seeds={seeds} /><EditionStudio /></>}
        {page === 'research' && <><ResearchTable /><ReadyProposalsTable /><ProposalsTable /><ReflectionsTable /><NightReviewTable onOpenMorningReport={() => navigate('morning')} /></>}
        {page === 'nocturne' && <NocturnePlaylists />}
        {page === 'exhalis' && <ExhalisPortal onBack={() => navigate('dashboard')} />}
        {page === 'system' && <><UsbManagerPage onBack={() => navigate('dashboard')} /><button className="wiki-button" onClick={() => navigate('image')}>Export QEMU Image</button></>}
        {page === 'morning' && <MorningReportPage onBack={() => navigate('research')} />}
        {page === 'image' && <KnowledgeImagePage onBack={() => navigate('system')} />}
      </>}
      {terminalStarted && <div hidden={page !== 'terminal' || sleep}><KlmTerminal /></div>}
    </main>
    <SanctuaryPlayerBar />
    <StatusBar />
    </div>
  </PlaybackProvider>;
}
