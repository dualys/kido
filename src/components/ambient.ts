import { normalizeSearch } from './text';

export type Element = 'Wind' | 'Fire' | 'Water' | 'Earth';

export interface Mood {
  element: Element;
  label: string;
  root: number;
  scale: number[];
  wave: OscillatorType;
  interval: number;
  cutoff: number;
}

const moods: Record<Element, Mood> = {
  Wind: { element: 'Wind', label: 'Spring / Wind', root: 146.83, scale: [0, 2, 4, 7, 9], wave: 'sine', interval: 2.6, cutoff: 2600 },
  Fire: { element: 'Fire', label: 'Summer / Fire', root: 220, scale: [0, 2, 4, 5, 7, 9, 10], wave: 'triangle', interval: 1.7, cutoff: 3600 },
  Water: { element: 'Water', label: 'Autumn / Water', root: 164.81, scale: [0, 3, 5, 7, 10], wave: 'sine', interval: 3.2, cutoff: 1800 },
  Earth: { element: 'Earth', label: 'Winter / Earth', root: 98, scale: [0, 3, 7, 10, 12], wave: 'triangle', interval: 4.2, cutoff: 900 },
};

export function moodForSeason(season?: string): Mood {
  const value = normalizeSearch(season);
  if (/ete|summer/.test(value)) return moods.Fire;
  if (/automne|autumn|fall/.test(value)) return moods.Water;
  if (/hiver|winter/.test(value)) return moods.Earth;
  return moods.Wind;
}

// Harmonic drift, in semitones, applied to the root every few phrases.
const drift = [0, 5, 7, 3, 10, 0];

export class AmbientEngine {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private filter: BiquadFilterNode | null = null;
  private drones: OscillatorNode[] = [];
  private timer = 0;
  private notes = 0;
  private step = 0;
  private mood = moods.Wind;
  private activity = 0.3;
  private volume = 0.5;
  private analyser: AnalyserNode | null = null;
  private programVoices: OscillatorNode[] = [];
  private programTimer = 0;
  private mediaWired = false;

  get running() { return this.ctx?.state === 'running'; }

  readSpectrum() {
    if (!this.analyser) return Array.from({ length: 8 }, () => 0);
    const bins = new Uint8Array(this.analyser.frequencyBinCount);
    this.analyser.getByteFrequencyData(bins);
    const width = Math.max(1, Math.floor(bins.length / 8));
    return Array.from({ length: 8 }, (_, index) => {
      let sum = 0;
      for (let offset = 0; offset < width; offset += 1) sum += bins[index * width + offset] ?? 0;
      return sum / width / 255;
    });
  }

  async awaken() {
    if (!this.ctx) this.build();
    await this.ctx?.resume();
  }

  wireMedia(audio: HTMLAudioElement) {
    if (this.mediaWired) return;
    if (!this.ctx) this.build();
    if (!this.ctx || !this.analyser) return;
    this.ctx.createMediaElementSource(audio).connect(this.analyser);
    this.mediaWired = true;
  }

  async playProgram(duration: number, onEnded: () => void) {
    window.clearTimeout(this.timer);
    this.stopProgram();
    if (!this.ctx) this.build();
    await this.ctx?.resume();
    const ctx = this.ctx;
    const filter = this.filter;
    if (!ctx || !filter) return;
    this.hushDrones();
    const length = Math.max(0.4, duration);
    const now = ctx.currentTime;
    const end = now + length;
    const primes = [2, 3, 5, 7, 11, 13, 17, 19];
    this.programVoices = primes.map((prime, index) => {
      const oscillator = ctx.createOscillator();
      const gain = ctx.createGain();
      const degree = this.mood.scale[prime % this.mood.scale.length];
      const octave = index < 2 ? -1 : index > 5 ? 1 : 0;
      oscillator.type = index % 2 ? 'triangle' : 'sine';
      oscillator.frequency.value = this.frequency(degree, octave);
      oscillator.detune.value = (prime - 11) * 1.4;
      const entry = Math.min(now + prime * 0.07, end - 0.05);
      const peak = Math.min(entry + 1.2, end - 0.02);
      gain.gain.setValueAtTime(0.0001, now);
      if (peak > entry) gain.gain.exponentialRampToValueAtTime(0.045 + (index === 0 ? 0.02 : 0), peak);
      gain.gain.exponentialRampToValueAtTime(0.0001, end);
      oscillator.connect(gain);
      gain.connect(filter);
      oscillator.start(entry);
      oscillator.stop(end + 0.05);
      return oscillator;
    });
    this.programTimer = window.setTimeout(onEnded, length * 1000);
  }

  stopProgram() {
    window.clearTimeout(this.programTimer);
    this.programTimer = 0;
    this.programVoices.forEach((oscillator) => { try { oscillator.stop(); } catch { /* already stopped */ } });
    this.programVoices = [];
  }

  configure(mood: Mood, activity: number) {
    this.mood = mood;
    this.activity = Math.min(1, Math.max(0, activity));
    if (this.ctx && this.filter) {
      this.filter.frequency.setTargetAtTime(mood.cutoff * (0.6 + this.activity), this.ctx.currentTime, 1.5);
      this.retuneDrones();
    }
  }

  setVolume(value: number) {
    this.volume = value;
    if (this.ctx && this.master) this.master.gain.setTargetAtTime(value * 0.5, this.ctx.currentTime, 0.1);
  }

  async start() {
    if (!this.ctx) this.build();
    this.ensureDrones();
    await this.ctx?.resume();
    window.clearTimeout(this.timer);
    this.schedule();
  }

  async pause() {
    window.clearTimeout(this.timer);
    this.stopProgram();
    this.hushDrones();
    await this.ctx?.suspend();
  }

  nextPhrase() {
    this.step = (this.step + 1) % drift.length;
    this.retuneDrones();
  }

  async dispose() {
    window.clearTimeout(this.timer);
    this.stopProgram();
    this.drones.forEach((oscillator) => { try { oscillator.stop(); } catch { /* already stopped */ } });
    this.drones = [];
    const ctx = this.ctx;
    this.ctx = null;
    this.master = null;
    this.filter = null;
    await ctx?.close().catch(() => undefined);
  }

  private frequency(semitones: number, octave = 0) {
    return this.mood.root * 2 ** ((semitones + drift[this.step]) / 12 + octave);
  }

  private build() {
    const ctx = new AudioContext();
    const master = ctx.createGain();
    master.gain.value = this.volume * 0.5;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = this.mood.cutoff * (0.6 + this.activity);
    const delay = ctx.createDelay(2);
    delay.delayTime.value = 0.45;
    const feedback = ctx.createGain();
    feedback.gain.value = 0.35;
    filter.connect(master);
    filter.connect(delay);
    delay.connect(feedback);
    feedback.connect(delay);
    delay.connect(master);
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 256;
    analyser.smoothingTimeConstant = 0.82;
    master.connect(analyser);
    analyser.connect(ctx.destination);
    this.ctx = ctx;
    this.master = master;
    this.filter = filter;
    this.analyser = analyser;
  }

  private ensureDrones() {
    if (this.drones.length || !this.ctx || !this.filter) return;
    this.drones = [0, 7].map((interval) => {
      const oscillator = this.ctx!.createOscillator();
      const gain = this.ctx!.createGain();
      oscillator.type = 'sine';
      oscillator.frequency.value = this.frequency(interval, -1);
      oscillator.detune.value = interval ? 4 : -3;
      gain.gain.value = 0.12;
      oscillator.connect(gain);
      gain.connect(this.filter!);
      oscillator.start();
      return oscillator;
    });
  }

  private hushDrones() {
    this.drones.forEach((oscillator) => { try { oscillator.stop(); } catch { /* already stopped */ } });
    this.drones = [];
  }

  private retuneDrones() {
    if (!this.ctx) return;
    [0, 7].forEach((interval, index) => this.drones[index]?.frequency.setTargetAtTime(this.frequency(interval, -1), this.ctx!.currentTime, 2));
  }

  private schedule = () => {
    const ctx = this.ctx;
    if (!ctx || !this.filter) return;
    const { scale, wave } = this.mood;
    const degree = scale[Math.floor(Math.random() * scale.length)];
    const octave = Math.random() < 0.3 ? 1 : 0;
    const oscillator = ctx.createOscillator();
    const gain = ctx.createGain();
    const now = ctx.currentTime;
    const length = 2.5 + Math.random() * 2;
    oscillator.type = wave;
    oscillator.frequency.value = this.frequency(degree, octave);
    gain.gain.setValueAtTime(0, now);
    gain.gain.linearRampToValueAtTime(0.1 + this.activity * 0.08, now + 0.15);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + length);
    oscillator.connect(gain);
    gain.connect(this.filter);
    oscillator.start(now);
    oscillator.stop(now + length + 0.1);
    this.notes += 1;
    if (this.notes % 16 === 0) this.nextPhrase();
    const wait = (this.mood.interval / (0.6 + this.activity * 1.4)) * (0.6 + Math.random() * 0.8);
    this.timer = window.setTimeout(this.schedule, wait * 1000);
  };
}
