'use client';

import { useState, type FormEvent } from 'react';
import { apiFetch } from '@/lib/api';

export function QuickIssue({ projectId, onCreated }: { projectId: string; onCreated: (id: string) => void }) {
    const [title, setTitle] = useState('');
    const [error, setError] = useState('');
    const [saving, setSaving] = useState(false);

    async function submit(event: FormEvent) {
        event.preventDefault();
        if (!title.trim() || saving) return;
        setSaving(true);
        setError('');
        try {
            const response = await apiFetch(`/api/v1/projects/${projectId}/issues`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ title: title.trim() }),
            });
            const issue = await response.json();
            if (!response.ok) throw new Error(issue.errors?.[0]?.message || issue.message);
            setTitle('');
            onCreated(issue.id);
        } catch (failure) {
            setError(failure instanceof Error ? failure.message : 'Couldn’t save this issue.');
        } finally {
            setSaving(false);
        }
    }

    return <form onSubmit={submit} className="mb-3 space-y-1">
        <div className="flex gap-2">
            <input aria-label="Quick issue title" value={title} onChange={event => setTitle(event.target.value)}
                maxLength={100} placeholder="Add an issue…" className="w-full min-w-0 rounded border border-zinc-200 bg-white p-2 text-sm" />
            <button type="submit" disabled={saving || !title.trim()} className="rounded bg-zinc-900 px-2 text-xs text-white disabled:opacity-40">{saving ? 'Saving…' : 'Add'}</button>
        </div>
        {error && <p role="alert" className="text-xs text-rose-700">{error}</p>}
    </form>;
}
