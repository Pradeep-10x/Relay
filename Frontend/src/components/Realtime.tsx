'use client';

import { createContext, useContext, useEffect, useState } from 'react';
import { io, type Socket } from 'socket.io-client';
import { apiFetch, baseUrl } from '@/lib/api';

const SocketContext = createContext<Socket | null>(null);

export function Realtime({ children }: { children: React.ReactNode }) {
    const [socket, setSocket] = useState<Socket | null>(null);

    useEffect(() => {
        const client = io(baseUrl || window.location.origin, {
            autoConnect: false,
            auth: callback => callback({ token: localStorage.getItem('accessToken') }),
        });
        let active = true;
        let retrying = false;

        async function reconnect(force = false) {
            if (!active || retrying) return;
            retrying = true;
            try {
                const previous = localStorage.getItem('accessToken');
                if ((await apiFetch('/api/v1/auth/me')).ok && active && (
                    force || previous !== localStorage.getItem('accessToken') || !client.active
                )) client.connect();
            } catch {
                // The next browser focus or online event retries the session.
            } finally {
                retrying = false;
            }
        }
        client.on('connect_error', error => {
            if (error.message === 'Unauthorized') void reconnect();
        });
        client.on('disconnect', reason => {
            if (reason === 'io server disconnect') void reconnect(true);
        });
        function onFocus() {
            if (!client.connected) void reconnect();
        }
        window.addEventListener('focus', onFocus);
        window.addEventListener('online', onFocus);
        if (localStorage.getItem('accessToken')) client.connect();
        setSocket(client);
        return () => {
            active = false;
            window.removeEventListener('focus', onFocus);
            window.removeEventListener('online', onFocus);
            client.disconnect();
        };
    }, []);

    return <SocketContext.Provider value={socket}>{children}</SocketContext.Provider>;
}

export function useRelaySocket() {
    return useContext(SocketContext);
}
