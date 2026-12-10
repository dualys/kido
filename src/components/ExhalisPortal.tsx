import { useCallback, useEffect, useRef, useState } from 'react';
import { FileText, FolderOpen, RefreshCw, ShieldCheck, Trash2 } from 'lucide-react';
import { LOCAL_TOOLS_BASE_URL } from '../config';

interface AuthorizedFile {
  id: string;
  name: string;
  relativePath: string;
  size: number;
  status: string;
  createdAt: string;
}

const MAX_FILE_BYTES = 10 * 1024 * 1024;
const MAX_AUDIO_BYTES = 50 * 1024 * 1024;
const MAX_TOTAL_BYTES = MAX_AUDIO_BYTES;
const audioPattern = /\.(mp3|ogg|flac|wav|opus|m4a)$/i;

async function encodeFile(file: File) {
  const bytes = new Uint8Array(await file.arrayBuffer());
  let binary = '';
  for (let offset = 0; offset < bytes.length; offset += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + 0x8000));
  }
  return btoa(binary);
}

async function responseError(response: Response) {
  const body: { error?: string } = await response.json().catch(() => ({}));
  return body.error || `Local server returned HTTP ${response.status}.`;
}

export function ExhalisPortal({ onBack }: { onBack: () => void }) {
  const [files, setFiles] = useState<AuthorizedFile[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const fileInput = useRef<HTMLInputElement>(null);
  const folderInput = useRef<HTMLInputElement>(null);

  const loadFiles = useCallback(async () => {
    const response = await fetch(`${LOCAL_TOOLS_BASE_URL}/exhalis/files`);
    if (!response.ok) throw new Error(await responseError(response));
    const body: { files: AuthorizedFile[] } = await response.json();
    setFiles(body.files);
  }, []);

  useEffect(() => {
    async function initialLoad() {
      try {
        await loadFiles();
      } catch (loadError) {
        setError(loadError instanceof Error ? loadError.message : 'Unable to load authorized files.');
      }
    }
    void initialLoad();
  }, [loadFiles]);

  async function authorizeFiles(fileList: FileList | null) {
    if (!fileList?.length) return;
    const selected = Array.from(fileList);
    const total = selected.reduce((sum, file) => sum + file.size, 0);
    if (selected.some((file) => file.size > (audioPattern.test(file.name) ? MAX_AUDIO_BYTES : MAX_FILE_BYTES))) {
      setError('Documents must be 10 MiB or smaller. Audio files must be 50 MiB or smaller.');
      return;
    }
    if (total > MAX_TOTAL_BYTES) {
      setError('The combined selection must be 50 MiB or smaller.');
      return;
    }

    setBusy(true);
    setError('');
    try {
      const payload = await Promise.all(selected.map(async (file) => ({
        relativePath: file.webkitRelativePath || file.name,
        content: await encodeFile(file),
      })));
      const response = await fetch(`${LOCAL_TOOLS_BASE_URL}/exhalis/files`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ files: payload }),
      });
      if (!response.ok) throw new Error(await responseError(response));
      await loadFiles();
    } catch (uploadError) {
      setError(uploadError instanceof Error ? uploadError.message : 'Unable to authorize the selected files.');
    } finally {
      setBusy(false);
      if (fileInput.current) fileInput.current.value = '';
      if (folderInput.current) folderInput.current.value = '';
    }
  }

  async function revoke(id: string) {
    if (!window.confirm('Revoke access and remove Kido’s stored copy of this selected file?')) return;
    setBusy(true);
    setError('');
    try {
      const response = await fetch(`${LOCAL_TOOLS_BASE_URL}/exhalis/files/${id}`, { method: 'DELETE' });
      if (!response.ok) throw new Error(await responseError(response));
      setFiles((current) => current.filter((file) => file.id !== id));
    } catch (revokeError) {
      setError(revokeError instanceof Error ? revokeError.message : 'Unable to revoke this file.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="mx-auto w-full max-w-6xl space-y-4">
      <header className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-zinc-800 bg-[#12151C] p-4">
        <div>
          <h1 className="text-xl font-semibold text-zinc-100">Exhalis Portal</h1>
          <p className="mt-1 max-w-3xl text-sm text-zinc-400">
            Authorize only selected files or folders. Kido stores a private copy of the supported documents below;
            your other local files are never enumerated or read.
          </p>
          <p className="mt-1 max-w-3xl text-xs text-amber-200/80">
            “Authorized” means locally available to Kido, not ingested by Kōgnitara; this project currently has no document-ingestion API.
          </p>
        </div>
        <button type="button" onClick={onBack} className="rounded border border-zinc-700 px-3 py-2 text-sm hover:bg-zinc-800">
          Back to dashboard
        </button>
      </header>

      <div className="rounded-lg border border-emerald-900/70 bg-[#12151C] p-4">
        <div className="mb-3 flex items-start gap-2 text-sm text-emerald-200">
          <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0" />
          <p>
            Allowed formats: TXT, MD, PDF, JSON, CSV, MP3, OGG, FLAC, WAV, OPUS, M4A. Audio plays in the Nocturne player. Hidden paths and traversal are rejected server-side.
            Limits: 10 MiB per document, 50 MiB per audio file, 50 MiB per selection.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={busy}
            onClick={() => fileInput.current?.click()}
            className="inline-flex items-center gap-2 rounded-md border border-sky-800 bg-sky-950/50 px-3 py-2 text-sm text-sky-200 hover:bg-sky-900/60 disabled:opacity-50"
          >
            <FileText className="h-4 w-4" /> Select files
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => folderInput.current?.click()}
            className="inline-flex items-center gap-2 rounded-md border border-sky-800 bg-sky-950/50 px-3 py-2 text-sm text-sky-200 hover:bg-sky-900/60 disabled:opacity-50"
          >
            <FolderOpen className="h-4 w-4" /> Select a folder
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => void loadFiles().catch((loadError: Error) => setError(loadError.message))}
            className="inline-flex items-center gap-2 rounded-md border border-zinc-700 px-3 py-2 text-sm text-zinc-300 hover:bg-zinc-800 disabled:opacity-50"
          >
            <RefreshCw className="h-4 w-4" /> Refresh
          </button>
          <input
            ref={fileInput}
            className="sr-only"
            type="file"
            multiple
            accept=".txt,.md,.pdf,.json,.csv,.mp3,.ogg,.flac,.wav,.opus,.m4a"
            onChange={(event) => void authorizeFiles(event.target.files)}
            aria-label="Select files to authorize"
          />
          <input
            ref={folderInput}
            className="sr-only"
            type="file"
            multiple
            webkitdirectory=""
            accept=".txt,.md,.pdf,.json,.csv,.mp3,.ogg,.flac,.wav,.opus,.m4a"
            onChange={(event) => void authorizeFiles(event.target.files)}
            aria-label="Select a folder to authorize"
          />
        </div>
      </div>

      {error && (
        <p role="alert" className="rounded-md border border-red-800 bg-red-950/50 p-3 text-sm text-red-200">
          {error}
        </p>
      )}

      <section className="overflow-hidden rounded-lg border border-zinc-800 bg-[#12151C]">
        <div className="flex items-center justify-between border-b border-zinc-800 px-4 py-3">
          <h2 className="font-semibold text-zinc-100">Authorized files</h2>
          <span className="font-mono text-xs text-zinc-400">{files.length}</span>
        </div>
        {files.length === 0 ? (
          <p className="p-6 text-center text-sm text-zinc-500">No files have been explicitly authorized.</p>
        ) : (
          <ul className="divide-y divide-zinc-800/70">
            {files.map((file) => (
              <li key={file.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
                <div className="flex min-w-0 items-center gap-3">
                  <FileText className="h-4 w-4 shrink-0 text-zinc-500" />
                  <div className="min-w-0">
                    <a
                      href={`${LOCAL_TOOLS_BASE_URL}/exhalis/files/${file.id}/content`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="block truncate text-sm text-zinc-200 underline decoration-zinc-700 underline-offset-2 hover:text-sky-200"
                      title={file.relativePath}
                    >
                      {file.relativePath}
                    </a>
                    <p className="mt-0.5 text-xs text-zinc-500">
                      {file.status} · {(file.size / 1024).toFixed(1)} KiB · {new Date(file.createdAt).toLocaleString('en-US')}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void revoke(file.id)}
                  className="inline-flex items-center gap-1.5 rounded border border-red-900/70 px-2.5 py-1.5 text-xs text-red-300 hover:bg-red-950/60 disabled:opacity-50"
                >
                  <Trash2 className="h-3.5 w-3.5" /> Revoke access
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </section>
  );
}
