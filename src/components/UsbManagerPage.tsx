import { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, HardDrive, RefreshCw } from 'lucide-react';
import { LOCAL_TOOLS_BASE_URL } from '../config';

interface UsbDevice {
  name: string;
  path: string;
  parent: string;
  size: string;
  mountpoints: string[];
  filesystem: string;
  canFormat: boolean;
}

async function responseError(response: Response) {
  const body: { error?: string } = await response.json().catch(() => ({}));
  return body.error || `Local server returned HTTP ${response.status}.`;
}

export function UsbManagerPage({ onBack }: { onBack: () => void }) {
  const [devices, setDevices] = useState<UsbDevice[]>([]);
  const [filesystemByDevice, setFilesystemByDevice] = useState<Record<string, string>>({});
  const [busyDevice, setBusyDevice] = useState('');
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [warning, setWarning] = useState('');

  const refresh = useCallback(async () => {
    const response = await fetch(`${LOCAL_TOOLS_BASE_URL}/system/usb`);
    if (!response.ok) throw new Error(await responseError(response));
    const body: { devices: UsbDevice[]; warning?: string } = await response.json();
    setDevices(body.devices);
    setWarning(body.warning ?? '');
  }, []);

  useEffect(() => {
    async function initialLoad() {
      try {
        await refresh();
      } catch (loadError) {
        setError(loadError instanceof Error ? loadError.message : 'Unable to list removable USB devices.');
      }
    }
    void initialLoad();
  }, [refresh]);

  async function format(device: UsbDevice) {
    const name = device.path.split('/').at(-1) || '';
    if (!window.confirm(`WARNING: Formatting ${device.path} will permanently erase its data. Continue to the name check?`)) return;
    const typed = window.prompt(`Type the exact device name "${name}" to continue:`);
    if (typed !== name) {
      setError('Device name did not match. No changes were made.');
      return;
    }
    if (!window.confirm(`Final confirmation: erase ${device.path} and format it as ${filesystemByDevice[device.path] || 'exFAT'}?`)) return;

    setBusyDevice(device.path);
    setError('');
    setMessage('');
    try {
      const response = await fetch(`${LOCAL_TOOLS_BASE_URL}/system/usb/format`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          device: device.path,
          filesystem: filesystemByDevice[device.path] || 'exFAT',
          confirmationName: typed,
          confirmErase: true,
        }),
      });
      if (!response.ok) throw new Error(await responseError(response));
      setMessage(`${device.path} was formatted successfully.`);
      await refresh();
    } catch (formatError) {
      setError(formatError instanceof Error ? formatError.message : 'USB formatting failed.');
    } finally {
      setBusyDevice('');
    }
  }

  return (
    <section className="mx-auto w-full max-w-6xl space-y-4">
      <header className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-zinc-800 bg-[#12151C] p-4">
        <div>
          <h1 className="text-xl font-semibold text-zinc-100">USB device management</h1>
          <p className="mt-1 text-sm text-zinc-400">
            Only detected removable USB partitions are shown. Formatting is destructive and never uses sudo.
          </p>
        </div>
        <div className="flex gap-2">
          <button
            type="button"
            disabled={Boolean(busyDevice)}
            onClick={() => void refresh().catch((loadError: Error) => setError(loadError.message))}
            className="inline-flex items-center gap-2 rounded border border-zinc-700 px-3 py-2 text-sm hover:bg-zinc-800 disabled:opacity-50"
          >
            <RefreshCw className="h-4 w-4" /> Refresh
          </button>
          <button type="button" onClick={onBack} className="rounded border border-zinc-700 px-3 py-2 text-sm hover:bg-zinc-800">
            Back
          </button>
        </div>
      </header>

      <div className="flex items-start gap-2 rounded-md border border-amber-800/70 bg-amber-950/40 p-3 text-sm text-amber-100">
        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
        <p>Before formatting, Kido asks for confirmation, the exact device name, and a final confirmation. The server independently rechecks that the partition is on an eligible removable device.</p>
      </div>
      {error && <p role="alert" className="rounded-md border border-red-800 bg-red-950/50 p-3 text-sm text-red-200">{error}</p>}
      {warning && <p role="status" className="rounded-md border border-amber-800 bg-amber-950/50 p-3 text-sm text-amber-200">{warning}</p>}
      {message && <p role="status" className="rounded-md border border-emerald-800 bg-emerald-950/50 p-3 text-sm text-emerald-200">{message}</p>}

      <section className="overflow-hidden rounded-lg border border-zinc-800 bg-[#12151C]">
        <div className="border-b border-zinc-800 px-4 py-3">
          <h2 className="font-semibold text-zinc-100">Detected removable partitions</h2>
        </div>
        {devices.length === 0 ? (
          <p className="p-6 text-center text-sm text-zinc-500">No eligible removable USB partitions were detected.</p>
        ) : (
          <ul className="divide-y divide-zinc-800/70">
            {devices.map((device) => (
              <li key={device.path} className="flex flex-col gap-3 p-4 lg:flex-row lg:items-center lg:justify-between">
                <div className="flex min-w-0 items-start gap-3">
                  <HardDrive className="mt-1 h-4 w-4 shrink-0 text-sky-300" />
                  <div className="min-w-0">
                    <p className="font-mono text-sm text-zinc-100">{device.name} <span className="text-zinc-500">({device.path})</span></p>
                    <p className="mt-1 text-xs text-zinc-400">
                      Disk {device.parent} · {Number.isFinite(Number(device.size)) ? `${(Number(device.size) / 1024 ** 3).toFixed(1)} GiB` : device.size} · {device.filesystem || 'unknown filesystem'} · {device.mountpoints.join(', ') || 'not mounted'}
                    </p>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <select
                    value={filesystemByDevice[device.path] || 'exFAT'}
                    onChange={(event) => setFilesystemByDevice((current) => ({ ...current, [device.path]: event.target.value }))}
                    aria-label={`Filesystem for ${device.path}`}
                    className="text-sm"
                  >
                    <option value="exFAT">exFAT</option>
                    <option value="FAT32">FAT32</option>
                    <option value="ext4">ext4</option>
                  </select>
                  <button
                    type="button"
                    disabled={Boolean(busyDevice) || !device.canFormat}
                    onClick={() => void format(device)}
                    className="rounded border border-red-800 bg-red-950/50 px-3 py-2 text-sm text-red-200 hover:bg-red-900/60 disabled:opacity-50"
                  >
                    {busyDevice === device.path ? 'Formatting…' : 'Unmount & format'}
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </section>
  );
}
