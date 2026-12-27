import { NotificationsProvider } from '@/hooks/useNotifications';
import { Realtime } from '@/components/Realtime';
import { WorkspaceNavigation } from '@/components/WorkspaceNavigation';
import { Sidebar } from '@/components/Sidebar';
import { Navbar } from '@/components/Navbar';

export default function MainLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <Realtime>
    <NotificationsProvider>
    <WorkspaceNavigation>
    <div className="relay-shell flex h-dvh overflow-hidden">
      <Sidebar />
      <div className="flex-1 min-w-0 flex flex-col h-full overflow-hidden relative">
        <Navbar />
        <main className="flex-1 overflow-y-auto w-full relative z-10">
          {children}
        </main>
      </div>
    </div>
    </WorkspaceNavigation>
    </NotificationsProvider>
    </Realtime>
  );
}
