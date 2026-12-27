import type { Socket } from 'socket.io-client';
import { useEffect } from 'react';
import { useRelaySocket } from '@/components/Realtime';

const subscribers = new WeakMap<Socket, Map<string, number>>();

type Change = { projectId: string; issueId?: string };

export function useProjectEvents(
    projectId: string | null,
    event: 'whiteboardChanged' | 'issueChanged',
    onChange: (event?: Change) => void,
) {
    const socket = useRelaySocket();
    useEffect(() => {
        if (!socket || !projectId) return;
        const watched = subscribers.get(socket) ?? new Map<string, number>();
        subscribers.set(socket, watched);
        watched.set(projectId, (watched.get(projectId) ?? 0) + 1);
        let active = true;
        const watch = () => socket.timeout(5000).emit('watchProject', projectId, () => {
            if (active) onChange();
        });
        const handle = (change: Change) => {
            if (change.projectId === projectId) onChange(change);
        };
        socket.on(event, handle);
        socket.on('connect', watch);
        const onDisconnect = (reason: string) => {
            if (reason === 'io server disconnect') onChange();
        };
        socket.on('disconnect', onDisconnect);
        const reload = () => onChange();
        window.addEventListener('online', reload);
        if (socket.connected) watch();
        return () => {
            active = false;
            socket.off(event, handle);
            socket.off('connect', watch);
            socket.off('disconnect', onDisconnect);
            window.removeEventListener('online', reload);
            const remaining = (watched.get(projectId) ?? 1) - 1;
            if (remaining) watched.set(projectId, remaining);
            else {
                watched.delete(projectId);
                if (socket.connected) socket.emit('unwatchProject', projectId);
            }
        };
    }, [socket, projectId, event, onChange]);
}
