import { useEffect, useState } from 'react';
import {
  BookOpen,
  Check,
  Download,
  FileText,
  Printer,
  Save,
  Sliders,
} from 'lucide-react';
import { API_BASE_URL } from '../config';

interface BridgeDto {
  target: string;
  note: string;
}

interface LessonDto {
  file_name: string;
  slug: string;
  title: string;
  family: string;
  level: string;
  roots: string[];
  essence: string;
  example: string;
  bridges: BridgeDto[];
  question: string;
}

interface BookDto {
  file_name: string;
  slug: string;
  title: string;
  subtitle: string;
  family: string;
  commission: string;
  chapters: string[];
}

export interface PrintProfileDto {
  file_name: string;
  name: string;
  paper: string;
  font_family: string;
  font_size_pt: number;
  line_leading_em: number;
  lang: string;
  justify: boolean;
  accent_hex: string;
  inside_mm: number;
  outside_mm: number;
  top_mm: number;
  bottom_mm: number;
}

interface StudyProgressDto {
  topic: string;
  affinity: number;
  chapters_ready: number;
  target_chapters: number;
}

interface StudioPayload {
  lessons: LessonDto[];
  books: BookDto[];
  styles: PrintProfileDto[];
  studies: StudyProgressDto[];
}

const DEFAULT_PROFILE: PrintProfileDto = {
  file_name: 'default.kogstyle',
  name: 'Standard A5',
  paper: 'a5',
  font_family: 'Libertinus Serif',
  font_size_pt: 10.5,
  line_leading_em: 0.65,
  lang: 'fr',
  justify: true,
  accent_hex: '#4F46E5',
  inside_mm: 20,
  outside_mm: 16,
  top_mm: 18,
  bottom_mm: 18,
};

export function EditionStudio({ apiBaseUrl = API_BASE_URL }: { apiBaseUrl?: string }) {
  const [data, setData] = useState<StudioPayload>({
    lessons: [],
    books: [],
    styles: [DEFAULT_PROFILE],
    studies: [],
  });
  const [tab, setTab] = useState<'lessons' | 'books'>('lessons');
  const [selectedFile, setSelectedFile] = useState<string>('');
  const [profile, setProfile] = useState<PrintProfileDto>(DEFAULT_PROFILE);
  const [savingStyle, setSavingStyle] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);
  const [compilingPdf, setCompilingPdf] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  async function loadStudio() {
    try {
      const res = await fetch(`${apiBaseUrl}/studio`);
      if (!res.ok) return;
      const json: StudioPayload = await res.json();
      setData(json);
            if (json.styles.length > 0 && profile.file_name === 'default.kogstyle') {
        setProfile(json.styles[0]);
      }
      if (!selectedFile) {
        if (json.lessons.length > 0) {
          setSelectedFile(json.lessons[0].file_name);
        } else if (json.books.length > 0) {
          setTab('books');
          setSelectedFile(json.books[0].file_name);
        }
      }
    } catch {
      // Offline
    }
  }

  useEffect(() => {
    loadStudio();
    const timer = setInterval(loadStudio, 15000);
    return () => clearInterval(timer);
  }, [apiBaseUrl]);


  const activeLesson =
    tab === 'lessons'
      ? data.lessons.find((l) => l.file_name === selectedFile) ?? data.lessons[0] ?? null
      : null;

  const activeBook =
    tab === 'books'
      ? data.books.find((b) => b.file_name === selectedFile) ?? data.books[0] ?? null
      : null;
  const targetFileName =
    tab === 'lessons' ? activeLesson?.file_name : activeBook?.file_name;

  async function handleSaveStyle(e: React.SyntheticEvent) {
    e.preventDefault();
    setSavingStyle(true);
    setErrorMsg(null);
    try {
      const res = await fetch(`${apiBaseUrl}/studio/styles`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(profile),
      });
      if (!res.ok) throw new Error('Failed to save .kogstyle profile');
      const saved: PrintProfileDto = await res.json();
      setProfile(saved);
      setSavedNotice(true);
      setTimeout(() => setSavedNotice(false), 2500);
      await loadStudio();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Save failed');
    } finally {
      setSavingStyle(false);
    }
  }

  async function handleCompilePdf() {
    if (!targetFileName) return;
    setCompilingPdf(true);
    setErrorMsg(null);
    try {
      const res = await fetch(`${apiBaseUrl}/studio/pdf`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          target_file: targetFileName,
          profile,
        }),
      });
      if (!res.ok) {
        const text = await res.text();
        throw new Error(text || 'PDF compilation failed');
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = targetFileName.replace(/\.(kogbook|kog)$/, '.pdf');
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'PDF compilation failed');
    } finally {
      setCompilingPdf(false);
    }
  }

  return (
    <section className="bg-[#12151C] border border-zinc-800/80 rounded-lg overflow-hidden shadow-xl">
      {/* En-tête */}
      <div className="px-4 py-3 bg-[#161A23] border-b border-zinc-800/80 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <BookOpen className="w-4 h-4 text-amber-400" />
          <h2 className="font-serif text-base font-semibold text-zinc-100">
            Sanctuary Edition Studio
          </h2>
          <div className="flex items-center bg-[#0B0D11] border border-zinc-800 rounded-md p-0.5 text-xs">
            <button
              type="button"
              onClick={() => {
                setTab('lessons');
                if (data.lessons.length > 0) setSelectedFile(data.lessons[0].file_name);
              }}
              className={`px-2.5 py-1 rounded transition-colors cursor-pointer ${
                tab === 'lessons'
                  ? 'bg-zinc-800 text-zinc-100 font-medium'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              Lessons ({data.lessons.length})
            </button>
            <button
              type="button"
              onClick={() => {
                setTab('books');
                if (data.books.length > 0) setSelectedFile(data.books[0].file_name);
              }}
              className={`px-2.5 py-1 rounded transition-colors cursor-pointer ${
                tab === 'books'
                  ? 'bg-zinc-800 text-zinc-100 font-medium'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              Books ({data.books.length})
            </button>
          </div>
        </div>

        <button
          type="button"
          disabled={!targetFileName || compilingPdf}
          onClick={handleCompilePdf}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium bg-amber-500/15 text-amber-300 border border-amber-500/40 hover:bg-amber-500/25 disabled:opacity-40 transition-colors cursor-pointer"
        >
          {compilingPdf ? (
            <Printer className="w-3.5 h-3.5 animate-pulse" />
          ) : (
            <Download className="w-3.5 h-3.5" />
          )}
          <span>{compilingPdf ? 'Typesetting PDF...' : 'Export Print PDF'}</span>
        </button>
      </div>
     {errorMsg && (
        <div className="px-4 py-2 bg-red-950/60 border-b border-red-800/60 text-xs text-red-300 font-mono">
          {errorMsg}
        </div>
      )}

      {data.studies && data.studies.length > 0 && (
        <div className="px-4 py-2.5 bg-[#0E1117] border-b border-zinc-800/80 flex flex-wrap items-center gap-2">
          <span className="text-[11px] font-mono uppercase tracking-wider text-amber-400 mr-1">
            Studies:
          </span>
          {data.studies.map((s) => {
            const pct = Math.min(100, Math.round((s.chapters_ready / s.target_chapters) * 100));
            return (
              <div
                key={s.topic}
                className="px-2.5 py-1 rounded bg-[#141821] border border-zinc-800 text-[11px] flex items-center gap-2"
                title={`Affinity ${s.affinity.toFixed(2)} — Auto-book at ${s.target_chapters} chapters`}
              >
                <span className="text-zinc-200 font-medium capitalize">{s.topic}</span>
                <span className="font-mono text-amber-300/90">
                  {s.chapters_ready}/{s.target_chapters}
                </span>
                <div className="w-12 h-1.5 bg-zinc-800 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-amber-400 transition-all"
                    style={{ width: `${pct}%` }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Corps en 3 colonnes : Liste | Aperçu éditorial | Formulaire .kogstyle */}

      {/* Corps en 3 colonnes : Liste | Aperçu éditorial | Formulaire .kogstyle */}
      <div className="grid grid-cols-1 lg:grid-cols-12">
        {/* Colonne 1 : Liste des fiches ou livres (3 cols) */}
        <div className="lg:col-span-3 border-b lg:border-b-0 lg:border-r border-zinc-800/80 bg-[#0E1117] max-h-[540px] overflow-y-auto divide-y divide-zinc-800/50">
          {tab === 'lessons' ? (
            data.lessons.length === 0 ? (
              <div className="p-4 text-xs text-zinc-500">
                No .kog lessons distilled yet. Run <code>distill</code> in KLM shell.
              </div>
            ) : (
              data.lessons.map((l) => {
                const active = activeLesson?.file_name === l.file_name;
                return (
                  <button
                    key={l.file_name}
                    type="button"
                    onClick={() => setSelectedFile(l.file_name)}
                    className={`w-full text-left px-3.5 py-2.5 transition-colors cursor-pointer ${
                      active ? 'bg-zinc-800/80 border-l-2 border-amber-400' : 'hover:bg-zinc-900/60'
                    }`}
                  >
                    <div className="text-xs font-medium text-zinc-100 truncate">{l.title}</div>
                    <div className="text-[11px] font-mono text-zinc-500 truncate mt-0.5">
                      {l.roots.slice(0, 3).join(' · ') || l.file_name}
                    </div>
                  </button>
                );
              })
            )
          ) : data.books.length === 0 ? (
            <div className="p-4 text-xs text-zinc-500">
              No .kogbook commissioned yet. Use <code>commission &lt;topic&gt;</code> in KLM.
            </div>
          ) : (
            data.books.map((b) => {
              const active = activeBook?.file_name === b.file_name;
              return (
                <button
                  key={b.file_name}
                  type="button"
                  onClick={() => setSelectedFile(b.file_name)}
                  className={`w-full text-left px-3.5 py-2.5 transition-colors cursor-pointer ${
                    active ? 'bg-zinc-800/80 border-l-2 border-amber-400' : 'hover:bg-zinc-900/60'
                  }`}
                >
                  <div className="text-xs font-medium text-zinc-100 truncate">{b.title}</div>
                  <div className="text-[11px] font-mono text-amber-300/80 mt-0.5">
                    {b.chapters.length} chapter(s)
                  </div>
                </button>
              );
            })
          )}
        </div>

        {/* Colonne 2 : Lecteur de la leçon ou du livre (5 cols) */}
        <div className="lg:col-span-5 p-5 bg-[#090B0E] max-h-[540px] overflow-y-auto space-y-4">
          {tab === 'lessons' && activeLesson ? (
            <>
              <div>
                <div className="text-[11px] font-mono text-amber-400/90">
                  {activeLesson.family} · {activeLesson.level}
                </div>
                <h3 className="font-serif text-xl font-semibold text-zinc-100 mt-1">
                  {activeLesson.title}
                </h3>
                {activeLesson.roots.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 mt-2">
                    {activeLesson.roots.map((r) => (
                      <span
                        key={r}
                        className="text-[11px] font-mono px-2 py-0.5 rounded bg-zinc-900 border border-zinc-800 text-zinc-300"
                      >
                        {r}
                      </span>
                    ))}
                  </div>
                )}
              </div>

              {activeLesson.essence && (
                <div className="space-y-1">
                  <div className="text-[11px] font-mono uppercase tracking-wider text-zinc-500">
                    Essence
                  </div>
                  <p className="text-xs text-zinc-200 leading-relaxed">{activeLesson.essence}</p>
                </div>
              )}

              {activeLesson.example && (
                <div
                  className="p-3 rounded bg-[#12151C] border-l-2 text-xs text-zinc-300 leading-relaxed"
                  style={{ borderLeftColor: profile.accent_hex }}
                >
                  <div className="font-semibold text-zinc-100 mb-1">Exemple concret</div>
                  {activeLesson.example}
                </div>
              )}

              {activeLesson.bridges.length > 0 && (
                <div className="space-y-1.5">
                  <div className="text-[11px] font-mono uppercase tracking-wider text-zinc-500">
                    Ponts avec le Sanctuaire
                  </div>
                  <ul className="space-y-1 text-xs text-zinc-300">
                    {activeLesson.bridges.map((b, i) => (
                      <li key={i}>
                        <span className="font-mono text-sky-300">[{b.target}]</span> : {b.note}
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {activeLesson.question && (
                <div className="p-3 rounded bg-amber-950/20 border-l-2 border-amber-500 text-xs text-amber-100/90 italic">
                  {activeLesson.question}
                </div>
              )}
            </>
          ) : tab === 'books' && activeBook ? (
            <div className="space-y-4">
              <div>
                <div className="text-[11px] font-mono text-amber-400">{activeBook.family}</div>
                <h3 className="font-serif text-xl font-semibold text-zinc-100 mt-1">
                  {activeBook.title}
                </h3>
                <p className="text-xs text-zinc-400 italic mt-0.5">{activeBook.subtitle}</p>
              </div>

              <div className="p-3 rounded bg-[#12151C] border border-zinc-800 text-xs text-zinc-300">
                <span className="font-mono text-zinc-500 block text-[10px] mb-1">
                  COMMISSION PROMPT
                </span>
                « {activeBook.commission} »
              </div>

              <div className="space-y-1.5">
                <div className="text-[11px] font-mono uppercase tracking-wider text-zinc-500">
                  Table of Contents ({activeBook.chapters.length} chapters)
                </div>
                {activeBook.chapters.length === 0 ? (
                  <p className="text-xs text-zinc-500">
                    Kōgnitara is currently researching and weaving the chapters for this book...
                  </p>
                ) : (
                  <ol className="space-y-1.5 text-xs text-zinc-200 list-decimal list-inside">
                    {activeBook.chapters.map((ch) => (
                      <li key={ch} className="font-mono text-[11px] flex items-center gap-1.5">
                        <FileText className="w-3.5 h-3.5 text-zinc-500 inline" />
                        <span>{ch}</span>
                      </li>
                    ))}
                  </ol>
                )}
              </div>
            </div>
          ) : (
            <div className="text-xs text-zinc-500 text-center py-12">
              Select a lesson or commissioned book to preview.
            </div>
          )}
        </div>
        <form
          onSubmit={handleSaveStyle}
          className="lg:col-span-4 border-t lg:border-t-0 lg:border-l border-zinc-800/80 bg-[#12151C] p-4 space-y-3 text-xs"
        >
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-1.5 font-medium text-zinc-200">
              <Sliders className="w-3.5 h-3.5 text-amber-400" />
              <span>Typography & Print (.kogstyle)</span>
            </div>

            {data.styles.length > 0 && (
              <select
                value={profile.file_name}
                onChange={(e) => {
                  const found = data.styles.find((s) => s.file_name === e.target.value);
                  if (found) setProfile(found);
                }}
                className="bg-[#0B0D11] border border-zinc-800 rounded px-2 py-1 text-[11px] text-zinc-300"
              >
                {data.styles.map((s) => (
                  <option key={s.file_name} value={s.file_name}>
                    {s.name}
                  </option>
                ))}
              </select>
            )}
          </div>

          <div className="grid grid-cols-2 gap-2">
            <label className="space-y-1">
              <span className="text-[11px] text-zinc-400">Profile Name</span>
              <input
                type="text"
                value={profile.name}
                onChange={(e) => setProfile({ ...profile, name: e.target.value })}
                className="w-full bg-[#0B0D11] border border-zinc-800 rounded px-2.5 py-1.5 text-zinc-200"
              />
            </label>

            <label className="space-y-1">
              <span className="text-[11px] text-zinc-400">Paper Format</span>
              <select
                value={profile.paper}
                onChange={(e) => setProfile({ ...profile, paper: e.target.value })}
                className="w-full bg-[#0B0D11] border border-zinc-800 rounded px-2.5 py-1.5 text-zinc-200"
              >
                <option value="a5">A5 (Pocket Book)</option>
                <option value="a4">A4 (Study Manual)</option>
                <option value="us-letter">US Letter</option>
              </select>
            </label>

            <label className="space-y-1">
              <span className="text-[11px] text-zinc-400">Font Family</span>
              <select
                value={profile.font_family}
                onChange={(e) => setProfile({ ...profile, font_family: e.target.value })}
                className="w-full bg-[#0B0D11] border border-zinc-800 rounded px-2.5 py-1.5 text-zinc-200"
              >
                <option value="Libertinus Serif">Libertinus Serif</option>
                <option value="DejaVu Serif">DejaVu Serif</option>
                <option value="DejaVu Sans">DejaVu Sans</option>
              </select>
            </label>

            <label className="space-y-1">
              <span className="text-[11px] text-zinc-400">Language (Hyphenation)</span>
              <select
                value={profile.lang}
                onChange={(e) => setProfile({ ...profile, lang: e.target.value })}
                className="w-full bg-[#0B0D11] border border-zinc-800 rounded px-2.5 py-1.5 text-zinc-200"
              >
                <option value="fr">Français (fr)</option>
                <option value="en">English (en)</option>
                <option value="es">Español (es)</option>
                <option value="auto">Auto</option>
              </select>
            </label>

            <label className="space-y-1">
              <span className="text-[11px] text-zinc-400">Font Size (pt)</span>
              <input
                type="number"
                step="0.5"
                min="7"
                max="22"
                value={profile.font_size_pt}
                onChange={(e) =>
                  setProfile({ ...profile, font_size_pt: Number(e.target.value) || 10.5 })
                }
                className="w-full bg-[#0B0D11] border border-zinc-800 rounded px-2.5 py-1.5 text-zinc-200 font-mono"
              />
            </label>

            <label className="space-y-1">
              <span className="text-[11px] text-zinc-400">Leading (em)</span>
              <input
                type="number"
                step="0.05"
                min="0.3"
                max="1.5"
                value={profile.line_leading_em}
                onChange={(e) =>
                  setProfile({ ...profile, line_leading_em: Number(e.target.value) || 0.65 })
                }
                className="w-full bg-[#0B0D11] border border-zinc-800 rounded px-2.5 py-1.5 text-zinc-200 font-mono"
              />
            </label>
          </div>

          {/* Marges en mm */}
          <div className="space-y-1">
            <span className="text-[11px] text-zinc-400 block">
              Book Margins (mm : Inside / Outside / Top / Bottom)
            </span>
            <div className="grid grid-cols-4 gap-1.5">
              <input
                type="number"
                value={profile.inside_mm}
                onChange={(e) => setProfile({ ...profile, inside_mm: Number(e.target.value) })}
                className="bg-[#0B0D11] border border-zinc-800 rounded px-2 py-1 text-zinc-200 font-mono text-center"
                title="Inside binding margin (mm)"
              />
              <input
                type="number"
                value={profile.outside_mm}
                onChange={(e) => setProfile({ ...profile, outside_mm: Number(e.target.value) })}
                className="bg-[#0B0D11] border border-zinc-800 rounded px-2 py-1 text-zinc-200 font-mono text-center"
                title="Outside margin (mm)"
              />
              <input
                type="number"
                value={profile.top_mm}
                onChange={(e) => setProfile({ ...profile, top_mm: Number(e.target.value) })}
                className="bg-[#0B0D11] border border-zinc-800 rounded px-2 py-1 text-zinc-200 font-mono text-center"
                title="Top margin (mm)"
              />
              <input
                type="number"
                value={profile.bottom_mm}
                onChange={(e) => setProfile({ ...profile, bottom_mm: Number(e.target.value) })}
                className="bg-[#0B0D11] border border-zinc-800 rounded px-2 py-1 text-zinc-200 font-mono text-center"
                title="Bottom margin (mm)"
              />
            </div>
          </div>

          {/* Justification + Couleur d'accent */}
          <div className="flex items-center justify-between pt-1">
            <label className="inline-flex items-center gap-2 text-zinc-300 cursor-pointer">
              <input
                type="checkbox"
                checked={profile.justify}
                onChange={(e) => setProfile({ ...profile, justify: e.target.checked })}
                className="rounded border-zinc-700 bg-[#0B0D11]"
              />
              <span>Justify paragraphs</span>
            </label>

            <label className="inline-flex items-center gap-2 text-zinc-300">
              <span>Accent</span>
              <input
                type="color"
                value={profile.accent_hex}
                onChange={(e) => setProfile({ ...profile, accent_hex: e.target.value })}
                className="w-6 h-6 rounded bg-transparent border-0 cursor-pointer"
              />
            </label>
          </div>

          <button
            type="submit"
            disabled={savingStyle}
            className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-md text-xs font-medium bg-zinc-800 hover:bg-zinc-700 text-zinc-100 border border-zinc-700 transition-colors cursor-pointer"
          >
            {savedNotice ? (
              <>
                <Check className="w-3.5 h-3.5 text-emerald-400" />
                <span className="text-emerald-300">Saved to {profile.file_name}</span>
              </>
            ) : (
              <>
                <Save className="w-3.5 h-3.5" />
                <span>{savingStyle ? 'Saving...' : 'Save Print Profile (.kogstyle)'}</span>
              </>
            )}
          </button>
        </form>
      </div>
    </section>
  );
}
