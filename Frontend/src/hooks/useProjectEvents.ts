import { useEffect } from 'react';
import { useRelaySocket } from '@/components/Realtime';

type Change = { projectId: string; issueId?: string };

export function useProjectEvents(
    projectId: string | null,
    event: 'whiteboardChanged' | 'issueChanged',
    onChange: (event?: Change) => void,
) {
    const socket = useRelaySocket();
    useEffect(() => {
        if (!socket || !projectId) return;
        let active = true;
        const watch = () => socket.timeout(5000).emit('watchProject', projectId, () => {
            if (active) onChange();
        });
        const handle = (change: Change) => {
            if (change.projectId === projectId) onChange(change);
        };
        socket.on(event, handle);
        socket.on('connect', watch);
        if (socket.connected) watch();
        return () => {
            active = false;
            socket.off(event, handle);
            socket.off('connect', watch);
            if (socket.connected) socket.emit('unwatchProject', projectId);
        };
    }, [socket, projectId, event, onChange]);
}
