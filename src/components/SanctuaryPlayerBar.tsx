import { ChevronDown, Info, ListMusic, Pause, Play, Repeat, Repeat1, Shuffle, SkipBack, SkipForward, Volume2 } from 'lucide-react';
import { ProgramCover } from './ProgramCover';
import { usePlayback } from './playback';

function clock(seconds: number) {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00';
  const whole = Math.floor(seconds);
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, '0')}`;
}

export function SanctuaryPlayerBar() {
  const playback = usePlayback();
  const { track, playlist, collapsed } = playback;
  if (collapsed) {
    return <button type="button" className="fixed bottom-12 right-4 z-40 cursor-pointer rounded-full border border-zinc-700 bg-[#12151C] px-3 py-2 text-xs text-zinc-300 shadow-lg hover:text-sky-200" onClick={() => playback.setCollapsed(false)}>Nocturne</button>;
  }
  const button = 'cursor-pointer rounded p-1.5 text-zinc-300 hover:bg-zinc-800 hover:text-sky-200 focus-visible:outline focus-visible:outline-2 focus-visible:outline-sky-400 disabled:cursor-not-allowed disabled:opacity-40';
  return <footer className="fixed bottom-10 left-16 right-0 z-40 border-t border-zinc-800 bg-[#0B0D11]/95 px-3 py-2 text-zinc-100 shadow-[0_-12px_40px_rgba(0,0,0,.45)] backdrop-blur" role="region" aria-label="Sanctuary player">
    {playback.queueOpen && <aside className="absolute bottom-full right-3 z-50 mb-2 max-h-80 w-80 overflow-auto rounded-lg border border-zinc-700 bg-[#12151C] p-3 shadow-2xl" aria-label="Queue">
      <h2 className="mb-2 text-sm font-semibold">{playlist?.title ?? 'Queue'}</h2>
      <ol className="space-y-1">
        {playback.queue.map((item, position) => <li key={item.id}>
          <button type="button" className={`flex w-full cursor-pointer items-center gap-2 rounded px-2 py-1.5 text-left text-xs hover:bg-zinc-800 ${position === playback.index ? 'text-sky-300' : 'text-zinc-300'}`} aria-current={position === playback.index ? 'true' : undefined} onClick={() => playback.playIndex(position)}>
            <span className="w-5 tabular-nums text-zinc-500">{position + 1}</span>
            <span className="min-w-0 flex-1 truncate">{item.title}</span>
            <span className="tabular-nums text-zinc-500">{clock(item.duration)}</span>
          </button>
        </li>)}
      </ol>
    </aside>}
    <div className="grid items-center gap-3 md:grid-cols-[minmax(12rem,1fr)_minmax(16rem,1.4fr)_minmax(9rem,1fr)]">
      <div className="flex min-w-0 items-center gap-3">
        <ProgramCover seed={(track?.title ?? 'night') + (playlist?.title ?? '')} />
        <div className="min-w-0">
          <p className="truncate text-sm font-medium">{track?.title ?? 'No nocturne loaded'}</p>
          <p className="truncate text-xs text-zinc-400">{playlist?.title ?? track?.artist ?? 'Compose a program to begin'}</p>
        </div>
        <div className="relative">
          <button type="button" className={button} aria-expanded={playback.noteOpen} aria-label="Program note" title="Program Note" onClick={() => playback.setNoteOpen(!playback.noteOpen)}><Info className="h-4 w-4" /></button>
          {playback.noteOpen && <div role="tooltip" className="absolute bottom-full left-0 z-50 mb-2 w-72 rounded-lg border border-zinc-700 bg-[#12151C] p-3 text-xs leading-5 text-zinc-300 shadow-xl">
            <p>{track?.programNote ?? 'Kōgnitara has not attached a program note yet.'}</p>
            <div className="mt-2 flex flex-wrap gap-1">
              {(track?.conceptIds ?? []).map((id) => {
                const concept = playback.concepts.find((item) => item.id === id);
                return <button type="button" key={id} className="cursor-pointer rounded bg-sky-950 px-1.5 py-0.5 text-sky-200 hover:bg-sky-900" onClick={() => playback.openConcept(id)}>{concept?.label ?? id}</button>;
              })}
            </div>
          </div>}
        </div>
      </div>
      <div className="flex flex-col items-center gap-1">
        <div className="flex items-center gap-1">
          <button type="button" className={`${button} ${playback.shuffle ? 'text-sky-300' : ''}`} aria-pressed={playback.shuffle} aria-label="Shuffle" onClick={playback.toggleShuffle}><Shuffle className="h-4 w-4" /></button>
          <button type="button" className={button} aria-label="Previous" onClick={playback.previous}><SkipBack className="h-4 w-4" /></button>
          <button type="button" className="cursor-pointer rounded-full bg-zinc-100 p-2 text-zinc-950 hover:bg-sky-200 disabled:opacity-40" aria-label={playback.playing ? 'Pause' : 'Play'} disabled={!track} onClick={playback.toggle}>{playback.playing ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}</button>
          <button type="button" className={button} aria-label="Next" onClick={playback.next}><SkipForward className="h-4 w-4" /></button>
          <button type="button" className={`${button} ${playback.repeat !== 'off' ? 'text-sky-300' : ''}`} aria-label={`Repeat ${playback.repeat}`} aria-pressed={playback.repeat !== 'off'} onClick={playback.cycleRepeat}>{playback.repeat === 'one' ? <Repeat1 className="h-4 w-4" /> : <Repeat className="h-4 w-4" />}</button>
        </div>
        <label className="flex w-full max-w-xl items-center gap-2 text-[11px] tabular-nums text-zinc-400">
          <span>{clock(playback.currentTime)}</span>
          <input type="range" className="h-1 flex-1 cursor-pointer accent-sky-400" min={0} max={playback.duration || 0} step={0.1} value={Math.min(playback.currentTime, playback.duration || 0)} aria-label="Seek" onChange={(event) => playback.seek(Number(event.target.value))} />
          <span>{clock(playback.duration)}</span>
        </label>
      </div>
      <div className="flex items-center justify-end gap-1">
        <Volume2 className="h-4 w-4 text-zinc-500" aria-hidden />
        <input type="range" className="w-20 cursor-pointer accent-sky-400" min={0} max={1} step={0.05} value={playback.volume} aria-label="Volume" onChange={(event) => playback.setVolume(Number(event.target.value))} />
        <button type="button" className={button} aria-expanded={playback.queueOpen} aria-label="Open queue" title="Queue" onClick={() => playback.setQueueOpen(!playback.queueOpen)}><ListMusic className="h-4 w-4" /></button>
        <button type="button" className={button} aria-label="Hide player" title="Hide player" onClick={() => playback.setCollapsed(true)}><ChevronDown className="h-4 w-4" /></button>
      </div>
    </div>
  </footer>;
}
