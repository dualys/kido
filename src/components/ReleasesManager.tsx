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
        if (active) setError(err instanceof Error ? err.message : 'Could not load releases.');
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
      setMessage('Operation completed.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Operation failed.');
    } finally {
      setBusy(false);
    }
  }

  function flash(release: Release) {
    const disk = disks.find((item) => item.path === device);
    if (!disk) { setError('Select a detected USB drive.'); return; }
    if (!window.confirm(`All data on ${disk.path} will be erased. Mounted volumes will be unmounted. Continue?`)) return;
    const first = window.prompt(`Enter ${disk.name} to confirm:`);
    if (first === null) return;
    const second = window.prompt(`Enter ${disk.name} again:`);
    if (second === null) return;
    if (first !== disk.name || second !== disk.name) { setError('The names do not match; nothing was written.'); return; }
    void request('/api/system/usb/flash', 'POST', { device: disk.path, image: release.name, confirmationName: first, confirmationAgain: second, confirmErase: true });
  }

  return <section className="wiki-panel space-y-3">
    <h2 className="text-lg font-semibold">QEMU Releases</h2>
    <p className="text-sm text-zinc-400">Create a persistent release from a completed export. Its name uses the first day of the UTC month.</p>
    {error && <p role="alert" className="text-red-300">{error}</p>}
    {message && <p role="status" className="text-emerald-300">{message}</p>}
    <div className="flex flex-wrap gap-3 items-center">
      {tagOptions.map((tag) => <label key={tag}><input type="checkbox" checked={tags.includes(tag)} onChange={(e) => setTags(e.target.checked ? [...tags, tag] : tags.filter((value) => value !== tag))} /> {tag}</label>)}
      <input className="wiki-input max-w-48" aria-label="Custom suffix" placeholder="Optional suffix" value={suffix} onChange={(e) => setSuffix(e.target.value)} />
      <button className="wiki-button" disabled={!jobId || busy} onClick={() => void request('/api/system/releases', 'POST', { jobId, tags, customName: suffix })}>Create from export</button>
    </div>
    {!jobId && <p className="text-xs text-zinc-500">Generate an image first.</p>}
    <div className="flex flex-wrap gap-2 items-center">
      <button className="wiki-button" disabled={busy} onClick={() => void refreshDisks().catch((err: Error) => setError(err.message))}>Detect USB drives</button>
      <select aria-label="USB drive to flash" value={device} onChange={(event) => setDevice(event.target.value)}>
        <option value="">Choose a USB drive</option>
        {disks.map((disk) => <option key={disk.path} value={disk.path} disabled={!disk.canFlash}>{disk.path} · {(disk.size / 1024 ** 3).toFixed(1)} GiB{disk.canFlash ? '' : ' · read-only'}</option>)}
      </select>
    </div>
    <ul className="space-y-3">{releases.map((release) => <li key={release.name} className="border-t border-zinc-700 pt-3 space-y-2">
      <p><code>{release.name}</code> · {release.sizeMiB} MiB · {release.tags.join(', ') || 'no tags'}</p>
      <div className="flex flex-wrap gap-2">
        {tagOptions.map((tag) => <label key={tag}><input type="checkbox" disabled={busy} checked={release.tags.includes(tag)} onChange={(e) => void request(`/api/system/releases/${encodeURIComponent(release.name)}/tags`, 'POST', { tags: e.target.checked ? [...release.tags, tag] : release.tags.filter((value) => value !== tag) })} /> {tag}</label>)}
        <button className="wiki-button" disabled={busy} onClick={() => void request(`/api/system/releases/${encodeURIComponent(release.name)}/rebuild`, 'POST')}>Rebuild</button>
        <button className="wiki-button text-amber-300" disabled={busy || !device} onClick={() => flash(release)}>Flash USB</button>
        <button className="wiki-button text-red-300" disabled={busy} onClick={() => { if (window.confirm(`Permanently delete ${release.name}?`)) void request(`/api/system/releases/${encodeURIComponent(release.name)}`, 'DELETE'); }}>Delete</button>
      </div>
    </li>)}</ul>
  </section>;
}
