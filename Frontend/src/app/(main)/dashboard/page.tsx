'use client';

import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { ArrowLeft, ArrowRight, Bookmark, CircleHelp } from 'lucide-react';
import { apiFetch } from '@/lib/api';
import { useProjects } from '@/hooks/useProjects';
import { useIssuePanel } from '@/hooks/useIssuePanel';
import { useRelaySocket } from '@/components/Realtime';
import { IssueSlideOver } from '@/components/IssueSlideOver';

const scopes = [
    { id: 'assigned', name: 'Assigned to me' },
    { id: 'review', name: 'Awaiting my review' },
    { id: 'reported', name: 'Reported by me' },
] as const;
const filters = [
    { id: 'all', name: 'All work' },
    { id: 'overdue', name: 'Overdue' },
    { id: 'today', name: 'Due today' },
    { id: 'blocked', name: 'Blocked' },
    { id: 'review', name: 'In review' },
] as const;
type Scope = typeof scopes[number]['id'];
type Filter = typeof filters[number]['id'];
type WorkView = { scope: Scope; filter: Filter; projectId: string; sort: string };
type SavedView = WorkView & { name: string };
type Item = {
    id: string; key: string; title: string; priority: string; dueDate: string | null;
    project: { name: string }; state: { name: string };
    blockedBy: { blocker: { key: string } }[];
};
type Work = {
    issues: Item[]; total: number; done: number; page: number; pageSize: number;
    counts: Record<Exclude<Filter, 'all'>, number>;
};
const initial: WorkView = { scope: 'assigned', filter: 'all', projectId: '', sort: 'updated' };
const dateFormat = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric' });

function localDay() {
    const day = new Date();
    day.setHours(0, 0, 0, 0);
    const nextDay = new Date(day);
    nextDay.setDate(day.getDate() + 1);
    return { day: day.toISOString(), nextDay: nextDay.toISOString() };
}

export default function MyWorkPage() {
    const { workspace, userId, projects, isLoading: loadingProjects } = useProjects();
    const [view, setView] = useState<WorkView>(initial);
    const [saved, setSaved] = useState<SavedView[]>([]);
    const [name, setName] = useState('');
    const [nameOpen, setNameOpen] = useState(false);
    const [page, setPage] = useState(1);
    const [data, setData] = useState<Work | null>(null);
    const [error, setError] = useState('');
    const [loading, setLoading] = useState(true);
    const [issue, selectIssue] = useIssuePanel();
    const sequence = useRef(0);
    const socket = useRelaySocket();
    const storage = userId && workspace ? `relay:work-views:${userId}:${workspace.id}` : '';

    useEffect(() => {
        if (!storage) return;
        try { setSaved(JSON.parse(localStorage.getItem(storage) ?? '[]')); }
        catch { setSaved([]); }
    }, [storage]);

    const refresh = useCallback(async () => {
        if (!workspace) return;
        const request = ++sequence.current;
        const query = new URLSearchParams({
            scope: view.scope, filter: view.filter, sort: view.sort, page: String(page), ...localDay(),
        });
        if (view.projectId) query.set('projectId', view.projectId);
        try {
            const response = await apiFetch(`/api/v1/workspace/${workspace.id}/work?${query}`);
            if (!response.ok) throw new Error('Couldn’t load your work.');
            const next: Work = await response.json();
            if (request !== sequence.current) return;
            if (page > 1 && (page - 1) * next.pageSize >= next.total) {
                setPage(Math.max(1, Math.ceil(next.total / next.pageSize)));
                return;
            }
            setData(next);
            setError('');
        } catch (failure) {
            if (request === sequence.current) setError(failure instanceof Error ? failure.message : 'Couldn’t load your work.');
        } finally {
            if (request === sequence.current) setLoading(false);
        }
    }, [workspace, view, page]);

    useEffect(() => {
        setLoading(true);
        void refresh();
        return () => { sequence.current++; };
    }, [refresh]);

    useEffect(() => {
        const onRefresh = () => void refresh();
        socket?.on('notification', onRefresh);
        socket?.on('connect', onRefresh);
        window.addEventListener('focus', onRefresh);
        return () => {
            socket?.off('notification', onRefresh);
            socket?.off('connect', onRefresh);
            window.removeEventListener('focus', onRefresh);
        };
    }, [socket, refresh]);

    function apply(next: WorkView) {
        setView(next);
        setPage(1);
    }

    function saveView(event: FormEvent) {
        event.preventDefault();
        if (!storage || !name.trim()) return;
        const label = name.trim();
        const next = [...saved.filter(item => item.name !== label), { ...view, name: label }].slice(-12);
        setSaved(next);
        localStorage.setItem(storage, JSON.stringify(next));
        setName('');
        setNameOpen(false);
    }

    const { day, nextDay } = localDay();
    const overdue = (item: Item) => !!item.dueDate && item.dueDate < day && !['DONE', 'RESOLVED', 'COMPLETED'].includes(item.state.name);
    const today = (item: Item) => !!item.dueDate && item.dueDate >= day && item.dueDate < nextDay && !['DONE', 'RESOLVED', 'COMPLETED'].includes(item.state.name);
    const groups = [
        { name: 'Overdue', rows: data?.issues.filter(overdue) ?? [] },
        { name: 'Due today', rows: data?.issues.filter(today) ?? [] },
        { name: 'Other work', rows: data?.issues.filter(item => !overdue(item) && !today(item)) ?? [] },
    ].filter(group => group.rows.length);

    return <div className="relay-page mx-auto w-full max-w-6xl space-y-6 text-zinc-900">
        <header className="flex flex-wrap items-center justify-between gap-3">
            <div>
                <h1 className="text-[28px] font-semibold tracking-tight">My work</h1>
                {workspace && <p className="text-sm text-zinc-600">{workspace.name}</p>}
            </div>
        </header>
        <div className="flex flex-wrap gap-2 border-b border-zinc-200 pb-3">
            {scopes.map(scope => <button key={scope.id} type="button" aria-pressed={scope.id === view.scope}
                onClick={() => apply({ ...view, scope: scope.id, filter: 'all' })}
                className={`rounded-lg px-3 py-2 text-sm ${scope.id === view.scope ? 'bg-zinc-900 text-white' : 'hover:bg-zinc-100'}`}>{scope.name}</button>)}
        </div>
        <div className="flex flex-wrap items-center gap-2">
            {filters.map(filter => <button key={filter.id} type="button" aria-pressed={filter.id === view.filter}
                onClick={() => apply({ ...view, filter: filter.id })}
                className={`rounded-full border px-3 py-1.5 text-xs ${filter.id === view.filter ? 'border-zinc-700 bg-zinc-100 font-semibold' : 'border-zinc-200 bg-white'}`}>
                {filter.name}{filter.id !== 'all' && data ? ` · ${data.counts[filter.id]}` : ''}
            </button>)}
        </div>
        <div className="flex flex-wrap items-center gap-3 text-sm">
            <label><span className="sr-only">Project</span>
                <select value={view.projectId} onChange={event => apply({ ...view, projectId: event.target.value })} className="rounded border bg-white p-2">
                    <option value="">All projects</option>
                    {projects.map(project => <option key={project.id} value={project.id}>{project.name}</option>)}
                </select>
            </label>
            <label><span className="sr-only">Order by</span>
                <select value={view.sort} onChange={event => apply({ ...view, sort: event.target.value })} className="rounded border bg-white p-2">
                    <option value="updated">Recently updated</option><option value="date">Due date</option><option value="priority">Priority</option>
                </select>
            </label>
            {saved.length > 0 && <select aria-label="Saved views" value="" className="rounded border bg-white p-2"
                onChange={event => {
                    const selected = saved.find(item => item.name === event.target.value);
                    if (selected) apply(selected);
                }}>
                <option value="" disabled>Saved views</option>
                {saved.map(item => <option key={item.name} value={item.name}>{item.name}</option>)}
            </select>}
            <button type="button" disabled={!storage} onClick={() => setNameOpen(value => !value)} className="flex items-center gap-1 underline disabled:opacity-40"><Bookmark size={14} /> Save view</button>
        </div>
        {nameOpen && <form onSubmit={saveView} className="flex flex-wrap items-center gap-2">
            <input aria-label="View name" required maxLength={40} value={name} onChange={event => setName(event.target.value)} className="rounded border p-2 text-sm" />
            <button type="submit" className="rounded bg-zinc-900 px-3 py-2 text-sm text-white">Save</button>
        </form>}
        {loading || loadingProjects ? <p role="status" className="text-sm text-zinc-600">Loading work…</p> : error ?
            <div role="alert" className="rounded border p-4 text-sm">{error} <button type="button" onClick={() => void refresh()} className="underline">Try again</button></div> :
            data && groups.length ? <div className="space-y-5">
                <p className="text-sm text-zinc-600">{data.total} matching · {data.done} completed</p>
                {groups.map(group => <section key={group.name} className="overflow-hidden rounded-lg border border-zinc-200 bg-white">
                    <h2 className="border-b bg-zinc-50 px-4 py-2.5 text-sm font-semibold">{group.name}</h2>
                    {group.rows.map(item => <button key={item.id} type="button" onClick={() => selectIssue(item.id)}
                        className="grid w-full gap-1 border-b border-zinc-100 px-4 py-3 text-left text-sm last:border-0 hover:bg-zinc-50 sm:grid-cols-[6rem_minmax(0,1fr)_9rem_6rem] sm:items-center">
                        <span className="font-mono text-xs text-zinc-500">{item.key}</span>
                        <span><strong className="font-medium">{item.title}</strong><span className="block text-xs text-zinc-500">{item.project.name}{item.blockedBy.length ? ` · Blocked by ${item.blockedBy[0].blocker.key}` : ''}</span></span>
                        <span className="text-xs text-zinc-600">{item.state.name.replaceAll('_', ' ')} · {item.priority.toLowerCase()}</span>
                        <span className="text-xs text-zinc-600">{item.dueDate ? dateFormat.format(new Date(item.dueDate)) : 'No due date'}</span>
                    </button>)}
                </section>)}
                {data.total > data.pageSize && <div className="flex items-center justify-end gap-3 text-sm">
                    <button type="button" disabled={page <= 1} onClick={() => setPage(page - 1)} className="rounded border p-2 disabled:opacity-40" aria-label="Previous page"><ArrowLeft size={16} /></button>
                    <span>Page {page} of {Math.ceil(data.total / data.pageSize)}</span>
                    <button type="button" disabled={page * data.pageSize >= data.total} onClick={() => setPage(page + 1)} className="rounded border p-2 disabled:opacity-40" aria-label="Next page"><ArrowRight size={16} /></button>
                </div>}
            </div> : <div className="rounded-lg border border-dashed p-7 text-sm text-zinc-600">
                <CircleHelp className="mb-2" size={20} />
                {projects.length ? 'No issues match this view.' : 'No accessible projects yet.'}{' '}
                {!projects.length && <Link href="/workspace" className="underline">Open workspace</Link>}
            </div>}
        {issue && <IssueSlideOver key={issue} issueId={issue} onClose={() => { selectIssue(null); void refresh(); }} />}
    </div>;
}
