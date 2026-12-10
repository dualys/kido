import { useEffect, useMemo, useState } from 'react';
import { BookOpen, Boxes, HardDrive, LayoutDashboard, Menu, Search, TerminalSquare, X } from 'lucide-react';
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
import { useSeeds } from './components/useSeeds';
import { useBattery } from './components/useBattery';

type Page = 'dashboard' | 'wiki' | 'research' | 'terminal' | 'exhalis' | 'system' | 'morning' | 'image';
const pages = [
  { id: 'dashboard', label: 'Sanctuaire & Constellation', icon: LayoutDashboard },
  { id: 'wiki', label: 'Arche du Savoir', icon: BookOpen },
  { id: 'research', label: 'Recherche & Réflexions', icon: Search },
  { id: 'terminal', label: 'Terminal klm & Cycles', icon: TerminalSquare },
  { id: 'exhalis', label: 'Portail des Exhalis', icon: Boxes },
  { id: 'system', label: 'Système, USB & Images', icon: HardDrive },
] as const;

export default function App() {
  const [page, setPage] = useState<Page>('dashboard');
  const [terminalStarted, setTerminalStarted] = useState(false);
  const [drawer, setDrawer] = useState(false);
  const [palette, setPalette] = useState(false);
  const [query, setQuery] = useState('');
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
      if (event.ctrlKey && event.key.toLowerCase() === 'k') { event.preventDefault(); setPalette((value) => !value); setQuery(''); }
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
  const search = query.trim().toLocaleLowerCase();
  const matchingPages = pages.filter((item) => item.label.toLocaleLowerCase().includes(search));
  const sleepAction = `${sleep ? 'Quitter' : 'Activer'} le mode veille`;
  const showSleepAction = `${sleepAction} alt s`.toLocaleLowerCase().includes(search);
  const matchingConcepts = useMemo(() => {
    if (!palette) return [];
    return wikiConcepts.filter((concept) =>
      `${concept.label} ${concept.description}`.toLocaleLowerCase().includes(search)).slice(0, 20);
  }, [wikiConcepts, search, palette]);

  return <div className="min-h-screen bg-[#0B0D11] text-zinc-100 pb-14 pl-16">
    <nav className="icon-bar" aria-label="Navigation principale">
      <button aria-label="Ouvrir le menu" title="Menu" onClick={() => setDrawer(true)}><Menu /></button>
      {pages.map(({ id, label, icon: Icon }) => <button key={id} title={label} aria-label={label} aria-current={page === id ? 'page' : undefined} onClick={() => navigate(id)}><Icon /></button>)}
      <button aria-label="Palette de commandes" title="Palette (Ctrl+K)" onClick={() => { setQuery(''); setPalette(true); }}><Search /></button>
    </nav>
    <BrainsBar />
    {drawer && <div className="overlay" onClick={() => setDrawer(false)}>
      <aside className="drawer" aria-label="Menu" onClick={(event) => event.stopPropagation()}>
        <button aria-label="Fermer le menu" onClick={() => setDrawer(false)}><X /></button>
        <h2 className="text-xl font-semibold">Kido</h2>
        {pages.map(({ id, label }) => <button className="drawer-link" key={id} onClick={() => navigate(id)}>{label}</button>)}
        <p>Ctrl+K · Palette<br />Alt+S · Veille<br />Échap · Fermer</p>
        <div>
          <p>Autonomie hors ligne · {online ? 'réseau présent' : 'hors ligne'}</p>
          {battery ? <>
            <progress className="w-full accent-sky-400" aria-label="Niveau de batterie" max={100} value={Math.round(battery.level * 100)} />
            <p className="text-sm">{Math.round(battery.level * 100)} % · {battery.charging ? 'en charge' : Number.isFinite(battery.seconds) ? `environ ${Math.floor(battery.seconds / 3600)} h ${Math.floor(battery.seconds % 3600 / 60)} min` : 'durée inconnue'}</p>
          </> : <p className="text-sm text-zinc-400">Batterie indisponible dans ce navigateur.</p>}
        </div>
      </aside>
    </div>}
    {palette && <div className="overlay palette-overlay" onClick={() => setPalette(false)}>
      <div className="palette" role="dialog" aria-modal="true" aria-label="Palette de commandes" onClick={(event) => event.stopPropagation()}>
        <input autoFocus className="wiki-input" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Rechercher une vue ou un concept…" onKeyDown={(event) => {
          if (event.key === 'Enter') {
            if (matchingPages[0]) navigate(matchingPages[0].id);
            else if (showSleepAction) { setSleep((value) => !value); setPalette(false); }
            else if (matchingConcepts[0]) openConcept(matchingConcepts[0].id);
          }
        }} />
        <div className="max-h-96 overflow-auto">
          {matchingPages.map((item) => <button className="drawer-link" key={item.id} onClick={() => navigate(item.id)}>{item.label}</button>)}
          {showSleepAction && <button className="drawer-link" onClick={() => { setSleep((value) => !value); setPalette(false); }}>{sleepAction} · Alt+S</button>}
          {matchingConcepts.map((concept) => <button className="drawer-link" key={concept.id} onClick={() => openConcept(concept.id)}>{concept.label}</button>)}
          {!matchingPages.length && !matchingConcepts.length && !showSleepAction && <p>Aucun résultat.</p>}
        </div>
      </div>
    </div>}
    <main className="p-4 space-y-4">
      {sleep ? <div className="grid min-h-[65vh] place-items-center text-zinc-500">Sanctuaire en veille · Alt+S pour reprendre</div> : <>
        {page === 'dashboard' && <><LearnToday onOpenArticle={(article) => {
          const found = wikiConcepts.find((concept) => concept.label.toLocaleLowerCase() === article.topic.toLocaleLowerCase() || concept.label.toLocaleLowerCase() === article.title.toLocaleLowerCase());
          if (found) openConcept(found.id);
          else { setArticle(article); openConcept(`research:${article.id}`); }
        }} /><KnowledgeConstellation /></>}
        {page === 'wiki' && <>{notice && <p role="status" className="text-sm text-amber-300">{notice}</p>}<KnowledgeWiki data={article ? { ...data, concepts: [...data.concepts, { id: `research:${article.id}`, label: article.title, description: article.snippet, confidence: NaN, brain: article.brain ?? -1, origin: 'Récolté Web' }] } : data} selected={selected} onSelect={setSelected} seeds={seeds} /><EditionStudio /></>}
        {page === 'research' && <><ResearchTable /><ReadyProposalsTable /><ProposalsTable /><ReflectionsTable /><NightReviewTable onOpenMorningReport={() => navigate('morning')} /></>}
        {page === 'exhalis' && <ExhalisPortal onBack={() => navigate('dashboard')} />}
        {page === 'system' && <><UsbManagerPage onBack={() => navigate('dashboard')} /><button className="wiki-button" onClick={() => navigate('image')}>Exporter une image QEMU</button></>}
        {page === 'morning' && <MorningReportPage onBack={() => navigate('research')} />}
        {page === 'image' && <KnowledgeImagePage onBack={() => navigate('system')} />}
      </>}
      {terminalStarted && <div hidden={page !== 'terminal' || sleep}><KlmTerminal /></div>}
    </main>
    <StatusBar />
  </div>;
}
