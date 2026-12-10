import { useEffect, useMemo, useState } from 'react';
import { Download, HardDrive, LoaderCircle } from 'lucide-react';
import { LOCAL_TOOLS_BASE_URL } from '../config';
import { ReleasesManager } from './ReleasesManager';

interface RawConcept {
  id: string;
  brain: number;
  [key: string]: unknown;
}

interface RawEdge {
  from: string;
  to: string;
  [key: string]: unknown;
}

interface ExportJob {
  id: string;
  status: 'queued' | 'running' | 'ready' | 'error';
  progress: number;
  error?: string;
  expiresAt?: number;
}

const BRAIN_BRANCHES = Array.from({ length: 8 }, (_, index) => `Brain ${index + 1}`);
const CACHE_KEYS = [
  'kog_last_research_v2',
  'kog_last_proposals',
  'kog_last_reflections',
  'kog_last_night_v2',
  'kog_last_morning_v2',
  'kog_last_brains',
  'kog_last_status',
];

async function responseError(response: Response) {
  const body: { error?: string } = await response.json().catch(() => ({}));
  return body.error || `Local server returned HTTP ${response.status}.`;
}

function readArray<T>(key: string): T[] {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(key) || 'null');
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function KnowledgeImagePage({ onBack }: { onBack: () => void }) {
  const [sizeMiB, setSizeMiB] = useState(512);
  const [selectedBranches, setSelectedBranches] = useState<string[]>(BRAIN_BRANCHES);
  const [job, setJob] = useState<ExportJob | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const activeJobId = job?.id;
  const activeJobStatus = job?.status;

  const concepts = useMemo(() => readArray<RawConcept>('kog_tree_concepts'), []);
  const edges = useMemo(() => readArray<RawEdge>('kog_tree_edges'), []);
  const branchesAvailable = useMemo(() => {
    const availableBrains = new Set(
      concepts
        .map((concept) => concept.brain)
        .filter((brain) => Number.isInteger(brain) && brain >= 0 && brain < 8)
        .map((brain) => brain + 1),
    );
    return BRAIN_BRANCHES.filter((branch) => availableBrains.has(Number(branch.slice(6))));
  }, [concepts]);
  const activeBranches = selectedBranches.filter((branch) => branchesAvailable.includes(branch));

  useEffect(() => {
    if (!activeJobId || !activeJobStatus || !['queued', 'running'].includes(activeJobStatus)) return;
    let active = true;
    const poll = async () => {
      try {
        const response = await fetch(`${LOCAL_TOOLS_BASE_URL}/export/img/${activeJobId}`);
        if (!response.ok) throw new Error(await responseError(response));
        const latest: ExportJob = await response.json();
        if (active) setJob(latest);
      } catch (pollError) {
        if (active) {
          setError(pollError instanceof Error ? pollError.message : 'Unable to read export progress.');
          setJob((current) => current ? { ...current, status: 'error' } : current);
        }
      }
    };
    const timer = window.setInterval(() => void poll(), 1200);
    void poll();
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [activeJobId, activeJobStatus]);

  function toggleBranch(branch: string) {
    setSelectedBranches((current) =>
      current.includes(branch) ? current.filter((value) => value !== branch) : [...current, branch],
    );
  }

  async function startExport() {
    if (activeBranches.length === 0) {
      setError('Select at least one Knowledge Tree branch.');
      return;
    }

    const includedBrainIds = new Set(activeBranches.map((branch) => Number(branch.slice(6)) - 1));
    const includedConcepts = concepts.filter((concept) => includedBrainIds.has(concept.brain));
    const conceptIds = new Set(includedConcepts.map((concept) => concept.id));
    const includedEdges = edges.filter((edge) => conceptIds.has(edge.from) && conceptIds.has(edge.to));
    const cache: Record<string, unknown> = {};
    for (const key of CACHE_KEYS) {
      const value = localStorage.getItem(key);
      if (value !== null) {
        try {
          cache[key] = JSON.parse(value);
        } catch {
          cache[key] = value;
        }
      }
    }

    setBusy(true);
    setError('');
    setJob(null);
    try {
      const response = await fetch(`${LOCAL_TOOLS_BASE_URL}/export/img`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sizeMiB,
          branches: activeBranches,
          exportData: { tree: { concepts: includedConcepts, edges: includedEdges }, cache },
        }),
      });
      if (!response.ok) throw new Error(await responseError(response));
      const created: { id: string; status: ExportJob['status'] } = await response.json();
      setJob({ id: created.id, status: created.status, progress: 0 });
    } catch (exportError) {
      setError(exportError instanceof Error ? exportError.message : 'Unable to start the disk image export.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="mx-auto w-full max-w-5xl space-y-4">
      <header className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-zinc-800 bg-[#12151C] p-4">
        <div>
          <h1 className="text-xl font-semibold text-zinc-100">Knowledge Tree image export</h1>
          <p className="mt-1 text-sm text-zinc-400">Create a data disk image containing selected Knowledge Tree branches and locally cached Kido data.</p>
        </div>
        <button type="button" onClick={onBack} className="rounded border border-zinc-700 px-3 py-2 text-sm hover:bg-zinc-800">
          Back
        </button>
      </header>

      <div className="flex items-start gap-2 rounded-md border border-sky-900/70 bg-sky-950/30 p-3 text-sm text-sky-100">
        <HardDrive className="mt-0.5 h-4 w-4 shrink-0" />
        <p>
          The result is a standalone FAT32 <code className="font-mono">.img</code> data disk you can attach to a QEMU VM; it is not a bootable operating-system image. Generation requires <code className="font-mono">qemu-img</code> and <code className="font-mono">mtools</code> on this host.
        </p>
      </div>

      {error && <p role="alert" className="rounded-md border border-red-800 bg-red-950/50 p-3 text-sm text-red-200">{error}</p>}

      <section className="space-y-4 rounded-lg border border-zinc-800 bg-[#12151C] p-4">
        <div>
          <h2 className="mb-2 font-semibold text-zinc-100">Knowledge Tree branches</h2>
          {branchesAvailable.length === 0 ? (
            <p className="text-sm text-zinc-500">No cached Knowledge Tree branches are available yet. Load the Knowledge Tree before exporting.</p>
          ) : (
            <div className="grid gap-2 sm:grid-cols-2 md:grid-cols-4">
              {branchesAvailable.map((branch) => (
                <label key={branch} className="flex items-center gap-2 rounded border border-zinc-800 bg-[#0B0D11] px-3 py-2 text-sm text-zinc-300">
                  <input
                    type="checkbox"
                    checked={selectedBranches.includes(branch)}
                    onChange={() => toggleBranch(branch)}
                  />
                  {branch}
                </label>
              ))}
            </div>
          )}
        </div>

        <label className="flex flex-wrap items-center gap-3 text-sm text-zinc-300">
          Image size
          <input
            type="number"
            min={64}
            max={4096}
            step={64}
            value={sizeMiB}
            onChange={(event) => setSizeMiB(Number(event.target.value))}
            className="w-32 rounded border border-zinc-700 bg-[#0B0D11] px-3 py-2 text-zinc-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-sky-400"
          />
          <span className="text-zinc-500">MiB (64–4096)</span>
        </label>

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            disabled={busy || Boolean(job && ['queued', 'running'].includes(job.status)) || activeBranches.length === 0}
            onClick={() => void startExport()}
            className="inline-flex items-center gap-2 rounded-md border border-sky-800 bg-sky-950/50 px-3 py-2 text-sm text-sky-200 hover:bg-sky-900/60 disabled:opacity-50"
          >
            {job && ['queued', 'running'].includes(job.status) ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <HardDrive className="h-4 w-4" />}
            Generate .img
          </button>
          <span className="text-xs text-zinc-500">{concepts.length} cached concepts · {edges.length} cached relations</span>
        </div>

        {job && (
          <div className="space-y-2" aria-live="polite">
            <div className="flex justify-between text-xs text-zinc-400">
              <span>Export {job.status}</span><span>{job.progress}%</span>
            </div>
            <progress className="h-2 w-full accent-sky-400" max={100} value={job.progress} />
            {job.status === 'ready' && (
              <a
                href={`${LOCAL_TOOLS_BASE_URL}/export/img/${job.id}/download`}
                className="inline-flex items-center gap-2 rounded border border-emerald-800 px-3 py-2 text-sm text-emerald-200 hover:bg-emerald-950/50"
              >
                <Download className="h-4 w-4" /> Download .img
              </a>
            )}
            {job.status === 'error' && (
              <p role="alert" className="text-sm text-red-300">{job.error || error || 'Image generation failed.'}</p>
            )}
            {job.expiresAt && <p className="text-xs text-zinc-500">Download expires at {new Date(job.expiresAt).toLocaleTimeString('en-US')}.</p>}
          </div>
        )}
      </section>
      <ReleasesManager jobId={job?.status === 'ready' ? job.id : undefined} />
    </section>
  );
}
