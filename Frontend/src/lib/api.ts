export const baseUrl = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:5000';

let refreshing: Promise<string | null> | undefined;

async function refreshSession() {
    const response = await fetch(`${baseUrl}/api/v1/auth/refresh`, {
        method: 'POST',
        credentials: 'include',
    });
    if (response.status === 401) {
        localStorage.removeItem('accessToken');
        localStorage.removeItem('activeWorkspaceId');
        const issueURL = new URL(window.location.href);
        const panelId = issueURL.searchParams.get('issue');
        if (/^\/issue\/[a-z0-9-]+$/i.test(issueURL.pathname)) {
            const comment = issueURL.searchParams.get('comment');
            sessionStorage.setItem('relay:open-issue', issueURL.pathname + (comment && /^[a-z0-9-]+$/i.test(comment) ? `?comment=${comment}` : ''));
        } else if (panelId && /^[a-z0-9-]+$/i.test(panelId)) {
            sessionStorage.setItem('relay:open-issue', `/issue/${panelId}`);
        }
        window.location.replace('/auth');
        return null;
    }
    if (!response.ok) throw new Error('Could not refresh your session. Please try again.');
    const { accessToken } = await response.json();
    if (!accessToken) throw new Error('Missing access token');
    localStorage.setItem('accessToken', accessToken);
    return accessToken as string;
}

export async function apiFetch(endpoint: string, options: RequestInit = {}): Promise<Response> {
    const send = (token: string | null) => {
        const headers = new Headers(options.headers);
        if (token) headers.set('Authorization', `Bearer ${token}`);
        return fetch(`${baseUrl}${endpoint}`, { ...options, headers });
    };

    const token = typeof window === 'undefined' ? null : localStorage.getItem('accessToken');
    const response = await send(token);
    if (response.status !== 401 || typeof window === 'undefined') return response;

    // A parallel request may already have rotated the refresh cookie.
    const current = localStorage.getItem('accessToken');
    if (current !== token) return current ? send(current) : response;
    refreshing ??= refreshSession().finally(() => { refreshing = undefined });
    const renewed = await refreshing;
    return renewed ? send(renewed) : response;
}
