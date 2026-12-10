import { useEffect, useState } from 'react';

export interface KognitaraStatus {
  sanctuary: string;
  epoch: number;
  breaths: number;
  tides: number;
  season: string;
  conjunctions: number;
  usb_mounted: boolean;
  backup_ok: boolean;
  disk_full: boolean;
  next_research_ts?: number | null;
  next_backup_ts?: number | null;
}

type OrbColor = 'red' | 'green' | 'yellow' | 'orange' | 'blue' | 'purple';

const ORB_CLASSES: Record<OrbColor, string> = {
  red: 'bg-red-500 shadow-md shadow-red-500/60',
  green: 'bg-emerald-400 shadow-md shadow-emerald-400/60',
  yellow: 'bg-amber-400 shadow-md shadow-amber-400/60',
  orange: 'bg-orange-500 shadow-md shadow-orange-500/60',
  blue: 'bg-blue-500 shadow-md shadow-blue-500/60',
  purple: 'bg-purple-500 shadow-md shadow-purple-500/60',
};

interface StatusBarProps {
  apiBaseUrl?: string;
}

function formatClock(date: Date) {
  return date.toLocaleTimeString('en-US', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

function formatTimer(targetTs: number | null | undefined, nowMs: number) {
  if (!targetTs) return '—';
  const targetDate = new Date(targetTs * 1000);
  const timeStr = targetDate.toLocaleTimeString('en-US', {
    hour: '2-digit',
    minute: '2-digit',
  });
  const diffSec = Math.max(0, Math.floor((targetTs * 1000 - nowMs) / 1000));
  const mins = Math.floor(diffSec / 60);
  const secs = diffSec % 60;
  return `${timeStr} (${mins}m${String(secs).padStart(2, '0')}s)`;
}

export function StatusBar({ apiBaseUrl = 'http://127.0.0.1:7789' }: StatusBarProps) {
  const [status, setStatus] = useState<KognitaraStatus | null>(() => {
    const cached = localStorage.getItem('kog_last_status');
    return cached ? JSON.parse(cached) : null;
  });
  const [apiOk, setApiOk] = useState<boolean>(true);
  const [online, setOnline] = useState<boolean>(navigator.onLine);
  const [now, setNow] = useState<Date>(() => new Date());

  useEffect(() => {
    const clockTimer = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(clockTimer);
  }, []);

  useEffect(() => {
    const handleOnline = () => setOnline(true);
    const handleOffline = () => setOnline(false);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  useEffect(() => {
    let active = true;

    async function pollStatus() {
      try {
        const res = await fetch(`${apiBaseUrl}/status`);
        if (!res.ok) throw new Error('API error');
        const data: KognitaraStatus = await res.json();
        if (active) {
          setStatus(data);
          setApiOk(true);
          localStorage.setItem('kog_last_status', JSON.stringify(data));
        }
      } catch {
        if (active) setApiOk(false);
      }
    }

    pollStatus();
    const timer = setInterval(pollStatus, 5000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [apiBaseUrl]);

  function resolveColor(): OrbColor {
    if (!apiOk) return 'blue';
    if (!status || !status.usb_mounted) return 'red';
    if (status.disk_full) return 'purple';
    if (!status.backup_ok) return 'yellow';
    if (!online) return 'orange';
    return 'green';
  }

  const orbColor = resolveColor();
  const nowMs = now.getTime();

  return (
    <footer className="fixed bottom-0 left-0 right-0 z-30 h-10 px-4 sm:px-6 bg-[#12151C] border-t border-zinc-800/80 flex items-center justify-between text-xs text-zinc-300 select-none gap-2">
      <div className="font-serif font-semibold tracking-wide text-zinc-100 shrink-0">
        {status?.sanctuary ?? '—'}
      </div>

      <div className="flex items-center gap-2.5 text-zinc-400 font-mono text-[11px] overflow-x-auto whitespace-nowrap">
        <span>Epoch {status?.epoch ?? '—'}</span>
        <span className="text-zinc-700">·</span>
        <span>Breath #{status?.breaths ?? '—'}</span>
        <span className="text-zinc-700">·</span>
        <span>Tide #{status?.tides ?? '—'}</span>
        <span className="text-zinc-700">|</span>
        <span className="text-sky-300/90">
          Research: {formatTimer(status?.next_research_ts, nowMs)}
        </span>
        <span className="text-zinc-700">·</span>
        <span className="text-amber-300/90">
          USB Backup: {formatTimer(status?.next_backup_ts, nowMs)}
        </span>
      </div>

      <div className="flex items-center gap-3 shrink-0">
        <span className="font-mono text-[11px] text-zinc-300">
          {formatClock(now)}
        </span>
        <span
          className={`inline-block w-3 h-3 rounded-full transition-colors duration-300 ${ORB_CLASSES[orbColor]}`}
        />
      </div>
    </footer>
  );
}
