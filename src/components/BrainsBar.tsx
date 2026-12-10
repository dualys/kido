import { useEffect, useState } from 'react';
import { MusicPlayer } from './MusicPlayer';

export interface BrainInfo {
  id: number;
  phase: string;
  concepts_count: number;
  edges_count: number;
  cognitive_tension: number;
}

interface HeaderStatus {
  epoch?: number;
  season?: string;
  brains?: BrainInfo[];
}

const seasonNames: Record<string, string> = { printemps: 'Spring', été: 'Summer', automne: 'Autumn', hiver: 'Winter' };

export function BrainsBar() {
  const [status, setStatus] = useState<HeaderStatus>({});
  const [brains, setBrains] = useState<BrainInfo[]>([]);
  const [offline, setOffline] = useState(false);

  useEffect(() => {
    let active = true;
    async function poll() {
      try {
        const response = await fetch('/api/status');
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const value: HeaderStatus = await response.json();
        if (!active) return;
        setStatus(value);
        setOffline(false);
        if (Array.isArray(value.brains)) setBrains(value.brains);
        else {
          const brainResponse = await fetch('/api/brains');
          if (!brainResponse.ok) throw new Error(`HTTP ${brainResponse.status}`);
          const result: BrainInfo[] = await brainResponse.json();
          if (active && Array.isArray(result)) setBrains(result);
        }
      } catch {
        if (active) setOffline(true);
      }
    }
    void poll();
    const timer = setInterval(poll, 5000);
    return () => { active = false; clearInterval(timer); };
  }, []);

  return <header className="pulsar-header">
    <span>Epoch {status.epoch ?? '—'}</span><span>Season: {status.season ? (seasonNames[status.season.toLocaleLowerCase()] ?? status.season) : '—'}</span>
    <div className="flex flex-wrap gap-3" aria-label="Status of eight brains">
      {Array.from({ length: 8 }, (_, id) => {
        const phase = brains.find((brain) => brain.id === id)?.phase ?? 'Unknown';
        const color = /awake|active/i.test(phase) ? 'awake' : /dream|sleep|crystallization/i.test(phase) ? 'dream' : /drows/i.test(phase) ? 'drowsy' : '';
        return <span key={id} title={`Brain ${id}: ${phase}${offline ? ' (last known)' : ''}`} className="flex items-center gap-1 text-xs"><i className={`pulsar ${color}`} />{id.toString(2).padStart(3, '0')}</span>;
      })}
    </div>
    <MusicPlayer season={status.season} activeBrains={brains.filter((brain) => /awake|active/i.test(brain.phase)).length} />
    {offline && <span className="text-amber-400 text-xs">API offline</span>}
  </header>;
}
