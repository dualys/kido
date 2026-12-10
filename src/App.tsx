import { useState } from 'react';
import { BrainsBar } from './components/BrainsBar';
import { KlmTerminal } from './components/KlmTerminal';
import { MorningReportPage } from './components/MorningReportPage';
import { NightReviewTable } from './components/NightReviewTable';
import { ProposalsTable } from './components/ProposalsTable';
import { ReadyProposalsTable } from './components/ReadyProposalsTable';
import { ReflectionsTable } from './components/ReflectionsTable';
import { ResearchTable } from './components/ResearchTable';
import { StatusBar } from './components/StatusBar';
import { KnowledgeConstellation } from './components/Tree';
import { EditionStudio } from './components/EditionStudio';
import { LearnToday } from './components/LearnToday';
import { ExhalisPortal } from './components/ExhalisPortal';
import { UsbManagerPage } from './components/UsbManagerPage';
import { KnowledgeImagePage } from './components/KnowledgeImagePage';
export default function App() {
  const [page, setPage] = useState<'dashboard' | 'morning' | 'exhalis' | 'usb' | 'image'>('dashboard');

  return (
    <div className="min-h-screen bg-[#0B0D11] text-zinc-100 pb-14 flex flex-col">
      <BrainsBar />

      <nav className="flex flex-wrap gap-2 px-4 pt-3" aria-label="Kido pages">
        {([
          ['dashboard', 'Dashboard'],
          ['exhalis', 'Portail des Exhalis'],
          ['usb', 'USB devices'],
          ['image', 'QEMU image'],
        ] as const).map(([id, label]) => (
          <button
            key={id}
            type="button"
            aria-current={page === id ? 'page' : undefined}
            onClick={() => setPage(id)}
            className={`rounded-md border px-3 py-1.5 text-xs transition-colors ${
              page === id
                ? 'border-sky-700 bg-sky-950/60 text-sky-200'
                : 'border-zinc-800 bg-[#12151C] text-zinc-400 hover:border-zinc-600 hover:text-zinc-200'
            }`}
          >
            {label}
          </button>
        ))}
      </nav>

      <main className="flex-1 p-4 space-y-4">
        {page === 'morning' ? (
          <MorningReportPage onBack={() => setPage('dashboard')} />
        ) : page === 'exhalis' ? (
          <ExhalisPortal onBack={() => setPage('dashboard')} />
        ) : page === 'usb' ? (
          <UsbManagerPage onBack={() => setPage('dashboard')} />
        ) : page === 'image' ? (
          <KnowledgeImagePage onBack={() => setPage('dashboard')} />
        ) : (
          <>
            <LearnToday />
            <EditionStudio />
            <KnowledgeConstellation />
            <KlmTerminal />
            <ResearchTable />
            <ReadyProposalsTable />
            <ProposalsTable />
            <ReflectionsTable />
            <NightReviewTable onOpenMorningReport={() => setPage('morning')} />
          </>
        )}
      </main>

      <StatusBar />
    </div>
  );
}
