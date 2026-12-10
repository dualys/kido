import { useCallback, useEffect, useRef, useState } from 'react';
import { get, update } from 'idb-keyval';

export interface Seed { id: string; topic: string; error?: string }
const key = 'kido-wiki-seeds';

export function useSeeds() {
  const [seeds, setSeeds] = useState<Seed[]>([]);
  const [notice, setNotice] = useState('');
  const [ready, setReady] = useState(false);
  const syncing = useRef(false);
  const resyncRequested = useRef(false);

  const change = useCallback(async (fn: (items: Seed[]) => Seed[]) => {
    await update<Seed[]>(key, (items) => fn(items ?? []));
    setSeeds(await get<Seed[]>(key) ?? []);
  }, []);

  const sync = useCallback(async function synchronize() {
    if (!navigator.onLine) return;
    if (syncing.current) {
      resyncRequested.current = true;
      return;
    }
    syncing.current = true;
    try {
      const pending = await get<Seed[]>(key) ?? [];
      for (const seed of pending) {
        if (seed.error) continue;
        const current = await get<Seed[]>(key) ?? [];
        if (!current.some((item) => item.id === seed.id && !item.error)) continue;
        const response = await fetch('/api/seeds', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ id: seed.id, topic: seed.topic }),
        });
        const result: { state?: string; message?: string; error?: string } = await response.json();
        if (response.ok && result.state === 'submitted') {
          await change((items) => items.filter((item) => item.id !== seed.id));
          setNotice(`Graine « ${seed.topic} » confiée au moteur.`);
        } else if (result.state === 'retryable') {
          setNotice('Le moteur est occupé ; les graines seront réessayées.');
          break;
        } else {
          const error = result.message || result.error || `HTTP ${response.status}`;
          await change((items) => items.map((item) => item.id === seed.id ? { ...item, error } : item));
          setNotice('Une graine nécessite une vérification avant toute nouvelle tentative.');
        }
      }
    } catch (error) {
      setNotice(`Synchronisation des graines indisponible : ${error instanceof Error ? error.message : 'erreur inconnue'}`);
    } finally {
      syncing.current = false;
      if (resyncRequested.current) {
        resyncRequested.current = false;
        void synchronize();
      }
    }
  }, [change]);

  useEffect(() => {
    let active = true;
    void get<Seed[]>(key).then((value) => {
      if (active) { setSeeds(value ?? []); setReady(true); void sync(); }
    }).catch(() => { if (active) setNotice('Stockage local des graines indisponible.'); });
    const timer = window.setInterval(() => void sync(), 30000);
    window.addEventListener('online', sync);
    return () => { active = false; clearInterval(timer); window.removeEventListener('online', sync); };
  }, [sync]);

  async function add(topic: string) {
    try {
      await change((items) => [...items, { id: crypto.randomUUID(), topic }]);
      void sync();
      return true;
    } catch {
      setNotice('Impossible d’enregistrer la graine localement.');
      return false;
    }
  }

  async function remove(id: string) {
    try { await change((items) => items.filter((item) => item.id !== id)); }
    catch { setNotice('Impossible de supprimer la graine locale.'); }
  }

  return { seeds, notice, ready, add, remove };
}
