'use client';

import { useCallback, useEffect, useRef, useState, type PointerEvent } from 'react';
import { apiFetch } from '@/lib/api';
import { useProjectEvents } from '@/hooks/useProjectEvents';
import { Eraser, Pen, RotateCcw } from 'lucide-react';

type Point = { x: number; y: number };
type Stroke = { id: string; color: string; width: number; points: Point[] };
const colors = ['#171717', '#0ea5e9', '#10b981', '#e11d48', '#7c3aed'];

export function WhiteboardView({ projectId }: { projectId: string }) {
    const canvas = useRef<HTMLCanvasElement>(null);
    const drawing = useRef<Stroke | null>(null);
    const saved = useRef<Stroke[]>([]);
    const reads = useRef(0);
    const endpoint = `/api/v1/projects/${projectId}/whiteboard`;
    const [color, setColor] = useState(colors[1]);
    const [erase, setErase] = useState(false);
    const [status, setStatus] = useState('Loading…');
    const [saving, setSaving] = useState(false);
    const [ready, setReady] = useState(false);

    const redraw = useCallback(() => {
        const ctx = canvas.current?.getContext('2d');
        if (!ctx) return;
        ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height);
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        const visible = drawing.current ? [...saved.current, drawing.current] : saved.current;
        for (const stroke of visible) {
            if (!stroke.points?.length) continue;
            ctx.globalCompositeOperation = stroke.color === 'ERASER' ? 'destination-out' : 'source-over';
            ctx.strokeStyle = stroke.color === 'ERASER' ? '#000000' : stroke.color;
            ctx.lineWidth = stroke.width;
            ctx.beginPath();
            ctx.moveTo(stroke.points[0].x, stroke.points[0].y);
            for (const { x, y } of stroke.points) ctx.lineTo(x, y);
            if (stroke.points.length === 1) ctx.lineTo(stroke.points[0].x + 0.01, stroke.points[0].y);
            ctx.stroke();
        }
        ctx.globalCompositeOperation = 'source-over';
    }, []);

    const refresh = useCallback(async () => {
        const sequence = ++reads.current;
        try {
            const response = await apiFetch(endpoint);
            if (!response.ok) throw new Error(response.status === 403 ? 'You no longer have access to this board.' : 'Couldn’t load the drawing.');
            const { board } = await response.json();
            if (sequence !== reads.current) return;
            saved.current = Array.isArray(board) ? board : [];
            setReady(true);
            setStatus('Saved');
            redraw();
        } catch (error) {
            if (sequence !== reads.current) return;
            saved.current = [];
            drawing.current = null;
            setReady(false);
            redraw();
            setStatus(error instanceof Error ? error.message : 'Couldn’t load the drawing.');
        }
    }, [endpoint, redraw]);

    useEffect(() => {
        void refresh();
        return () => { reads.current++; };
    }, [refresh]);
    useProjectEvents(projectId, 'whiteboardChanged', refresh);

    function point(event: PointerEvent<HTMLCanvasElement>): Point {
        const rect = event.currentTarget.getBoundingClientRect();
        return {
            x: Math.max(0, Math.min(2000, (event.clientX - rect.left) * 2000 / rect.width)),
            y: Math.max(0, Math.min(1200, (event.clientY - rect.top) * 1200 / rect.height)),
        };
    }

    async function save(stroke?: Stroke) {
        setSaving(true);
        setStatus('Saving…');
        try {
            const response = await apiFetch(stroke ? `${endpoint}/strokes` : endpoint, stroke ? {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(stroke),
            } : { method: 'DELETE' });
            if (!response.ok) throw new Error();
            await refresh();
        } catch {
            await refresh();
            setStatus('Couldn’t save the change. Try again.');
        } finally {
            setSaving(false);
        }
    }

    return <section aria-label="Project whiteboard" className="flex min-h-0 flex-1 flex-col overflow-auto">
        <div className="flex flex-wrap items-center gap-2 border-b border-zinc-200 bg-white px-4 py-2">
            <button type="button" aria-label="Pen" aria-pressed={!erase} onClick={() => setErase(false)} className="rounded p-2 hover:bg-zinc-100"><Pen size={17} /></button>
            <button type="button" aria-label="Eraser" aria-pressed={erase} onClick={() => setErase(true)} className="rounded p-2 hover:bg-zinc-100"><Eraser size={17} /></button>
            {colors.map(ink => <button key={ink} type="button" aria-label={`Ink ${ink}`} aria-pressed={!erase && ink === color}
                onClick={() => { setColor(ink); setErase(false); }} className={`h-6 w-6 rounded-full border ${!erase && ink === color ? 'ring-2 ring-zinc-700 ring-offset-2' : ''}`} style={{ background: ink }} />)}
            <button type="button" disabled={!ready || saving} onClick={() => void save()} className="flex items-center gap-1 rounded px-2 py-1 text-sm hover:bg-zinc-100 disabled:opacity-50">
                <RotateCcw size={15} /> Clear board
            </button>
            <span role="status" className="ml-auto text-xs text-zinc-600">{status}</span>
            {!ready && <button type="button" onClick={() => void refresh()} className="text-sm underline">Reload</button>}
        </div>
        <canvas ref={canvas} width={2000} height={1200} aria-label="Shared drawing surface" className="w-full shrink-0 touch-none bg-white"
            onPointerDown={event => {
                if (!ready || saving || drawing.current || event.button !== 0) return;
                event.currentTarget.setPointerCapture(event.pointerId);
                drawing.current = {
                    id: globalThis.crypto.randomUUID(), color: erase ? 'ERASER' : color, width: erase ? 20 : 4, points: [point(event)],
                };
                redraw();
            }}
            onPointerMove={event => {
                const stroke = drawing.current;
                if (!stroke || !event.currentTarget.hasPointerCapture(event.pointerId) || stroke.points.length >= 1999) return;
                stroke.points.push(point(event));
                redraw();
            }}
            onPointerUp={event => {
                const stroke = drawing.current;
                if (!stroke || !event.currentTarget.hasPointerCapture(event.pointerId)) return;
                stroke.points.push(point(event));
                drawing.current = null;
                saved.current = [...saved.current, stroke];
                redraw();
                void save(stroke);
            }}
            onPointerCancel={() => { drawing.current = null; redraw(); }} />
    </section>;
}
