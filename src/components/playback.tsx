import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { LOCAL_TOOLS_BASE_URL } from '../config';
import { AmbientEngine, moodForSeason } from './ambient';
import type { Concept } from './useKnowledge';

export interface PlaylistTrack {
  id: string;
  title: string;
  artist: string;
  duration: number;
  fileId?: string;
  synthMode?: string;
  programNote: string;
  conceptIds: string[];
  prime?: number;
}

export interface NocturnePlaylist {
  id: string;
  title: string;
  themeConcept: string;
  curatorNote: string;
  createdAt: string;
  source?: string;
  tracks: PlaylistTrack[];
}

type RepeatMode = 'off' | 'all' | 'one';

interface PlaybackValue {
  playlists: NocturnePlaylist[];
  playlist: NocturnePlaylist | null;
  queue: PlaylistTrack[];
  index: number;
  track: PlaylistTrack | null;
  playing: boolean;
  currentTime: number;
  duration: number;
  volume: number;
  repeat: RepeatMode;
  shuffle: boolean;
  collapsed: boolean;
  queueOpen: boolean;
  noteOpen: boolean;
  notice: string;
  concepts: Concept[];
  spectrum: number[];
  composeBusy: boolean;
  compose: (theme: string) => Promise<void>;
  playPlaylist: (playlist: NocturnePlaylist, trackIndex?: number) => void;
  playIndex: (index: number) => void;
  toggle: () => void;
  next: () => void;
  previous: () => void;
  seek: (time: number) => void;
  setVolume: (value: number) => void;
  cycleRepeat: () => void;
  toggleShuffle: () => void;
  setCollapsed: (value: boolean) => void;
  setQueueOpen: (value: boolean) => void;
  setNoteOpen: (value: boolean) => void;
  openConcept: (id: string) => void;
  reload: () => Promise<void>;
}

const PlaybackContext = createContext<PlaybackValue | null>(null);

export function usePlayback() {
  const value = useContext(PlaybackContext);
  if (!value) throw new Error('Playback is unavailable outside the sanctuary.');
  return value;
}

function shuffledOrder(length: number, start: number) {
  const rest = Array.from({ length }, (_, index) => index).filter((index) => index !== start);
  for (let cursor = rest.length - 1; cursor > 0; cursor -= 1) {
    const swap = Math.floor(Math.random() * (cursor + 1));
    [rest[cursor], rest[swap]] = [rest[swap], rest[cursor]];
  }
  return [start, ...rest];
}

export function PlaybackProvider({ children, concepts, onOpenConcept, suspended }: {
  children: ReactNode;
  concepts: Concept[];
  onOpenConcept: (id: string) => void;
  suspended: boolean;
}) {
  const audioRef = useRef<HTMLAudioElement>(null);
  const engine = useRef(new AmbientEngine());
  const generation = useRef(0);
  const queueRef = useRef<PlaylistTrack[]>([]);
  const indexRef = useRef(0);
  const orderRef = useRef<number[]>([]);
  const playingRef = useRef(false);
  const repeatRef = useRef<RepeatMode>('off');
  const shuffleRef = useRef(false);
  const startedAt = useRef(0);
  const ignorePause = useRef(false);
  const beginRef = useRef<(nextIndex: number, offset?: number, forcePlay?: boolean) => Promise<void>>(async () => undefined);
  const advanceRef = useRef<(fromIndex?: number) => void>(() => undefined);
  const [playlists, setPlaylists] = useState<NocturnePlaylist[]>([]);
  const [playlist, setPlaylist] = useState<NocturnePlaylist | null>(null);
  const [queue, setQueue] = useState<PlaylistTrack[]>([]);
  const [index, setIndex] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [volume, setVolumeState] = useState(0.5);
  const [repeat, setRepeat] = useState<RepeatMode>('off');
  const [shuffle, setShuffle] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const [queueOpen, setQueueOpen] = useState(false);
  const [noteOpen, setNoteOpen] = useState(false);
  const [notice, setNotice] = useState('');
  const [spectrum, setSpectrum] = useState<number[]>(Array.from({ length: 8 }, () => 0));
  const [season, setSeason] = useState('');
  const [composeBusy, setComposeBusy] = useState(false);
  const [knownDuration, setKnownDuration] = useState<Record<string, number>>({});

  const track = queue[index] ?? null;
  const shownDuration = knownDuration[track?.id ?? ''] || track?.duration || duration;

  const reload = useCallback(async () => {
    const response = await fetch(`${LOCAL_TOOLS_BASE_URL}/playlists`);
    if (!response.ok) throw new Error(`Playlists returned HTTP ${response.status}.`);
    const body: { playlists?: NocturnePlaylist[] } = await response.json();
    setPlaylists(body.playlists ?? []);
  }, []);

  useEffect(() => { void reload().catch(() => setNotice('Nocturne programs are unavailable until the local tools answer.')); }, [reload]);

  useEffect(() => {
    const current = engine.current;
    return () => { void current.dispose(); };
  }, []);

  useEffect(() => {
    let active = true;
    async function poll() {
      try {
        const response = await fetch('/api/status');
        if (!response.ok || !active) return;
        const body: { season?: string } = await response.json();
        if (body.season) setSeason(body.season);
      } catch { /* season only colors the synth; silence is acceptable */ }
    }
    void poll();
    const timer = window.setInterval(() => void poll(), 15000);
    return () => { active = false; window.clearInterval(timer); };
  }, []);

  useEffect(() => {
    engine.current.configure(moodForSeason(season), 0.45);
  }, [season]);

  useEffect(() => {
    engine.current.setVolume(volume);
    if (audioRef.current) audioRef.current.volume = volume;
  }, [volume, track?.id]);

  const advance = useCallback((fromIndex = indexRef.current) => {
    const order = orderRef.current;
    const position = order.indexOf(fromIndex);
    const following = position >= 0 ? order[position + 1] : undefined;
    if (repeatRef.current === 'one') {
      void beginRef.current(fromIndex, 0, true);
      return;
    }
    if (following == null) {
      if (repeatRef.current === 'all' && order.length) void beginRef.current(order[0], 0, true);
      else {
        playingRef.current = false;
        setPlaying(false);
        ignorePause.current = true;
        void engine.current.pause();
        audioRef.current?.pause();
      }
      return;
    }
    void beginRef.current(following, 0, true);
  }, []);

  const begin = useCallback(async (nextIndex: number, offset = 0, forcePlay = playingRef.current) => {
    const next = queueRef.current[nextIndex];
    if (!next) return;
    const token = generation.current + 1;
    generation.current = token;
    indexRef.current = nextIndex;
    setIndex(nextIndex);
    setCurrentTime(offset);
    const natural = knownDuration[next.id] || next.duration || 0;
    setDuration(natural);
    if (!forcePlay) {
      playingRef.current = false;
      setPlaying(false);
      ignorePause.current = true;
      audioRef.current?.pause();
      engine.current.stopProgram();
      return;
    }
    playingRef.current = true;
    setPlaying(true);
    setCollapsed(false);
    if (next.fileId && audioRef.current) {
      engine.current.stopProgram();
      const audio = audioRef.current;
      const src = `${LOCAL_TOOLS_BASE_URL}/audio/stream/${next.fileId}`;
      if (!audio.src.endsWith(`/audio/stream/${next.fileId}`)) audio.src = src;
      engine.current.wireMedia(audio);
      await engine.current.awaken();
      if (generation.current !== token) return;
      const startFile = () => {
        if (generation.current !== token) return;
        audio.currentTime = Math.min(offset, Number.isFinite(audio.duration) ? audio.duration : offset);
        void audio.play().catch(() => { if (generation.current === token) { playingRef.current = false; setPlaying(false); } });
      };
      if (audio.readyState >= 1) startFile();
      else audio.addEventListener('loadedmetadata', startFile, { once: true });
      return;
    }
    ignorePause.current = true;
    audioRef.current?.pause();
    const piece = Math.max(next.duration || 180, 8);
    startedAt.current = Date.now() - offset * 1000;
    setDuration(piece);
    await engine.current.playProgram(Math.max(0.4, piece - offset), () => {
      if (generation.current === token) advanceRef.current(nextIndex);
    });
  }, [knownDuration]);

  useEffect(() => {
    beginRef.current = begin;
    advanceRef.current = advance;
  }, [advance, begin]);

  useEffect(() => {
    if (!playing) return;
    let frame = 0;
    const tick = () => {
      const audio = audioRef.current;
      const fileTime = track?.fileId && audio && !audio.paused ? audio.currentTime : null;
      const synthTime = track?.synthMode ? (Date.now() - startedAt.current) / 1000 : null;
      if (fileTime != null) setCurrentTime(fileTime);
      else if (synthTime != null) setCurrentTime(Math.max(0, synthTime));
      if (audio && Number.isFinite(audio.duration) && track?.fileId) {
        setKnownDuration((current) => current[track.id] === audio.duration ? current : { ...current, [track.id]: audio.duration });
        setDuration(audio.duration);
      }
      setSpectrum(engine.current.readSpectrum());
      frame = window.requestAnimationFrame(tick);
    };
    frame = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(frame);
  }, [playing, track?.id, track?.fileId, track?.synthMode]);

  useEffect(() => {
    if (!suspended) return;
    playingRef.current = false;
    setPlaying(false);
    audioRef.current?.pause();
    void engine.current.pause();
  }, [suspended]);

  function rememberQueue(nextQueue: PlaylistTrack[], start: number, nextShuffle = shuffleRef.current) {
    queueRef.current = nextQueue;
    orderRef.current = nextShuffle ? shuffledOrder(nextQueue.length, start) : nextQueue.map((_, position) => position);
    setQueue(nextQueue);
  }

  const playPlaylist = useCallback((next: NocturnePlaylist, trackIndex = 0) => {
    setPlaylist(next);
    setNotice('');
    rememberQueue(next.tracks, trackIndex);
    void begin(trackIndex, 0, true);
  }, [begin]);

  const playIndex = useCallback((nextIndex: number) => { void begin(nextIndex, 0, true); }, [begin]);

  const toggle = useCallback(() => {
    if (!queueRef.current.length) return;
    if (playingRef.current) {
      playingRef.current = false;
      setPlaying(false);
      audioRef.current?.pause();
      engine.current.stopProgram();
      return;
    }
    const offset = track?.synthMode ? currentTime : audioRef.current?.currentTime ?? currentTime;
    void begin(indexRef.current, offset, true);
  }, [begin, currentTime, track?.synthMode]);

  const next = useCallback(() => advance(indexRef.current), [advance]);

  const previous = useCallback(() => {
    if (currentTime > 3) {
      void begin(indexRef.current, 0, true);
      return;
    }
    const order = orderRef.current;
    const position = order.indexOf(indexRef.current);
    const prior = position > 0 ? order[position - 1] : order[0];
    if (prior != null) void begin(prior, 0, true);
  }, [begin, currentTime]);

  const seek = useCallback((time: number) => {
    const clamped = Math.max(0, time);
    setCurrentTime(clamped);
    if (track?.fileId && audioRef.current) audioRef.current.currentTime = clamped;
    else if (playingRef.current) void begin(indexRef.current, clamped, true);
    else startedAt.current = Date.now() - clamped * 1000;
  }, [begin, track?.fileId]);

  const compose = useCallback(async (theme: string) => {
    setComposeBusy(true);
    setNotice('');
    try {
      const response = await fetch(`${LOCAL_TOOLS_BASE_URL}/playlists/compose`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          theme,
          source: 'manual',
          concepts: concepts.slice(0, 80).map((concept) => ({ id: concept.id, label: concept.label, description: concept.description.slice(0, 500) })),
        }),
      });
      const body: { playlist?: NocturnePlaylist; error?: string } = await response.json();
      if (!response.ok || !body.playlist) throw new Error(body.error || `Compose returned HTTP ${response.status}.`);
      setPlaylists((current) => [body.playlist!, ...current.filter((item) => item.id !== body.playlist!.id)]);
      playPlaylist(body.playlist);
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'The night program could not be composed.');
    } finally {
      setComposeBusy(false);
    }
  }, [concepts, playPlaylist]);

  const value: PlaybackValue = {
    playlists, playlist, queue, index, track, playing, currentTime, duration: shownDuration, volume, repeat, shuffle,
    collapsed, queueOpen, noteOpen, notice, concepts, spectrum, composeBusy,
    compose, playPlaylist, playIndex, toggle, next, previous, seek,
    setVolume: setVolumeState,
    cycleRepeat: () => setRepeat((mode) => {
      const nextMode = mode === 'off' ? 'all' : mode === 'all' ? 'one' : 'off';
      repeatRef.current = nextMode;
      return nextMode;
    }),
    toggleShuffle: () => setShuffle((value) => {
      const nextValue = !value;
      shuffleRef.current = nextValue;
      orderRef.current = nextValue ? shuffledOrder(queueRef.current.length, indexRef.current) : queueRef.current.map((_, position) => position);
      return nextValue;
    }),
    setCollapsed, setQueueOpen, setNoteOpen, openConcept: onOpenConcept, reload,
  };

  return <PlaybackContext.Provider value={value}>
    <audio
      ref={audioRef}
      preload="metadata"
      onEnded={() => { ignorePause.current = true; advanceRef.current(indexRef.current); }}
      onPlay={() => { ignorePause.current = false; playingRef.current = true; setPlaying(true); }}
      onPause={() => { if (ignorePause.current) { ignorePause.current = false; return; } playingRef.current = false; setPlaying(false); }}
    />
    {children}
  </PlaybackContext.Provider>;
}
