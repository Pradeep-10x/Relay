import { useState, useEffect, useCallback } from 'react';
import { useRelaySocket } from '@/components/Realtime';
import { useToast } from '@/components/providers';
import { apiFetch } from '@/lib/api';

export interface NotificationItem {
    id: string;
    type: string;
    read: boolean;
    createdAt: string;
    issue?: {
        id: string;
        title: string;
    };
    comment?: { id: string; content: string } | null;
}

export function useNotifications() {
    const notify = useToast();
    const socket = useRelaySocket();
    const [notifications, setNotifications] = useState<NotificationItem[]>([]);
    const [isLoading, setIsLoading] = useState(true);

    const fetchNotifications = useCallback(async () => {
        try {
            const res = await apiFetch(`/api/v1/notifications`);
            if (!res.ok) throw new Error();
            setNotifications(await res.json());
        } catch {
            notify({ type: 'error', text: 'Couldn’t load notifications. Please reload to try again.' });
        } finally {
            setIsLoading(false);
        }
    }, [notify]);

    useEffect(() => {
        fetchNotifications();
    }, [fetchNotifications]);

    useEffect(() => {
        if (!socket) return;
        socket.on('notification', fetchNotifications);
        socket.on('connect', fetchNotifications);
        return () => {
            socket.off('notification', fetchNotifications);
            socket.off('connect', fetchNotifications);
        };
    }, [socket, fetchNotifications]);

    const markRead = async (ids: string[]) => {
        if (!ids.length) return;
        const pending = new Set(ids);
        setNotifications(prev => prev.map(n => pending.has(n.id) ? { ...n, read: true } : n));

        const failed = new Set<string>();
        for (const id of ids) {
            try {
                const res = await apiFetch(`/api/v1/notifications/${id}/read`, { method: 'PATCH' });
                if (!res.ok) failed.add(id);
            } catch {
                failed.add(id);
            }
        }
        if (failed.size) {
            setNotifications(prev => prev.map(n => failed.has(n.id) ? { ...n, read: false } : n));
            notify({ type: 'error', text: 'Some notifications couldn’t be marked as read. Please retry.' });
        }
    };

    const markAsRead = (id: string) => markRead([id]);
    const markAllAsRead = () => markRead(notifications.filter(n => !n.read).map(n => n.id));

    return { notifications, isLoading, markAsRead, markAllAsRead, refresh: fetchNotifications };
}
