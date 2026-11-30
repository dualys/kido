import { useState } from 'react';
import { BrainsBar } from './components/BrainsBar';
import { MorningReportPage } from './components/MorningReportPage';
import { NightReviewTable } from './components/NightReviewTable';
import { ProposalsTable } from './components/ProposalsTable';
import { ReadyProposalsTable } from './components/ReadyProposalsTable';
import { ReflectionsTable } from './components/ReflectionsTable';
import { StatusBar } from './components/StatusBar';
import { ResearchTable } from './components/ResearchTable';
import { KlmTerminal } from './components/KlmTerminal';
export default function App() {
  const [page, setPage] = useState<'dashboard' | 'morning'>('dashboard');

  return (
    <div className="min-h-screen bg-[#0B0D11] text-zinc-100 pb-14 flex flex-col">
      <BrainsBar />

      <main className="flex-1 p-4 space-y-4">
        {page === 'morning' ? (
          <MorningReportPage onBack={() => setPage('dashboard')} />
        ) : (
          <>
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
