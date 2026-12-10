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

  get running() { return this.ctx?.state === 'running'; }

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
    await this.ctx?.resume();
    window.clearTimeout(this.timer);
    this.schedule();
  }

  async pause() {
    window.clearTimeout(this.timer);
    await this.ctx?.suspend();
  }

  nextPhrase() {
    this.step = (this.step + 1) % drift.length;
    this.retuneDrones();
  }

  async dispose() {
    window.clearTimeout(this.timer);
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
    master.connect(ctx.destination);
    this.ctx = ctx;
    this.master = master;
    this.filter = filter;
    this.drones = [0, 7].map((interval) => {
      const oscillator = ctx.createOscillator();
      const gain = ctx.createGain();
      oscillator.type = 'sine';
      oscillator.frequency.value = this.frequency(interval, -1);
      oscillator.detune.value = interval ? 4 : -3;
      gain.gain.value = 0.12;
      oscillator.connect(gain);
      gain.connect(filter);
      oscillator.start();
      return oscillator;
    });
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
