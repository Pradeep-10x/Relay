const allowedViews = /^\/(?:dashboard|workspace|notifications|settings|project\/[a-z0-9-]+(?:\?view=(?:board|whiteboard|members|analytics))?)$/i;

export function readLastView(userId: string): { workspaceId: string; path: string } | null {
    try {
        const value = JSON.parse(localStorage.getItem(`relay:last-view:${userId}`) ?? 'null');
        return value && typeof value.workspaceId === 'string' && allowedViews.test(value.path) ? value : null;
    } catch {
        return null;
    }
}

export function saveLastView(userId: string, workspaceId: string, path: string) {
    if (allowedViews.test(path)) {
        localStorage.setItem(`relay:last-view:${userId}`, JSON.stringify({ workspaceId, path }));
    }
}
