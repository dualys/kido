import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ListMusic, Pause, Play, SkipForward, Volume2 } from 'lucide-react';
import { LOCAL_TOOLS_BASE_URL } from '../config';
import { AmbientEngine, moodForSeason } from './ambient';

interface Track { id: string; name: string }

const audioPattern = /\.(mp3|ogg|flac|wav|opus)$/i;

export function MusicPlayer({ season, activeBrains }: { season?: string; activeBrains: number }) {
  const [tracks, setTracks] = useState<Track[]>([]);
  const [index, setIndex] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [volume, setVolume] = useState(0.5);
  const [open, setOpen] = useState(false);
  const audio = useRef<HTMLAudioElement>(null);
  const engine = useRef(new AmbientEngine());
  const mood = useMemo(() => moodForSeason(season), [season]);
  const track = tracks[index];
  const generative = tracks.length === 0;

  const loadTracks = useCallback(async () => {
    try {
      const response = await fetch(`${LOCAL_TOOLS_BASE_URL}/exhalis/files`);
      if (!response.ok) return;
      const body: { files?: { id: string; relativePath: string }[] } = await response.json();
      const next = (body.files ?? []).filter((file) => audioPattern.test(file.relativePath)).map((file) => ({ id: file.id, name: file.relativePath }));
      setTracks(next);
      setIndex((current) => (current < next.length ? current : 0));
    } catch { /* the local tools API is optional; the generative ambience remains available */ }
  }, []);

  useEffect(() => { void loadTracks(); }, [loadTracks]);

  useEffect(() => { engine.current.configure(mood, activeBrains / 8 * 0.75 + 0.25); }, [mood, activeBrains]);
  useEffect(() => { engine.current.setVolume(volume); if (audio.current) audio.current.volume = volume; }, [volume, track]);

  useEffect(() => {
    const current = engine.current;
    return () => { void current.dispose(); };
  }, []);

  // Local files take over from the generative ambience as soon as they exist.
  useEffect(() => {
    if (!generative) void engine.current.pause();
  }, [generative]);

  useEffect(() => {
    if (!playing || generative) return;
    audio.current?.play().catch(() => setPlaying(false));
  }, [index, track?.id, playing, generative]);

  async function toggle() {
    if (generative) {
      if (playing) await engine.current.pause();
      else await engine.current.start();
    } else if (playing) audio.current?.pause();
    setPlaying(!playing);
  }

  function next() {
    if (generative) {
      engine.current.nextPhrase();
      return;
    }
    if (tracks.length === 1 && audio.current) {
      audio.current.currentTime = 0;
      void audio.current.play();
      return;
    }
    setIndex((current) => (current + 1) % tracks.length);
  }

  const button = 'cursor-pointer rounded p-1 text-zinc-300 hover:bg-zinc-800 hover:text-sky-200 focus-visible:outline focus-visible:outline-2 focus-visible:outline-sky-400';

  return <div className="relative ml-auto flex items-center gap-1 rounded-md border border-zinc-800 bg-[#0B0D11] px-2 py-1" role="group" aria-label="Sanctuary music player">
    {track && <audio ref={audio} src={`${LOCAL_TOOLS_BASE_URL}/exhalis/files/${track.id}/content`} onEnded={next} onPlay={() => setPlaying(true)} />}
    <button type="button" className={button} onClick={() => void toggle()} aria-label={playing ? 'Pause' : 'Play'} title={playing ? 'Pause' : 'Play'}>{playing ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}</button>
    <button type="button" className={button} onClick={next} aria-label="Next track" title={generative ? 'Next harmonic phrase' : 'Next track'}><SkipForward className="h-4 w-4" /></button>
    <span className="hidden max-w-36 truncate text-xs text-zinc-400 xl:block">{track ? track.name : `Ambient · ${mood.label}`}</span>
    <Volume2 className="h-4 w-4 text-zinc-500" aria-hidden />
    <input type="range" min={0} max={1} step={0.05} value={volume} onChange={(event) => setVolume(Number(event.target.value))} aria-label="Volume" className="w-20 cursor-pointer accent-sky-400" />
    <button type="button" className={button} onClick={() => { setOpen((value) => !value); if (!open) void loadTracks(); }} aria-label="Playlist" aria-expanded={open} title="Playlist"><ListMusic className="h-4 w-4" /></button>
    {open && <div className="absolute right-0 top-full z-40 mt-2 w-72 rounded-lg border border-zinc-700 bg-[#12151C] p-3 text-xs shadow-xl">
      <h2 className="mb-2 font-semibold text-zinc-200">Playlist</h2>
      {generative ? <p className="text-zinc-400">
        No local audio loaded. Generating an offline ambience tuned to {mood.label} and {activeBrains}/8 active brains.
        Add MP3, OGG, FLAC, WAV or OPUS files in the Exhalis Portal to play them here.
      </p> : <ol className="max-h-64 space-y-1 overflow-auto">
        {tracks.map((item, position) => <li key={item.id}>
          <button type="button" onClick={() => { setIndex(position); setPlaying(true); }} aria-current={position === index ? 'true' : undefined} className={`w-full cursor-pointer truncate rounded px-2 py-1 text-left hover:bg-zinc-800 ${position === index ? 'text-sky-300' : 'text-zinc-300'}`}>{position + 1}. {item.name}</button>
        </li>)}
      </ol>}
    </div>}
  </div>;
}
