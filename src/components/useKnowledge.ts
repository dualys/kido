import { useEffect, useState } from 'react';
import { get, set } from 'idb-keyval';
import type { ReflectionEntry } from './ReflectionsTable';
import { isNoiseLabel } from './text';

export interface Concept {
  id: string;
  label: string;
  description: string;
  confidence: number;
  brain: number;
  origin?: string;
}

export interface Edge {
  from: string;
  to: string;
  relation: string;
}

export interface Lesson {
  name: string;
  content: string;
}

export interface Hypothesis {
  id: number;
  statement: string;
  has_contradiction?: boolean;
}

export interface Knowledge {
  concepts: Concept[];
  edges: Edge[];
  reflections: ReflectionEntry[];
  lessons: Lesson[];
  hypotheses: Hypothesis[];
}

function parseHypotheses(value: unknown): Hypothesis[] {
  const items = Array.isArray(value) ? value : value && typeof value === 'object' && 'items' in value ? value.items : null;
  if (!Array.isArray(items)) throw new Error('Invalid hypotheses response.');
  return items.map((item: unknown) => {
    if (!item || typeof item !== 'object') throw new Error('Invalid hypothesis.');
    const entry = 'hypothesis' in item ? item.hypothesis : item;
    if (!entry || typeof entry !== 'object' || !('id' in entry) || !('statement' in entry) || typeof entry.id !== 'number' || typeof entry.statement !== 'string') {
      throw new Error('Invalid hypothesis.');
    }
    return { id: entry.id, statement: entry.statement };
  });
}

const empty: Knowledge = { concepts: [], edges: [], reflections: [], lessons: [], hypotheses: [] };
const cacheKey = 'kido-wiki-v1';

export function getWikiConcepts(data: Knowledge): Concept[] {
  const merged = new Map<string, Concept>();
  for (const concept of data.concepts) {
    if (!merged.has(concept.id)) merged.set(concept.id, concept);
  }
  const labels = new Set([...merged.values()].map((concept) => concept.label.toLocaleLowerCase()));
  for (const lesson of data.lessons) {
    const label = lesson.content.match(/^@title\s+(.+)$/m)?.[1]?.trim() || lesson.name.replace(/\.(kog|kogbook)$/i, '');
    if (!label || labels.has(label.toLocaleLowerCase())) continue;
    const essence = lesson.content.split(/^::[ \t]*ESSENCE[ \t]*\r?$/im)[1];
    const description = essence?.split(/^::/m)[0].trim() || lesson.content;
    merged.set(`lesson:${lesson.name}`, { id: `lesson:${lesson.name}`, label, description, confidence: NaN, brain: -1 });
    labels.add(label.toLocaleLowerCase());
  }
  return [...merged.values()].filter((concept) => !isNoiseLabel(concept.label)).sort((a, b) => a.label.localeCompare(b.label));
}

export function useKnowledge() {
  const [data, setData] = useState<Knowledge>(empty);
  const [notice, setNotice] = useState('');

  useEffect(() => {
    let active = true;
    async function load() {
      let cached = empty;
      try {
        cached = { ...empty, ...await get<Partial<Knowledge>>(cacheKey) };
        if (active) setData(cached);
      } catch {
        if (active) setNotice('Offline cache is unavailable.');
      }
      const endpoints = ['/api/tree', '/api/reflections', '/api/lessons', '/api/hypotheses'] as const;
      const results = await Promise.allSettled(endpoints.map(async (url) => {
        let response = await fetch(url);
        if (url === '/api/hypotheses' && response.status === 404) response = await fetch('/api/proposals');
        if (!response.ok) throw new Error(`${url}: HTTP ${response.status}`);
        const value: unknown = await response.json();
        return url === '/api/hypotheses' ? parseHypotheses(value) : value;
      }));
      const tree = results[0].status === 'fulfilled' ? results[0].value : null;
      const reflections = results[1].status === 'fulfilled' ? results[1].value : null;
      const lessons = results[2].status === 'fulfilled' ? results[2].value : null;
      const hypotheses = results[3].status === 'fulfilled' ? results[3].value : null;
      const next: Knowledge = {
        concepts: tree && typeof tree === 'object' && 'concepts' in tree && Array.isArray(tree.concepts) ? tree.concepts : cached.concepts,
        edges: tree && typeof tree === 'object' && 'edges' in tree && Array.isArray(tree.edges) ? tree.edges : cached.edges,
        reflections: Array.isArray(reflections) ? reflections : cached.reflections,
        lessons: lessons && typeof lessons === 'object' && 'lessons' in lessons && Array.isArray(lessons.lessons) ? lessons.lessons : cached.lessons,
        hypotheses: Array.isArray(hypotheses) ? hypotheses : cached.hypotheses ?? [],
      };
      if (!active) return;
      setData(next);
      const failed = results.flatMap((result, index) => result.status === 'rejected' ? [endpoints[index]] : []);
      setNotice(failed.length ? `Using cached data: ${failed.join(', ')} unavailable.` : '');
      try {
        await set(cacheKey, next);
      } catch {
        if (active) setNotice('Could not save the offline cache.');
      }
    }
    void load();
    return () => { active = false; };
  }, []);

  return { data, notice };
}
