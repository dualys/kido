import { useCallback, useEffect, useState } from 'react';

interface Release { name: string; tags: string[]; createdAt: string; sizeMiB: number }
interface UsbDisk { name: string; path: string; size: number; mountpoints: string[]; canFlash: boolean }
const tagOptions = ['monthly', 'latest', 'custom'];

export function ReleasesManager({ jobId }: { jobId?: string }) {
  const [releases, setReleases] = useState<Release[]>([]);
  const [tags, setTags] = useState<string[]>(['monthly', 'latest']);
  const [suffix, setSuffix] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [disks, setDisks] = useState<UsbDisk[]>([]);
  const [device, setDevice] = useState('');

  const refresh = useCallback(async () => {
    const response = await fetch('/api/system/releases');
    const body: { releases?: Release[]; error?: string } = await response.json();
    if (!response.ok || !body.releases) throw new Error(body.error || `HTTP ${response.status}`);
    setReleases(body.releases);
  }, []);

  const refreshDisks = useCallback(async () => {
    const response = await fetch('/api/system/usb');
    const body: { disks?: UsbDisk[]; error?: string } = await response.json();
    if (!response.ok || !body.disks) throw new Error(body.error || `HTTP ${response.status}`);
    setDisks(body.disks);
  }, []);

  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const response = await fetch('/api/system/releases');
        const body: { releases?: Release[]; error?: string } = await response.json();
        if (!response.ok || !body.releases) throw new Error(body.error || `HTTP ${response.status}`);
        if (active) setReleases(body.releases);
      } catch (err) {
        if (active) setError(err instanceof Error ? err.message : 'Chargement impossible.');
      }
    }
    void load();
    return () => { active = false; };
  }, []);

  async function request(url: string, method: 'POST' | 'DELETE', body?: object) {
    setBusy(true);
    setError('');
    setMessage('');
    try {
      const response = await fetch(url, { method, headers: { 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
      const result: { error?: string } = await response.json();
      if (!response.ok) throw new Error(result.error || `HTTP ${response.status}`);
      await refresh();
      setMessage('Opération terminée.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Opération impossible.');
    } finally {
      setBusy(false);
    }
  }

  function flash(release: Release) {
    const disk = disks.find((item) => item.path === device);
    if (!disk) { setError('Sélectionnez un disque USB détecté.'); return; }
    if (!window.confirm(`Toutes les données de ${disk.path} seront détruites. Les volumes montés seront démontés. Continuer ?`)) return;
    const first = window.prompt(`Saisissez ${disk.name} pour confirmer :`);
    if (first === null) return;
    const second = window.prompt(`Saisissez une seconde fois ${disk.name} :`);
    if (second === null) return;
    if (first !== disk.name || second !== disk.name) { setError('Les noms ne correspondent pas ; aucune écriture effectuée.'); return; }
    void request('/api/system/usb/flash', 'POST', { device: disk.path, image: release.name, confirmationName: first, confirmationAgain: second, confirmErase: true });
  }

  return <section className="wiki-panel space-y-3">
    <h2 className="text-lg font-semibold">Releases QEMU</h2>
    <p className="text-sm text-zinc-400">Créez une release persistante à partir d’un export terminé. Le nom utilise le premier jour du mois UTC.</p>
    {error && <p role="alert" className="text-red-300">{error}</p>}
    {message && <p role="status" className="text-emerald-300">{message}</p>}
    <div className="flex flex-wrap gap-3 items-center">
      {tagOptions.map((tag) => <label key={tag}><input type="checkbox" checked={tags.includes(tag)} onChange={(e) => setTags(e.target.checked ? [...tags, tag] : tags.filter((value) => value !== tag))} /> {tag}</label>)}
      <input className="wiki-input max-w-48" aria-label="Suffixe personnalisé" placeholder="Suffixe facultatif" value={suffix} onChange={(e) => setSuffix(e.target.value)} />
      <button className="wiki-button" disabled={!jobId || busy} onClick={() => void request('/api/system/releases', 'POST', { jobId, tags, customName: suffix })}>Créer depuis l’export</button>
    </div>
    {!jobId && <p className="text-xs text-zinc-500">Générez d’abord une image.</p>}
    <div className="flex flex-wrap gap-2 items-center">
      <button className="wiki-button" disabled={busy} onClick={() => void refreshDisks().catch((err: Error) => setError(err.message))}>Détecter les disques USB</button>
      <select aria-label="Disque USB à flasher" value={device} onChange={(event) => setDevice(event.target.value)}>
        <option value="">Choisir un disque USB</option>
        {disks.map((disk) => <option key={disk.path} value={disk.path} disabled={!disk.canFlash}>{disk.path} · {(disk.size / 1024 ** 3).toFixed(1)} Gio{disk.canFlash ? '' : ' · lecture seule'}</option>)}
      </select>
    </div>
    <ul className="space-y-3">{releases.map((release) => <li key={release.name} className="border-t border-zinc-700 pt-3 space-y-2">
      <p><code>{release.name}</code> · {release.sizeMiB} MiB · {release.tags.join(', ') || 'sans tag'}</p>
      <div className="flex flex-wrap gap-2">
        {tagOptions.map((tag) => <label key={tag}><input type="checkbox" disabled={busy} checked={release.tags.includes(tag)} onChange={(e) => void request(`/api/system/releases/${encodeURIComponent(release.name)}/tags`, 'POST', { tags: e.target.checked ? [...release.tags, tag] : release.tags.filter((value) => value !== tag) })} /> {tag}</label>)}
        <button className="wiki-button" disabled={busy} onClick={() => void request(`/api/system/releases/${encodeURIComponent(release.name)}/rebuild`, 'POST')}>Reconstruire</button>
        <button className="wiki-button text-amber-300" disabled={busy || !device} onClick={() => flash(release)}>Flasher USB</button>
        <button className="wiki-button text-red-300" disabled={busy} onClick={() => { if (window.confirm(`Supprimer définitivement ${release.name} ?`)) void request(`/api/system/releases/${encodeURIComponent(release.name)}`, 'DELETE'); }}>Supprimer</button>
      </div>
    </li>)}</ul>
  </section>;
}
