import { useState, useEffect, useCallback, useRef } from 'react';
import { useToast } from '@/components/providers';
import { apiFetch } from '@/lib/api';
import { useProjectEvents } from '@/hooks/useProjectEvents';

export interface WorkflowState {
    id: string;
    name: string;
}

export interface Issue {
    id: string;
    key: string;
    title: string;
    priority: string;
    assignee: { id: string; name: string; username: string; avatar: string | null } | null;
    stateId: string;
    version: number;
    allowedStateIds: string[];
    blockedBy: { blocker: { id: string; key: string } }[];
    [key: string]: any;
}

export interface KanbanData {
    board: Record<string, Issue[]>;
    states: WorkflowState[];
}

export function useKanban(projectId: string | null) {
    const notify = useToast();
    const [data, setData] = useState<KanbanData | null>(null);
    const [isLoading, setIsLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);
    const [moveStatus, setMoveStatus] = useState('');
    const requests = useRef(0);
    const saving = useRef(false);

    const refresh = useCallback(async () => {
        if (!projectId) return;
        const sequence = ++requests.current;
        try {
            const res = await apiFetch(`/api/v1/projects/${projectId}/kanban`);
            if (!res.ok) {
                if (sequence === requests.current && res.status === 403) setData(null);
                throw new Error(res.status === 403 ? 'You no longer have access to this project.' : 'Couldn’t load the board.');
            }
            const board = await res.json();
            if (sequence === requests.current) {
                setData(board);
                setError(null);
            }
        } catch (failure) {
            if (sequence === requests.current) setError(failure instanceof Error ? failure.message : 'Couldn’t load the board.');
        } finally {
            if (sequence === requests.current) setIsLoading(false);
        }
    }, [projectId]);

    useEffect(() => {
        void refresh();
        return () => { requests.current++; };
    }, [refresh]);
    useProjectEvents(projectId, 'issueChanged', refresh);

    async function moveIssue(issue: Issue, targetState: WorkflowState, sourceName: string, index: number, beforeIssueId?: string | null) {
        if (saving.current) return;
        saving.current = true;
        setMoveStatus('Saving…');
        setData(previous => {
            if (!previous) return previous;
            const source = previous.board[sourceName].filter(card => card.id !== issue.id);
            const target = sourceName === targetState.name ? source : [...previous.board[targetState.name]];
            target.splice(index, 0, { ...issue, stateId: targetState.id, state: targetState });
            return { ...previous, board: { ...previous.board, [sourceName]: source, [targetState.name]: target } };
        });

        try {
            const response = await apiFetch(`/api/v1/issues/${issue.id}/state`, {
                method: 'PATCH',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ targetStateId: targetState.id, beforeIssueId, version: issue.version }),
            });
            if (!response.ok) {
                const failure = await response.json().catch(() => null);
                throw new Error(failure?.message ?? 'Couldn’t move the issue.');
            }
            await refresh();
            setMoveStatus('Saved');
        } catch (failure) {
            await refresh();
            setMoveStatus('Move failed');
            notify({ type: 'error', text: failure instanceof Error ? failure.message : 'Couldn’t move the issue.' });
        } finally {
            saving.current = false;
        }
    }

    return { data, isLoading, error, moveStatus, moveIssue, refresh };
}
