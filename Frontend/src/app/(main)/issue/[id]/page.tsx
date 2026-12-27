'use client';

import { useCallback, useEffect, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { IssueSlideOver } from '@/components/IssueSlideOver';

export default function IssuePage() {
    const { id } = useParams<{ id: string }>();
    const router = useRouter();
    const [comment, setComment] = useState<string | null>(null);

    useEffect(() => {
        setComment(new URLSearchParams(window.location.search).get('comment'));
    }, []);

    const setWorkspace = useCallback((id: string) => {
        if (localStorage.getItem('activeWorkspaceId') !== id) {
            localStorage.setItem('activeWorkspaceId', id);
            window.dispatchEvent(new Event('relay:workspace'));
        }
    }, []);

    return <IssueSlideOver onWorkspaceResolved={setWorkspace} key={id} issueId={id} highlightComment={comment} onClose={() => {
        if (localStorage.getItem('activeWorkspaceId')) router.replace('/dashboard');
        else router.replace('/onboarding');
    }} />;
}
