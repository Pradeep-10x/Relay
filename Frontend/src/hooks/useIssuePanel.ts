import { useEffect, useState } from 'react';

export function useIssuePanel() {
    const [issueId, setIssueId] = useState<string | null>(null);

    useEffect(() => {
        const sync = () => setIssueId(new URL(window.location.href).searchParams.get('issue'));
        sync();
        window.addEventListener('popstate', sync);
        return () => window.removeEventListener('popstate', sync);
    }, []);

    function select(id: string | null) {
        const url = new URL(window.location.href);
        if (id) {
            url.searchParams.set('issue', id);
            window.history.pushState({ relayIssuePanel: true }, '', url);
        } else {
            if (window.history.state?.relayIssuePanel) {
                window.history.back();
                setIssueId(null);
                return;
            }
            url.searchParams.delete('issue');
            window.history.replaceState(null, '', url);
        }
        setIssueId(id);
    }

    return [issueId, select] as const;
}
