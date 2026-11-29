import { BrainsBar } from './components/BrainsBar';
import { ProposalsTable } from './components/ProposalsTable';
import { ReadyProposalsTable } from './components/ReadyProposalsTable';
import { ReflectionsTable } from './components/ReflectionsTable';
import { StatusBar } from './components/StatusBar';

export default function App() {
  return (
    <div className="min-h-screen bg-[#0B0D11] text-zinc-100 pb-14 flex flex-col">
      <BrainsBar />

      <main className="flex-1 p-4 space-y-4">
        <ReadyProposalsTable />
        <ProposalsTable />
        <ReflectionsTable />
      </main>

      <StatusBar />
    </div>
  );
}
