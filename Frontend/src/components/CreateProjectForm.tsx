'use client';

import { useState, type FormEvent } from 'react';
import { apiFetch } from '@/lib/api';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

export function CreateProjectForm({ workspaceId, onCreated }: {
    workspaceId: string;
    onCreated: (id: string) => void;
}) {
    const [name, setName] = useState('');
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState('');

    async function submit(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        if (saving || !name.trim()) return;
        setSaving(true);
        setError('');
        try {
            const response = await apiFetch(`/api/v1/project/${workspaceId}/create`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ name: name.trim() }),
            });
            const project = await response.json();
            if (!response.ok) throw new Error(project.errors?.[0]?.message ?? project.message ?? 'Couldn’t create this project.');
            onCreated(project.id);
        } catch (failure) {
            setError(failure instanceof Error ? failure.message : 'Couldn’t create this project.');
        } finally {
            setSaving(false);
        }
    }

    return <form onSubmit={submit} className="space-y-3">
        <label className="grid gap-1.5 text-sm font-medium">
            Project name
            <Input autoFocus value={name} maxLength={80} required onChange={event => setName(event.target.value)} />
        </label>
        {error && <p role="alert" className="text-sm text-rose-700">{error}</p>}
        <Button type="submit" disabled={saving || !name.trim()}>{saving ? 'Creating…' : 'Create project'}</Button>
    </form>;
}
