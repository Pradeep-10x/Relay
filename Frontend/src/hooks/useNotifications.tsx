'use client';

import { createContext, useContext, useState, useEffect, useCallback, useRef } from 'react';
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

function useNotificationStore() {
    const notify = useToast();
    const socket = useRelaySocket();
    const [notifications, setNotifications] = useState<NotificationItem[]>([]);
    const [isLoading, setIsLoading] = useState(true);
    const requests = useRef(0);

    const fetchNotifications = useCallback(async () => {
        const sequence = ++requests.current;
        try {
            const res = await apiFetch(`/api/v1/notifications`);
            if (!res.ok) throw new Error();
            const fresh = await res.json();
            if (sequence === requests.current) setNotifications(fresh);
        } catch {
            if (sequence === requests.current) setNotifications([]);
        } finally {
            if (sequence === requests.current) setIsLoading(false);
        }
    }, []);

    useEffect(() => {
        fetchNotifications();
    }, [fetchNotifications]);

    useEffect(() => {
        if (!socket) return;
        socket.on('notification', fetchNotifications);
        socket.on('connect', fetchNotifications);
        window.addEventListener('online', fetchNotifications);
        return () => {
            socket.off('notification', fetchNotifications);
            socket.off('connect', fetchNotifications);
            window.removeEventListener('online', fetchNotifications);
        };
    }, [socket, fetchNotifications]);

    const markRead = async (ids: string[]) => {
        if (!ids.length) return;
        ++requests.current;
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
        ++requests.current;
        if (failed.size) {
            setNotifications(prev => prev.map(n => failed.has(n.id) ? { ...n, read: false } : n));
            notify({ type: 'error', text: 'Some notifications couldn’t be marked as read. Please retry.' });
        }
    };

    const markAsRead = (id: string) => markRead([id]);
    const markAllAsRead = () => markRead(notifications.filter(n => !n.read).map(n => n.id));

    return { notifications, isLoading, markAsRead, markAllAsRead, refresh: fetchNotifications };
}


const NotificationsContext = createContext<ReturnType<typeof useNotificationStore> | null>(null);

export function NotificationsProvider({ children }: { children: React.ReactNode }) {
    return <NotificationsContext.Provider value={useNotificationStore()}>{children}</NotificationsContext.Provider>;
}

export function useNotifications() {
    const store = useContext(NotificationsContext);
    if (!store) throw new Error('NotificationsProvider is missing');
    return store;
}
