import { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  ArrowLeft,
  Compass,
  Maximize2,
  Minimize2,
  Network,
  RotateCcw,
  Search,
  Sparkles,
  X,
} from 'lucide-react';
import { API_BASE_URL } from '../config';
import { isNoiseLabel, normalizeSearch } from './text';

interface RawConcept {
  id: string;
  label: string;
  description: string;
  confidence: number;
  brain: number;
}

interface RawEdge {
  from: string;
  to: string;
  relation: string;
  weight: number;
}

interface MergedConcept {
  id: string;
  label: string;
  description: string;
  confidence: number;
  brains: number[];
  degree: number;
}

interface NeighborLink {
  concept: MergedConcept;
  relation: string;
  weight: number;
  direction: 'out' | 'in';
}

interface KnowledgeConstellationProps {
  apiBaseUrl?: string;
}

const FOUNDATIONAL_SEEDS = ['family', 'sovereignty', 'water', 'tree', 'learning', 'aide', 'help'];

function getRelationColor(relation: string) {
  if (relation.includes('Family')) return { stroke: '#34D399', text: 'text-emerald-300', dot: 'bg-emerald-400' };
  if (relation.includes('Opposes') || relation.includes('Contradicts'))
    return { stroke: '#F87171', text: 'text-red-300', dot: 'bg-red-400' };
  if (relation.includes('GrowsFrom') || relation.includes('Child'))
    return { stroke: '#38BDF8', text: 'text-sky-300', dot: 'bg-sky-400' };
  return { stroke: '#A78BFA', text: 'text-violet-300', dot: 'bg-violet-400' };
}

export function KnowledgeConstellation({
  apiBaseUrl = API_BASE_URL,
}: KnowledgeConstellationProps) {
  const [rawConcepts, setRawConcepts] = useState<RawConcept[]>(() => {
    const cached = localStorage.getItem('kog_tree_concepts');
    return cached ? JSON.parse(cached) : [];
  });
  const [rawEdges, setRawEdges] = useState<RawEdge[]>(() => {
    const cached = localStorage.getItem('kog_tree_edges');
    return cached ? JSON.parse(cached) : [];
  });
  const [activeId, setActiveId] = useState<string>('family');
  const [history, setHistory] = useState<string[]>([]);
  const [query, setQuery] = useState('');
  const [inspectorOpen, setInspectorOpen] = useState(true);
  const [expanded, setExpanded] = useState(false);
  const [brainFilter, setBrainFilter] = useState('all');

  useEffect(() => {
    const handleKey = (event: KeyboardEvent) => {
      const target = event.target;
      const editing = target instanceof HTMLElement && (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName));
      if (event.defaultPrevented || document.querySelector('[role="dialog"][aria-modal="true"]')) return;
      if (event.key === 'Escape' && expanded) {
        event.preventDefault();
        setExpanded(false);
        setBrainFilter('all');
      } else if (!editing && !event.ctrlKey && !event.metaKey && !event.altKey && event.key.toLowerCase() === 'f') {
        event.preventDefault();
        if (expanded) setBrainFilter('all');
        setExpanded((value) => !value);
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [expanded]);

  useEffect(() => {
    if (!expanded) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = previous; };
  }, [expanded]);

  useEffect(() => {
    let active = true;
    async function fetchTree() {
      try {
        const res = await fetch(`${apiBaseUrl}/tree`);
        if (!res.ok) return;
        const data = await res.json();
        if (active && Array.isArray(data.concepts)) {
          setRawConcepts(data.concepts);
          setRawEdges(data.edges ?? []);
          localStorage.setItem('kog_tree_concepts', JSON.stringify(data.concepts));
          localStorage.setItem('kog_tree_edges', JSON.stringify(data.edges ?? []));
        }
      } catch {
        // Offline: keep cached tree
      }
    }
    fetchTree();
    return () => {
      active = false;
    };
  }, [apiBaseUrl]);

  // Fusionne les concepts partagés par l'essaim des 8 cerveaux
  const { conceptMap, allConcepts, adjacency } = useMemo(() => {
    const map = new Map<string, MergedConcept>();
    for (const c of rawConcepts) {
      const existing = map.get(c.id);
      if (!existing) {
        map.set(c.id, {
          id: c.id,
          label: c.label,
          description: c.description,
          confidence: c.confidence,
          brains: [c.brain],
          degree: 0,
        });
      } else {
        if (!existing.brains.includes(c.brain)) existing.brains.push(c.brain);
        if (c.description.length > existing.description.length) {
          existing.description = c.description;
        }
        existing.confidence = Math.max(existing.confidence, c.confidence);
      }
    }

    const adj = new Map<string, Map<string, { relation: string; weight: number; direction: 'out' | 'in' }>>();

    for (const e of rawEdges) {
      if (e.from === e.to || !map.has(e.from) || !map.has(e.to)) continue;

      if (!adj.has(e.from)) adj.set(e.from, new Map());
      if (!adj.has(e.to)) adj.set(e.to, new Map());

      const existingOut = adj.get(e.from)!.get(e.to);
      if (!existingOut || e.weight > existingOut.weight) {
        adj.get(e.from)!.set(e.to, { relation: e.relation, weight: e.weight, direction: 'out' });
      }

      const existingIn = adj.get(e.to)!.get(e.from);
      if (!existingIn || e.weight > existingIn.weight) {
        adj.get(e.to)!.set(e.from, { relation: e.relation, weight: e.weight, direction: 'in' });
      }
    }

    for (const [id, links] of adj.entries()) {
      const node = map.get(id);
      if (node) node.degree = links.size;
    }

    const sorted = Array.from(map.values()).sort((a, b) => b.degree - a.degree);
    return { conceptMap: map, allConcepts: sorted, adjacency: adj };
  }, [rawConcepts, rawEdges]);

  // Sélectionne automatiquement un soleil fondateur valide au premier chargement
  const visibleConcepts = useMemo(() => brainFilter === 'all' ? allConcepts :
    allConcepts.filter((concept) => concept.brains.includes(Number(brainFilter))), [allConcepts, brainFilter]);
  const currentConcept = useMemo(() => {
    const active = conceptMap.get(activeId);
    if (active && visibleConcepts.includes(active)) return active;
    for (const seed of FOUNDATIONAL_SEEDS) {
      const concept = conceptMap.get(seed);
      if (concept && visibleConcepts.includes(concept)) return concept;
    }
    return visibleConcepts[0] ?? null;
  }, [conceptMap, activeId, visibleConcepts]);

  // Satellites en orbite autour du concept actif (max 14 pour la clarté visuelle)
  const satellites: NeighborLink[] = useMemo(() => {
    if (!currentConcept) return [];
    const links = adjacency.get(currentConcept.id);
    if (!links) return [];

    const list: NeighborLink[] = [];
    for (const [targetId, meta] of links.entries()) {
      const target = conceptMap.get(targetId);
      if (target && visibleConcepts.includes(target)) {
        list.push({
          concept: target,
          relation: meta.relation,
          weight: meta.weight,
          direction: meta.direction,
        });
      }
    }
    return list.sort((a, b) => b.weight - a.weight).slice(0, 14);
  }, [currentConcept, adjacency, conceptMap, visibleConcepts]);

  // Recherche instantanée parmi tous les concepts
  const searchResults = useMemo(() => {
    const q = normalizeSearch(query.trim());
    if (!q) return [];
    return visibleConcepts
      .filter(
        (c) =>
          !isNoiseLabel(c.label) && (
          normalizeSearch(c.label).includes(q) ||
          normalizeSearch(c.id).includes(q) ||
          normalizeSearch(c.description).includes(q))
      )
      .slice(0, 12);
  }, [visibleConcepts, query]);

  const navigateTo = (id: string) => {
    if (currentConcept && currentConcept.id !== id) {
      setHistory((prev) => [...prev.slice(-9), currentConcept.id]);
    }
    setActiveId(id);
    setQuery('');
    setInspectorOpen(true);
  };

  const navigateBack = () => {
    if (history.length === 0) return;
    const prev = history[history.length - 1];
    setHistory((h) => h.slice(0, -1));
    setActiveId(prev);
  };

  return (
    <section aria-label="Knowledge Constellation" className={expanded ? 'constellation-fullscreen fixed inset-0 z-50 w-screen h-screen bg-[#090B0E]' : 'bg-[#12151C] border border-zinc-800/80 rounded-lg overflow-hidden shadow-xl'}>
      {/* Barre supérieure : Titre + Soleils rapides + Recherche */}
      <div className={expanded ? 'constellation-hud' : 'px-4 py-3 bg-[#161A23] border-b border-zinc-800/80 flex flex-col lg:flex-row lg:items-center justify-between gap-3'}>
        <div className="flex flex-wrap items-center gap-2.5">
          <Network className="w-4 h-4 text-violet-400" />
          <h2 className="font-serif text-base font-semibold text-zinc-100">
            Knowledge Constellation
          </h2>
          {!expanded && <span className="text-xs font-mono px-2 py-0.5 rounded bg-zinc-900 border border-zinc-800 text-zinc-400">
            {allConcepts.length} stars · {rawEdges.length} filaments
          </span>}
          {/* Accès rapide aux Soleils fondateurs */}
          {!expanded && <div className="hidden sm:flex items-center gap-1 ml-2">
            {FOUNDATIONAL_SEEDS.filter((s) => visibleConcepts.some((concept) => concept.id === s))
              .slice(0, 5)
              .map((seed) => {
                const isSelected = currentConcept?.id === seed;
                return (
                  <button
                    key={seed}
                    type="button"
                    onClick={() => navigateTo(seed)}
                    className={
                      'relative px-2.5 py-1 rounded-full text-[11px] font-mono transition-colors cursor-pointer ' +
                      (isSelected
                        ? 'text-violet-200'
                        : 'text-zinc-400 hover:text-zinc-200 bg-zinc-900/60')
                    }
                  >
                    {isSelected && (
                      <motion.span
                        layoutId="constellation-seed-pill"
                        transition={{ type: 'spring', stiffness: 380, damping: 30 }}
                        className="absolute inset-0 rounded-full bg-violet-950/80 border border-violet-700/70 -z-0"
                      />
                    )}
                    <span className="relative z-10">{conceptMap.get(seed)?.label}</span>
                  </button>
                );
              })}
          </div>}
        </div>

        {/* Barre de recherche avec menu flottant animé */}
         {/* Barre de recherche + Bouton agrandir */}
        <div className="flex items-center gap-2 w-full lg:w-auto">
          <div className="relative flex-1 lg:w-80">
            <Search className="w-3.5 h-3.5 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              aria-label="Search constellation"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Jump to any concept in the Tree..."
              className="w-full bg-[#0B0D11] border border-zinc-800 rounded-md pl-8 pr-3 py-1.5 text-xs text-zinc-200 placeholder-zinc-500 focus:outline-none focus:border-violet-500/60"
            />
          <AnimatePresence>
            {searchResults.length > 0 && (
              <motion.div
                initial={{ opacity: 0, y: -6, scale: 0.98 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: -6, scale: 0.98 }}
                transition={{ duration: 0.16 }}
                className="absolute right-0 left-0 mt-1.5 bg-[#12151C] border border-zinc-700/90 rounded-lg shadow-2xl z-30 max-h-72 overflow-y-auto divide-y divide-zinc-800/70"
              >
                {searchResults.map((res) => (
                  <button
                    key={res.id}
                    type="button"
                    onClick={() => navigateTo(res.id)}
                    className="w-full px-3 py-2 text-left hover:bg-zinc-800/60 transition-colors flex items-center justify-between gap-2 cursor-pointer"
                  >
                    <div className="truncate">
                      <div className="text-xs font-medium text-zinc-100 truncate">
                        {res.label}
                      </div>
                      <div className="text-[11px] text-zinc-500 truncate">
                        {res.description}
                      </div>
                    </div>
                    <span className="text-[10px] font-mono text-violet-300 shrink-0">
                      {res.degree} links
                    </span>
                  </button>
                ))}
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      
          {expanded && <select aria-label="Filter constellation by brain" value={brainFilter} onChange={(event) => { setBrainFilter(event.target.value); setQuery(''); }}>
            <option value="all">All brains</option>
            {Array.from({ length: 8 }, (_, id) => <option key={id} value={id}>Brain {id.toString(2).padStart(3, '0')}</option>)}
          </select>}
          <button
            type="button"
            onClick={() => { setQuery(''); setBrainFilter('all'); setHistory([]); setActiveId('family'); setInspectorOpen(true); }}
            className="inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs bg-[#0B0D11] text-zinc-300 border border-zinc-800 hover:border-zinc-600 transition-colors cursor-pointer shrink-0"
            title="Reset the constellation view"
          >
            <RotateCcw className="w-3.5 h-3.5" /> Reset
          </button>
          <button
            type="button"
            onClick={() => { setExpanded((v) => !v); if (expanded) setBrainFilter('all'); }}
            className="inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs bg-[#0B0D11] text-zinc-300 border border-zinc-800 hover:border-zinc-600 transition-colors cursor-pointer shrink-0"
            aria-label={expanded ? 'Exit Full Screen' : 'Full Screen'}
            title={expanded ? 'Exit Full Screen (Esc)' : 'Full Screen (F)'}
          >
            {expanded ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
            Full Screen
          </button>
       </div>
       </div>

      {/* Espace Orbital + Tiroir d'inspection */}
           <div

        className={
          'grid grid-cols-1 lg:grid-cols-12 bg-[#090B0E] transition-all duration-200 ' +
          (expanded ? 'h-full' : 'min-h-[540px]')
        }
      >
        {/* Planétarium interactif */}
        <div className={(expanded ? 'lg:col-span-12 ' : 'lg:col-span-8 min-h-[460px] ') + 'relative overflow-hidden flex items-center justify-center p-6'}>
          <div
            className="pointer-events-none absolute inset-0 opacity-40"
            style={{
              background:
                'radial-gradient(circle at 50% 50%, rgba(139, 92, 246, 0.16) 0%, rgba(14, 165, 233, 0.06) 38%, transparent 70%)',
            }}
          />

          <div className="pointer-events-none absolute w-[260px] h-[260px] sm:w-[340px] sm:h-[340px] rounded-full border border-zinc-800/60 border-dashed" />
          <div className="pointer-events-none absolute w-[380px] h-[380px] sm:w-[460px] sm:h-[460px] rounded-full border border-zinc-900/80" />

          <div className="absolute top-3 left-3 z-20 flex items-center gap-2">
            {history.length > 0 && (
              <motion.button
                initial={{ opacity: 0, x: -8 }}
                animate={{ opacity: 1, x: 0 }}
                type="button"
                onClick={navigateBack}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs bg-[#12151C]/90 text-zinc-200 border border-zinc-800 hover:border-zinc-600 backdrop-blur-xs cursor-pointer"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                Back
              </motion.button>
            )}
            <span className="text-[11px] font-mono text-zinc-500 flex items-center gap-1">
              <Compass className="w-3.5 h-3.5 text-violet-400/80" />
              {satellites.length} orbital neighbors
            </span>
          </div>

          {!currentConcept ? (
            <div className="text-xs text-zinc-500 font-mono">
              Waiting for Knowledge Tree data...
            </div>
          ) : (
            <AnimatePresence mode="wait">
              <motion.div
                key={currentConcept.id}
                initial={{ opacity: 0, scale: 0.92 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 1.06 }}
                transition={{ duration: 0.28, ease: 'easeOut' }}
                className="relative w-full h-full flex items-center justify-center"
              >
                <svg
                  className="pointer-events-none absolute inset-0 w-full h-full"
                  viewBox="-250 -250 500 500"
                >
                  {satellites.map((sat, i) => {
                    const total = satellites.length;
                    const angle = (i / total) * Math.PI * 2 - Math.PI / 2;
                    const radius = i % 2 === 0 ? 175 : 145;
                    const x = Math.cos(angle) * radius;
                    const y = Math.sin(angle) * radius;
                    const color = getRelationColor(sat.relation);

                    return (
                      <motion.line
                        key={sat.concept.id}
                        x1={0}
                        y1={0}
                        x2={x}
                        y2={y}
                        stroke={color.stroke}
                        strokeOpacity={0.35}
                        strokeWidth={Math.max(1, sat.weight * 2)}
                        initial={{ pathLength: 0, opacity: 0 }}
                        animate={{ pathLength: 1, opacity: 1 }}
                        transition={{
                          duration: 0.45,
                          delay: i * 0.03,
                          ease: 'easeOut',
                        }}
                      />
                    );
                  })}
                </svg>

                {satellites.map((sat, i) => {
                  const total = satellites.length;
                  const angle = (i / total) * Math.PI * 2 - Math.PI / 2;
                  const radiusPct = i % 2 === 0 ? 37 : 29;
                  const leftPct = 50 + Math.cos(angle) * radiusPct;
                  const topPct = 50 + Math.sin(angle) * radiusPct;
                  const style = getRelationColor(sat.relation);

                  return (
                    <motion.button
                      key={sat.concept.id}
                      type="button"
                      onClick={() => navigateTo(sat.concept.id)}
                      initial={{ opacity: 0, scale: 0.4 }}
                      animate={{ opacity: 1, scale: 1 }}
                      whileHover={{ scale: 1.12, zIndex: 25 }}
                      whileTap={{ scale: 0.96 }}
                      transition={{
                        type: 'spring',
                        stiffness: 320,
                        damping: 22,
                        delay: i * 0.035,
                      }}
                      style={{
                        left: leftPct + '%',
                        top: topPct + '%',
                        transform: 'translate(-50%, -50%)',
                      }}
                      className="absolute z-10 group px-2.5 py-1.5 rounded-full bg-[#12151C]/95 border border-zinc-800 hover:border-violet-400/70 shadow-lg backdrop-blur-xs flex items-center gap-1.5 max-w-[140px] cursor-pointer"
                      title={sat.concept.label + ' (' + sat.relation + ')'}
                    >
                      <span className={'w-2 h-2 rounded-full shrink-0 ' + style.dot} />
                      <span className="text-[11px] font-medium text-zinc-200 group-hover:text-white truncate">
                        {sat.concept.label}
                      </span>
                    </motion.button>
                  );
                })}
                              <motion.button
                  type="button"
                  onClick={() => setInspectorOpen(true)}
                  animate={{
                    boxShadow: [
                      '0 0 25px rgba(139, 92, 246, 0.25)',
                      '0 0 45px rgba(139, 92, 246, 0.45)',
                      '0 0 25px rgba(139, 92, 246, 0.25)',
                    ],
                  }}
                  transition={{ duration: 4, repeat: Infinity, ease: 'easeInOut' }}
                  className="relative z-20 w-32 h-32 sm:w-36 sm:h-36 rounded-full bg-gradient-to-b from-[#1D1B2E] to-[#11131C] border-2 border-violet-400/70 flex flex-col items-center justify-center p-3 text-center cursor-pointer"
                >
                  <Sparkles className="w-4 h-4 text-violet-300 mb-1" />
                  <span className="font-serif font-semibold text-sm text-white line-clamp-2 leading-tight">
                    {currentConcept.label}
                  </span>
                  <span className="text-[10px] font-mono text-violet-300/80 mt-1">
                    {Math.round(currentConcept.confidence * 100)}% conf.
                  </span>
                </motion.button>
              </motion.div>
            </AnimatePresence>
          )}
        </div>

        {/* Panneau latéral d'inspection éditorial */}
        {!expanded && <div className="lg:col-span-4 border-t lg:border-t-0 lg:border-l border-zinc-800/80 bg-[#12151C] p-5 flex flex-col justify-between">
          {currentConcept && inspectorOpen ? (
            <motion.div
              key={'inspector-' + currentConcept.id}
              initial={{ opacity: 0, x: 12 }}
              animate={{ opacity: 1, x: 0 }}
              transition={{ duration: 0.22 }}
              className="space-y-4"
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="text-[11px] font-mono text-violet-400">
                    #{currentConcept.id}
                  </div>
                  <h3 className="font-serif text-xl font-semibold text-zinc-100 mt-0.5">
                    {currentConcept.label}
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setInspectorOpen(false)}
                  className="lg:hidden p-1 text-zinc-500 hover:text-zinc-300"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="grid grid-cols-3 gap-2">
                <div className="bg-[#0B0D11] border border-zinc-800/80 rounded p-2">
                  <div className="text-[10px] font-mono text-zinc-500">Confidence</div>
                  <div className="text-xs font-mono font-semibold text-emerald-300 mt-0.5">
                    {Math.round(currentConcept.confidence * 100)}%
                  </div>
                </div>
                <div className="bg-[#0B0D11] border border-zinc-800/80 rounded p-2">
                  <div className="text-[10px] font-mono text-zinc-500">Connections</div>
                  <div className="text-xs font-mono font-semibold text-sky-300 mt-0.5">
                    {currentConcept.degree}
                  </div>
                </div>
                <div className="bg-[#0B0D11] border border-zinc-800/80 rounded p-2">
                  <div className="text-[10px] font-mono text-zinc-500">Swarm</div>
                  <div className="text-xs font-mono font-semibold text-zinc-200 mt-0.5">
                    {currentConcept.brains.length}/8 brains
                  </div>
                </div>
              </div>
              <div className="space-y-1.5">
                <div className="text-[11px] font-mono text-zinc-400">
                  Essence & Family Teachings
                </div>
                <div className="bg-[#0B0D11] border border-zinc-800/80 rounded-md p-3 text-xs text-zinc-300 leading-relaxed max-h-48 overflow-y-auto whitespace-pre-line">
                  {currentConcept.description || 'No description recorded yet.'}
                </div>
              </div>
              {satellites.length > 0 && (
                <div className="space-y-1.5">
                  <div className="text-[11px] font-mono text-zinc-400">
                    Connected Concepts
                  </div>
                  <div className="flex flex-wrap gap-1.5 max-h-32 overflow-y-auto">
                    {satellites.map((sat) => {
                      const style = getRelationColor(sat.relation);
                      return (
                        <button
                          key={sat.concept.id}
                          type="button"
                          onClick={() => navigateTo(sat.concept.id)}
                          className="inline-flex items-center gap-1.5 px-2 py-1 rounded text-[11px] bg-[#0B0D11] border border-zinc-800 hover:border-zinc-600 text-zinc-300 transition-colors cursor-pointer"
                        >
                          <span className={'w-1.5 h-1.5 rounded-full ' + style.dot} />
                          <span>{sat.concept.label}</span>
                          <span className={'text-[10px] font-mono ' + style.text}>
                            ({sat.relation})
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </motion.div>
          ) : (
            <div className="text-xs text-zinc-500 my-auto text-center">
              Click any star in the constellation to inspect its essence.
            </div>
          )}

          <div className="pt-4 mt-4 border-t border-zinc-800/70 flex flex-wrap items-center gap-3 text-[10px] font-mono text-zinc-400">
            <span className="inline-flex items-center gap-1">
              <span className="w-2 h-2 rounded-full bg-emerald-400" /> Family
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="w-2 h-2 rounded-full bg-sky-400" /> Growth
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="w-2 h-2 rounded-full bg-violet-400" /> Semantic
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="w-2 h-2 rounded-full bg-red-400" /> Tension
            </span>
          </div>
        </div>}
      </div>
    </section>
  );
}
