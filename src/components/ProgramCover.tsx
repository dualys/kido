export function ProgramCover({ seed, className = 'h-11 w-11 shrink-0 rounded' }: { seed: string; className?: string }) {
  let hash = 0;
  for (const character of seed) hash = Math.imul(hash ^ character.charCodeAt(0), 16777619);
  const hue = Math.abs(hash) % 360;
  const points = Array.from({ length: 6 }, (_, index) => {
    const angle = (index / 6) * Math.PI * 2 + (hash % 20) / 40;
    const radius = 12 + ((hash >> index) & 7);
    return `${32 + Math.cos(angle) * radius},${32 + Math.sin(angle) * radius}`;
  }).join(' ');
  return <svg viewBox="0 0 64 64" className={className} role="img" aria-label="Generative cover">
    <rect width="64" height="64" fill="#10141c" />
    <circle cx="32" cy="32" r="22" fill={`hsl(${hue} 42% 28%)`} opacity="0.85" />
    <polygon points={points} fill={`hsl(${(hue + 40) % 360} 55% 62%)`} opacity="0.9" />
    <circle cx="32" cy="32" r="4" fill="#0b0d11" />
  </svg>;
}
