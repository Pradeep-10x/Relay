'use client';

import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { usePathname } from 'next/navigation';
import { useRelaySocket } from '@/components/Realtime';
import { apiFetch } from '@/lib/api';
import { readLastView, saveLastView } from '@/lib/workspaceNavigation';

type Role = 'OWNER' | 'ADMIN' | 'MEMBER';
type Workspace = { id: string; name: string; members: { role: Role }[] };
type Project = { id: string; key: string; name: string; role: Role; reviewerCanApprove: boolean };

const NavigationContext = createContext<{
    workspace?: Workspace;
    userId: string;
    workspaces: Workspace[];
    projects: Project[];
    isLoading: boolean;
    canCreateProject: boolean;
    refreshProjects: () => Promise<void>;
} | null>(null);

export function WorkspaceNavigation({ children }: { children: React.ReactNode }) {
    const pathname = usePathname();
    const socket = useRelaySocket();
    const [workspaceId, setWorkspaceId] = useState('');
    const [userId, setUserId] = useState('');
    const [workspaces, setWorkspaces] = useState<Workspace[]>([]);
    const [projects, setProjects] = useState<Project[]>([]);
    const [isLoading, setIsLoading] = useState(true);
    const workspace = workspaces.find(item => item.id === workspaceId);
    const role = workspace?.members[0]?.role;

    useEffect(() => {
        const id = localStorage.getItem('activeWorkspaceId') ?? '';
        setWorkspaceId(id);
        const controller = new AbortController();
        const options = { signal: controller.signal };
        void Promise.all([apiFetch('/api/v1/auth/me', options), apiFetch('/api/v1/workspace', options)])
            .then(async ([identity, list]) => {
                if (!identity.ok || !list.ok) return;
                const [{ user }, { workspaces: available }] = await Promise.all([identity.json(), list.json()]);
                setUserId(user.id);
                setWorkspaces(available);
                if (!available.some((item: Workspace) => item.id === id)) {
                    // A direct project or issue URL can resolve its workspace independently.
                    if (!/^\/(project|issue)\//.test(window.location.pathname)) {
                        window.location.replace('/onboarding');
                    }
                }
            }).catch(() => {});
        return () => controller.abort();
    }, []);

    useEffect(() => {
        const sync = () => setWorkspaceId(localStorage.getItem('activeWorkspaceId') ?? '');
        window.addEventListener('relay:workspace', sync);
        return () => window.removeEventListener('relay:workspace', sync);
    }, []);

    useEffect(() => {
        if (!socket || !workspaceId) return;
        const refreshAccess = async () => {
            try {
                const response = await apiFetch('/api/v1/workspace');
                if (!response.ok) return;
                const { workspaces: available }: { workspaces: Workspace[] } = await response.json();
                if (localStorage.getItem('activeWorkspaceId') !== workspaceId) return;
                setWorkspaces(available);
                if (!available.some(item => item.id === workspaceId)) {
                    localStorage.removeItem('activeWorkspaceId');
                    if (!window.location.pathname.startsWith('/issue/')) window.location.replace('/onboarding');
                    else {
                        setWorkspaceId('');
                        setProjects([]);
                    }
                }
            } catch {
                // A later reconnect will recheck access.
            }
        };
        const onDisconnect = (reason: string) => {
            if (reason === 'io server disconnect') void refreshAccess();
        };
        socket.on('connect', refreshAccess);
        socket.on('disconnect', onDisconnect);
        window.addEventListener('online', refreshAccess);
        return () => {
            socket.off('connect', refreshAccess);
            socket.off('disconnect', onDisconnect);
            window.removeEventListener('online', refreshAccess);
        };
    }, [socket, workspaceId]);

    const refreshProjects = useCallback(async () => {
        if (!workspaceId) return;
        try {
            const response = await apiFetch(`/api/v1/project/${workspaceId}/summaries`);
            if (response.ok) setProjects(await response.json());
            else setProjects([]);
        } catch {
            setProjects([]);
        } finally {
            setIsLoading(false);
        }
    }, [workspaceId]);

    useEffect(() => {
        if (workspaceId) void refreshProjects();
    }, [refreshProjects, workspaceId]);

    useEffect(() => {
        if (!userId || !workspace) return;
        const remember = () => {
            const previous = readLastView(userId);
            if (pathname.startsWith('/project/') && !projects.some(p => pathname === `/project/${p.id}`)) return;
            const view = pathname.startsWith('/project/') ? new URLSearchParams(window.location.search).get('view') : null;
            const path = view ? `${pathname}?view=${view}` : pathname;
            if (previous?.workspaceId !== workspace.id || previous.path !== path) saveLastView(userId, workspace.id, path);
        };
        remember();
        window.addEventListener('relay:view', remember);
        return () => window.removeEventListener('relay:view', remember);
    }, [pathname, projects, userId, workspace]);

    return <NavigationContext.Provider value={{
        workspace, userId, workspaces, projects, isLoading, refreshProjects,
        canCreateProject: role === 'OWNER' || role === 'ADMIN',
    }}>{children}</NavigationContext.Provider>;
}

export function useWorkspaceNavigation() {
    const value = useContext(NavigationContext);
    if (!value) throw new Error('Workspace navigation is missing');
    return value;
}
