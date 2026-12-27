'use client';

import { useState, useRef, useEffect } from 'react';
import { Search, Bell, Menu, X, Plus } from 'lucide-react';
import { Inter } from 'next/font/google';
import { useUser } from '@/hooks/useUser';
import { useProjects } from '@/hooks/useProjects';
import Link from 'next/link';
import { Sidebar } from './Sidebar';
import { usePathname, useRouter } from 'next/navigation';
import { apiFetch } from '@/lib/api';
import { useNotifications } from '@/hooks/useNotifications';
import { CreateIssueModal } from './CreateIssueModal';

const firaSans = Inter({ 
    weight: ['400', '500', '600', '700'],
    subsets: ['latin'],
    display: 'swap',
});

export function Navbar() {
    const { user } = useUser();
    const { projects, workspace, workspaces } = useProjects();
    const router = useRouter();
    const pathname = usePathname();
    const { notifications } = useNotifications();
    const unread = notifications.filter(item => !item.read).length;
    const [createIn, setCreateIn] = useState('');
    const projectPicker = useRef<HTMLDialogElement>(null);
    const [matches, setMatches] = useState<{ projects: { id: string; name: string; key: string }[]; issues: { id: string; title: string; key: string }[] }>({ projects: [], issues: [] });
    const [searchStatus, setSearchStatus] = useState('');
    const drawer = useRef<HTMLDialogElement>(null);
    const [menuOpen, setMenuOpen] = useState(false);

    useEffect(() => {
        const desktop = window.matchMedia('(min-width: 768px)');
        const closeOnDesktop = () => { if (desktop.matches) drawer.current?.close(); };
        desktop.addEventListener('change', closeOnDesktop);
        return () => desktop.removeEventListener('change', closeOnDesktop);
    }, []);
    
    const [searchTerm, setSearchTerm] = useState("");
    const [isSearchOpen, setIsSearchOpen] = useState(false);
    const searchRef = useRef<HTMLDivElement>(null);

    // Close dropdown on outside click
    useEffect(() => {
        const handleClickOutside = (event: MouseEvent) => {
            if (searchRef.current && !searchRef.current.contains(event.target as Node)) {
                setIsSearchOpen(false);
            }
        };
        document.addEventListener("mousedown", handleClickOutside);
        return () => document.removeEventListener("mousedown", handleClickOutside);
    }, []);

    useEffect(() => {
        const term = searchTerm.trim();
        if (!term || !workspace || !isSearchOpen) return;
        const controller = new AbortController();
        const timer = window.setTimeout(async () => {
            try {
                const result = await apiFetch(`/api/v1/workspace/${workspace.id}/search?q=${encodeURIComponent(term)}`, { signal: controller.signal });
                if (!result.ok) throw new Error();
                setMatches(await result.json());
                setSearchStatus('');
            } catch {
                if (!controller.signal.aborted) setSearchStatus('Couldn’t search. Try again.');
            }
        }, 230);
        return () => { clearTimeout(timer); controller.abort(); };
    }, [isSearchOpen, searchTerm, workspace]);

    function createIssue() {
        const current = projects.find(project => pathname === `/project/${project.id}`);
        if (current || projects.length === 1) setCreateIn((current ?? projects[0]).id);
        else projectPicker.current?.showModal();
    }

    return (
        <header className={`h-16 bg-white/80 backdrop-blur-md flex items-center justify-between gap-2 px-3 sm:px-6 sticky top-0 z-40 shrink-0 border-b border-zinc-200/80 ${firaSans.className}`}>
            <button type="button" aria-label="Open navigation" aria-haspopup="dialog" onClick={() => { setMenuOpen(true); drawer.current?.showModal(); }} className="md:hidden p-2 rounded-md hover:bg-zinc-100"><Menu size={20} /></button>
            <dialog ref={drawer} aria-label="Workspace navigation" className="relay-drawer" onClose={() => setMenuOpen(false)} onClick={event => {
                if (event.target === drawer.current || (event.target as Element).closest('a')) drawer.current?.close();
            }}>
                {menuOpen && <div className="relative h-full w-fit">
                    <button aria-label="Close navigation" onClick={() => drawer.current?.close()} className="absolute right-3 top-4 p-2"><X size={16} /></button>
                    <Sidebar mobile />
                </div>}
            </dialog>
            {workspace && (
                <select aria-label="Switch workspace" value={workspace.id} className="max-w-24 sm:max-w-44 truncate rounded-md border border-zinc-200 bg-white px-2 py-2 text-xs"
                    onChange={event => {
                        if (event.target.value === 'manage') return window.location.assign('/onboarding');
                        localStorage.setItem('activeWorkspaceId', event.target.value);
                        window.location.assign('/dashboard');
                    }}>
                    {workspaces.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
                    <option value="manage">Create or join…</option>
                </select>
            )}
            <div className="flex-1 max-w-md relative" ref={searchRef}>
                <div className="flex items-center gap-2.5 w-full h-9 px-3 rounded-lg bg-zinc-100/70 border border-transparent focus-within:border-zinc-300 focus-within:bg-white transition-colors">
                    <Search size={16} className="text-zinc-400 shrink-0" />
                    <input
                        type="text"
                        disabled={!workspace}
                        aria-label="Search projects and issues" onKeyDown={event => { if (event.key === "Escape") setIsSearchOpen(false); }}
                        placeholder="Search work…"
                        value={searchTerm}
                        onChange={(e) => {
                            setSearchTerm(e.target.value);
                            setMatches({ projects: [], issues: [] });
                            setSearchStatus(e.target.value.trim() ? 'Searching…' : '');
                            setIsSearchOpen(true);
                        }}
                        onFocus={() => setIsSearchOpen(true)}
                        className="bg-transparent border-none outline-none text-[13px] text-zinc-900 placeholder-zinc-400 w-full"
                    />
                </div>
                
                {/* Search Dropdown */}
                {isSearchOpen && searchTerm && (
                    <div className="absolute top-full left-0 mt-3 w-full max-w-md bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-md shadow-lg py-2 z-50 overflow-hidden max-h-[300px] overflow-y-auto custom-scrollbar">
                        {matches.issues.map(issue => <Link key={issue.id} href={`/issue/${issue.id}`}
                            onClick={() => { setSearchTerm(''); setIsSearchOpen(false); }}
                            className="block px-4 py-2 text-sm text-zinc-800 hover:bg-zinc-100">
                            <span className="mr-2 font-mono text-xs text-zinc-500">{issue.key}</span>{issue.title}
                        </Link>)}
                        {matches.projects.map(project => <Link key={project.id} href={`/project/${project.id}`}
                            onClick={() => { setSearchTerm(''); setIsSearchOpen(false); }}
                            className="block px-4 py-2 text-sm text-zinc-800 hover:bg-zinc-100">
                            <span className="mr-2 font-mono text-xs text-zinc-500">{project.key}</span>{project.name}
                        </Link>)}
                        {!matches.issues.length && !matches.projects.length && <p role="status" className="px-4 py-3 text-xs text-zinc-500">{searchStatus || 'No matching work.'}</p>}
                    </div>
                )}
            </div>

            {projects.length > 0 && <button type="button" onClick={createIssue} aria-label="Create issue" className="flex shrink-0 items-center gap-1 rounded-md bg-zinc-900 px-2 py-2 text-xs text-white"><Plus size={15} /><span className="hidden sm:inline">Issue</span></button>}
            <dialog ref={projectPicker} className="m-auto w-[min(92vw,380px)] rounded-lg border p-5 backdrop:bg-black/40">
                <form method="dialog" className="mb-3 flex items-center justify-between"><h2 className="font-semibold">Choose a project</h2><button aria-label="Close project picker"><X size={16} /></button></form>
                <div className="grid gap-2">{projects.map(project => <button key={project.id} type="button" className="rounded border px-3 py-2 text-left text-sm"
                    onClick={() => { projectPicker.current?.close(); setCreateIn(project.id); }}>{project.name}</button>)}</div>
            </dialog>
            {createIn && <CreateIssueModal isOpen projectId={createIn} onClose={() => setCreateIn('')} onSuccess={id => router.push(`/issue/${id}`)} />}

            {/* Right Nav Actions */}
            <div className="flex items-center gap-1 sm:gap-4 sm:pl-4">
                {/* Notification Bell */}
                <Link href="/notifications" aria-label={unread ? `Inbox, ${unread} unread` : "Inbox"} className="w-9 h-9 flex items-center justify-center text-zinc-500 hover:text-zinc-900 hover:bg-zinc-100 rounded-lg transition-colors relative shrink-0">
                    <Bell size={18} strokeWidth={2} />
                    {!!unread && <span className="absolute right-0 top-0 rounded-full bg-rose-600 px-1 text-[9px] text-white">{unread}</span>}
                </Link>

                <div className="w-px h-6 bg-zinc-200" />

                {/* User Profile */}
                <Link href="/settings" aria-label="Account settings" className="flex items-center gap-2.5 cursor-pointer group shrink-0 pl-1 pr-2 py-1 rounded-lg hover:bg-zinc-100 transition-colors">
                    <div className="w-8 h-8 rounded-full overflow-hidden ring-1 ring-zinc-200 transition-colors shrink-0">
                        <img
                            src={user?.avatar || '/4092564-about-mobile-ui-profile-ui-user-website_114033.svg'}
                            alt={user?.name || "User"}
                            className="w-full h-full object-cover bg-zinc-100"
                        />
                    </div>
                    <div className="flex flex-col items-start leading-tight min-w-0 max-w-[140px] hidden sm:flex">
                        <span className="text-[13px] font-semibold text-zinc-900 truncate w-full">{user ? user.name : "Loading..."}</span>
                        <span className="text-[11px] text-zinc-500 truncate w-full">{user ? user.email : "..."}</span>
                    </div>
                </Link>
            </div>
        </header>
    );
}
