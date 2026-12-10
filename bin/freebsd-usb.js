function blocks(output) {
  return output.split(/(?=^Geom name:\s*)/m).filter((block) => /^Geom name:/m.test(block));
}

function field(block, name) {
  return block.match(new RegExp(`^\\s*(?:\\d+\\.\\s*)?${name}:\\s*(.*)$`, 'm'))?.[1]?.trim() ?? '';
}

export function parseFreeBsdUsb(cam, geomDisks, geomParts, mountOutput) {
  const usbBuses = new Set();
  for (const line of cam.split('\n')) {
    const match = line.match(/^scbus(\d+) on umass-sim\d+ bus \d+:/);
    if (match) usbBuses.add(match[1]);
  }
  const usbNames = new Set();
  for (const line of cam.split('\n')) {
    const match = line.match(/\bat scbus(\d+) target \d+ lun [0-9a-f]+ \(([^)]+)\)/i);
    if (!match || !usbBuses.has(match[1])) continue;
    for (const name of match[2].split(',').map((item) => item.trim())) {
      if (/^da\d+$/.test(name)) usbNames.add(name);
    }
  }
  const mounts = new Map();
  for (const line of mountOutput.split('\n')) {
    const [source, target] = line.trim().split(/\s+/);
    if (!source?.startsWith('/dev/') || !target) continue;
    const decode = (value) => value.replace(/\\([0-7]{3})/g, (_, octal) => String.fromCharCode(parseInt(octal, 8)));
    const key = decode(source);
    mounts.set(key, [...(mounts.get(key) ?? []), decode(target)]);
  }
  const diskInfo = new Map();
  for (const block of blocks(geomDisks)) {
    const name = field(block, 'Geom name');
    if (!usbNames.has(name)) continue;
    const size = Number(field(block, 'Mediasize').split(' ')[0]);
    const serial = field(block, 'ident');
    if (!Number.isSafeInteger(size) || size <= 0) continue;
    diskInfo.set(name, { name, path: `/dev/${name}`, size, serial: serial === '(null)' ? '' : serial, mountpoints: mounts.get(`/dev/${name}`) ?? [], canFlash: false });
  }
  const devices = [];
  for (const block of blocks(geomParts)) {
    const parent = field(block, 'Geom name');
    if (!diskInfo.has(parent)) continue;
    const providerSection = block.split(/^\s*Providers:\s*$/m)[1]?.split(/^\s*Consumers:\s*$/m)[0] ?? '';
    const providers = providerSection.split(/(?=^\s*\d+\.\s+Name:)/m);
    for (const provider of providers) {
      const name = field(provider, 'Name');
      if (!new RegExp(`^${parent}(?:p\\d+|s\\d+[a-h]?)$`).test(name)) continue;
      const size = Number(field(provider, 'Mediasize').split(' ')[0]);
      if (!Number.isSafeInteger(size) || size <= 0) continue;
      const devicePath = `/dev/${name}`;
      const mountpoints = mounts.get(devicePath) ?? [];
      devices.push({ name, path: devicePath, parent, size, type: 'part', mountpoints, filesystem: field(provider, 'type'), majorMinor: '', canFormat: false });
      diskInfo.get(parent).mountpoints.push(...mountpoints);
    }
  }
  return {
    devices,
    disks: [...diskInfo.values()],
    warning: 'FreeBSD disks are listed read-only: exclusive GEOM access cannot be guaranteed.',
  };
}
