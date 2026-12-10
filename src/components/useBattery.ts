import { useEffect, useState } from 'react';

interface BatteryManager extends EventTarget {
  level: number;
  charging: boolean;
  dischargingTime: number;
}

export function useBattery() {
  const [battery, setBattery] = useState<{ level: number; charging: boolean; seconds: number } | null>(null);

  useEffect(() => {
    let active = true;
    let source: BatteryManager | undefined;
    const update = () => {
      if (active && source) setBattery({ level: source.level, charging: source.charging, seconds: source.dischargingTime });
    };
    const api = navigator as Navigator & { getBattery?: () => Promise<BatteryManager> };
    if (api.getBattery) {
      void api.getBattery().then((result) => {
        if (!active) return;
        source = result;
        update();
        source.addEventListener('levelchange', update);
        source.addEventListener('chargingchange', update);
        source.addEventListener('dischargingtimechange', update);
      }).catch(() => {
        if (active) setBattery(null);
      });
    }
    return () => {
      active = false;
      source?.removeEventListener('levelchange', update);
      source?.removeEventListener('chargingchange', update);
      source?.removeEventListener('dischargingtimechange', update);
    };
  }, []);

  return battery;
}
