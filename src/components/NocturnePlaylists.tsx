import { useEffect, useRef, useState } from 'react';
import { Disc3, Play } from 'lucide-react';
import { ProgramCover } from './ProgramCover';
import { usePlayback, type PlaylistTrack } from './playback';

function clock(seconds: number) {
  if (!Number.isFinite(seconds) || seconds <= 0) return '—';
  const whole = Math.floor(seconds);
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, '0')}`;
}

function Spectrum({ values, active }: { values: number[]; active: boolean }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const phase = useRef(0);
  useEffect(() => {
    const node = canvas.current;
    if (!node) return;
    let frame = 0;
    const draw = () => {
      const context = node.getContext('2d');
      if (!context) return;
      const width = node.clientWidth;
      const height = node.clientHeight;
      if (node.width !== width || node.height !== height) { node.width = width; node.height = height; }
      context.clearRect(0, 0, width, height);
      phase.current += 0.02;
      const gap = 10;
      const bar = (width - gap * 7) / 8;
      values.forEach((value, index) => {
        const idle = active ? 0 : 0.08 + Math.sin(phase.current + index) * 0.03;
        const level = Math.max(idle, value);
        const barHeight = Math.max(8, level * (height - 16));
        context.fillStyle = `hsla(${188 + index * 8}, 70%, ${58 + level * 20}%, 0.9)`;
        context.beginPath();
        context.roundRect(index * (bar + gap), height - barHeight - 6, bar, barHeight, 6);
        context.fill();
      });
      frame = window.requestAnimationFrame(draw);
    };
    frame = window.requestAnimationFrame(draw);
    return () => window.cancelAnimationFrame(frame);
  }, [active, values]);
  return <canvas ref={canvas} className="h-36 w-full" aria-hidden />;
}

export function NocturnePlaylists() {
  const playback = usePlayback();
  const [theme, setTheme] = useState('');
  const track = playback.track;
  const concepts = track?.conceptIds.map((id) => playback.concepts.find((concept) => concept.id === id)).filter((concept) => concept != null) ?? [];

  return <section className="space-y-4">
    <header className="rounded-lg border border-zinc-800 bg-[#12151C] p-4">
      <div className="mb-3 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-xl font-semibold"><Disc3 className="h-5 w-5 text-sky-300" /> Nocturne Playlists</h1>
          <p className="mt-1 max-w-2xl text-sm text-zinc-400">Programs composed by Kōgnitara from the local archive and the Knowledge Tree. Silence becomes an eight-voice counterpoint.</p>
        </div>
        <form className="flex flex-wrap gap-2" onSubmit={(event) => { event.preventDefault(); void playback.compose(theme.trim()); }}>
          <input className="rounded border border-zinc-700 bg-[#0B0D11] px-3 py-2 text-sm" value={theme} onChange={(event) => setTheme(event.target.value)} placeholder="Bach, Musashi, water…" aria-label="Theme to compose" />
          <button type="submit" className="cursor-pointer rounded bg-sky-900 px-3 py-2 text-sm text-sky-100 hover:bg-sky-800 disabled:opacity-50" disabled={playback.composeBusy}>{playback.composeBusy ? 'Composing…' : 'Compose Nocturne Program'}</button>
        </form>
      </div>
      {playback.notice && <p role="status" className="mb-3 text-sm text-amber-300">{playback.notice}</p>}
      <div className="flex gap-3 overflow-x-auto pb-1" aria-label="Playlists of the night">
        {playback.playlists.length === 0 && <p className="text-sm text-zinc-500">No night program yet. Compose one from any concept.</p>}
        {playback.playlists.map((item) => <button type="button" key={item.id} className={`w-56 shrink-0 cursor-pointer rounded-lg border p-3 text-left hover:border-sky-800 ${playback.playlist?.id === item.id ? 'border-sky-700 bg-sky-950/40' : 'border-zinc-800 bg-[#0B0D11]'}`} onClick={() => playback.playPlaylist(item)}>
          <ProgramCover seed={item.title} className="mb-2 h-16 w-full rounded" />
          <span className="block truncate text-sm font-medium">{item.title}</span>
          <span className="mt-1 block truncate text-xs text-zinc-500">{item.source === 'night' ? 'Composed while you slept' : item.themeConcept} · {item.tracks.length} tracks</span>
        </button>)}
      </div>
    </header>
    <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,7fr)_minmax(16rem,3fr)]">
      <div className="space-y-4 rounded-lg border border-zinc-800 bg-[#12151C] p-4">
        <Spectrum values={playback.spectrum} active={playback.playing} />
        <div>
          <p className="text-xs uppercase tracking-wide text-zinc-500">Program notes</p>
          <h2 className="mt-1 text-lg font-semibold">{playback.playlist?.title ?? 'Waiting for a night program'}</h2>
          <p className="mt-2 text-sm leading-6 text-zinc-300">{playback.playlist?.curatorNote ?? 'Kōgnitara will leave a curator note with the first composed program.'}</p>
          {track && <p className="mt-3 text-sm leading-6 text-zinc-400">{track.programNote}</p>}
          <div className="mt-3 flex flex-wrap gap-2">
            {concepts.map((concept) => <button type="button" key={concept.id} className="cursor-pointer rounded-full border border-sky-900 px-2 py-1 text-xs text-sky-200 hover:bg-sky-950" onClick={() => playback.openConcept(concept.id)}>{concept.label}</button>)}
          </div>
        </div>
      </div>
      <aside className="rounded-lg border border-zinc-800 bg-[#12151C]" aria-label="Queue">
        <h2 className="border-b border-zinc-800 px-4 py-3 text-sm font-semibold">Queue</h2>
        {playback.queue.length === 0 ? <p className="p-4 text-sm text-zinc-500">The queue is empty.</p> : <ol>
          {playback.queue.map((item, position) => <QueueRow key={item.id} item={item} position={position} current={position === playback.index} playing={playback.playing && position === playback.index} onPlay={() => playback.playIndex(position)} />)}
        </ol>}
      </aside>
    </div>
  </section>;
}

function QueueRow({ item, position, current, playing, onPlay }: { item: PlaylistTrack; position: number; current: boolean; playing: boolean; onPlay: () => void }) {
  return <li>
    <button type="button" className={`flex w-full cursor-pointer items-center gap-3 px-4 py-2.5 text-left hover:bg-zinc-800/70 ${current ? 'bg-sky-950/30 text-sky-200' : 'text-zinc-300'}`} aria-current={current ? 'true' : undefined} onClick={onPlay}>
      <span className="w-5 text-xs tabular-nums text-zinc-500">{playing ? <Play className="h-3 w-3" /> : position + 1}</span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm">{item.title}</span>
        <span className="block truncate text-xs text-zinc-500">{item.artist}</span>
      </span>
      <span className="text-xs tabular-nums text-zinc-500">{clock(item.duration)}</span>
    </button>
  </li>;
}
