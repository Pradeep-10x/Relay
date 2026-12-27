'use client';

import { useState, useEffect } from 'react';
import { apiFetch } from '@/lib/api';

interface MemberWorkload {
    userId: string;
    name: string;
    email: string;
    avatar: string | null;
    role: string;
    assigned: number;
    resolved: number;
    remaining: number;
    pct: number;
}

interface ProjectSummary {
    id: string;
    name: string;
    key: string;
    status: string;
    totalIssues: number;
    resolvedIssues: number;
    progress: number;
    memberCount: number;
}

interface WorkspaceOverviewData {
    workspaceId: string;
    workspaceName: string;
    totalProjects: number;
    activeMembers: number;
    totalIssues: number;
    resolvedIssues: number;
    resolvedPct: number;
    completionRate: number;
    projects: ProjectSummary[];
    members: MemberWorkload[];
    memberAvatars: { name: string; avatar: string }[];
}

export function useWorkspaceOverview() {
    const [data, setData] = useState<WorkspaceOverviewData | null>(null);
    const [isLoading, setIsLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);

    useEffect(() => {
        const fetch_ = async () => {
            try {
                const workspaceId = typeof window !== 'undefined' ? localStorage.getItem('activeWorkspaceId') : null;
                if (!workspaceId || workspaceId === 'undefined') throw new Error('No active workspace');

                const response = await apiFetch(`/api/v1/workspace/${workspaceId}/overview`);
                if (!response.ok) throw new Error('Couldn’t load workspace activity.');
                setData(await response.json());
                setError(null);
            } catch (err: any) {
                console.error('Workspace overview fetch error:', err);
                setError(err.message || 'Failed to load workspace data');
            } finally {
                setIsLoading(false);
            }
        };

        fetch_();
    }, []);

    return { data, isLoading, error };
}
