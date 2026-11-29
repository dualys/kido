import { useEffect, useState } from 'react';

export interface BrainInfo {
  id: number;
  phase: string;
  concepts_count: number;
  edges_count: number;
  cognitive_tension: number;
}

interface BrainsBarProps {
  apiBaseUrl?: string;
}

function getPhaseStyle(phase: string) {
  switch (phase) {
    case 'Awake':
    case 'Active':
      return {
        dot: 'bg-emerald-400 shadow-sm shadow-emerald-400/50',
        badge: 'text-emerald-300 bg-emerald-950/60 border-emerald-800/60',
      };
    case 'DrowsinessRamp':
      return {
        dot: 'bg-amber-400 shadow-sm shadow-amber-400/50',
        badge: 'text-amber-300 bg-amber-950/60 border-amber-800/60',
      };
    case 'DeepSleep':
    case 'Dreaming':
    case 'Crystallization':
      return {
        dot: 'bg-indigo-400 shadow-sm shadow-indigo-400/50',
        badge: 'text-indigo-300 bg-indigo-950/60 border-indigo-800/60',
      };
    default:
      return {
        dot: 'bg-zinc-500',
        badge: 'text-zinc-400 bg-zinc-900 border-zinc-800',
      };
  }
}

export function BrainsBar({ apiBaseUrl = 'http://127.0.0.1:7789' }: BrainsBarProps) {
  const [brains, setBrains] = useState<BrainInfo[]>(() => {
    const cached = localStorage.getItem('kog_last_brains');
    return cached ? JSON.parse(cached) : [];
  });

  useEffect(() => {
    let active = true;

    async function fetchBrains() {
      try {
        const res = await fetch(`${apiBaseUrl}/brains`);
        if (!res.ok) return;
        const data: BrainInfo[] = await res.json();
        if (active) {
          setBrains(data);
          localStorage.setItem('kog_last_brains', JSON.stringify(data));
        }
      } catch {
        // Offline: keep cached data
      }
    }

    fetchBrains();
    const timer = setInterval(fetchBrains, 5000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [apiBaseUrl]);

  const slots = Array.from({ length: 8 }, (_, index) => {
    const brain = brains.find((b) => b.id === index);
    return {
      index,
      displayNumber: index + 1,
      brain,
    };
  });

  return (
    <header className="w-full px-4 pt-4">
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-8 gap-2">
        {slots.map(({ index, displayNumber, brain }) => {
          const phase = brain?.phase ?? 'Offline';
          const style = getPhaseStyle(phase);
          const tensionPct = brain ? Math.min(100, Math.round(brain.cognitive_tension * 100)) : 0;

          return (
            <div
              key={index}
              className="bg-[#12151C] border border-zinc-800/80 rounded-lg px-3 py-2 flex flex-col justify-between gap-1.5"
            >
              <div className="flex items-center justify-between">
                <span className="font-serif font-semibold text-xs text-zinc-100">
                  Brain {displayNumber}
                </span>
                <span className={`w-2 h-2 rounded-full ${style.dot}`} />
              </div>

              <div className="truncate">
                <span
                  className={`inline-block text-[11px] px-1.5 py-0.5 rounded border font-medium truncate max-w-full ${style.badge}`}
                  title={phase}
                >
                  {phase}
                </span>
              </div>

              <div className="space-y-1">
                <div className="flex items-center justify-between text-[11px] text-zinc-400 font-mono">
                  <span>{brain ? `${brain.concepts_count} c.` : '—'}</span>
                  <span>{brain ? `${tensionPct}%` : ''}</span>
                </div>
                <div className="w-full h-1 bg-zinc-800 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-sky-400/80 transition-all duration-500"
                    style={{ width: `${tensionPct}%` }}
                  />
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </header>
  );
}
