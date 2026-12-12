import React, { useState, useMemo, useEffect } from 'react';
import { Plus, Search, Trash2, FileText } from 'lucide-react';
import { PageHeader, PageShell } from '@/components/ui/PageHeader';
import { Card } from '@/components/ui/Card';
import { useNotesStore } from '@/store/notesStore';
import { cn } from '@/utils/cn';

// Relative-time label for the note list ("Just now", "2h ago", "May 24").
function timeLabel(ts) {
  if (!ts) return '';
  const diff = Date.now() - ts;
  const min = Math.floor(diff / 60000);
  if (min < 1) return 'Just now';
  if (min < 60) return `${min}m ago`;
  const hr = Math.floor(min / 60);
  if (hr < 24) return `${hr}h ago`;
  const d = new Date(ts);
  const today = new Date();
  if (d.toDateString() === today.toDateString()) return 'Today';
  const yest = new Date(today); yest.setDate(today.getDate() - 1);
  if (d.toDateString() === yest.toDateString()) return 'Yesterday';
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

export function NotesPage() {
  const notes = useNotesStore((s) => s.notes);
  const createNote = useNotesStore((s) => s.create);
  const updateNote = useNotesStore((s) => s.update);
  const removeNote = useNotesStore((s) => s.remove);

  const [activeId, setActiveId] = useState(notes[0]?.id || null);
  const [query, setQuery] = useState('');

  // Keep a valid selection as notes change.
  useEffect(() => {
    if (!notes.find((n) => n.id === activeId)) setActiveId(notes[0]?.id || null);
  }, [notes, activeId]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return notes;
    return notes.filter((n) =>
      (n.title || '').toLowerCase().includes(q) || (n.body || '').toLowerCase().includes(q));
  }, [notes, query]);

  const active = notes.find((n) => n.id === activeId) || null;

  const handleNew = () => {
    const n = createNote();
    setActiveId(n.id);
    setQuery('');
  };

  const handleDelete = (id) => {
    if (window.confirm('Delete this note? This cannot be undone.')) removeNote(id);
  };

  return (
    <PageShell>
      <PageHeader
        title="Notes"
        subtitle="Quick thoughts, kept beautifully."
        right={
          <button
            onClick={handleNew}
            className="inline-flex items-center gap-1.5 rounded-full bg-accent px-3 py-1.5 text-[12px] font-medium text-accent-fg shadow-soft hover:brightness-110"
          >
            <Plus size={12} /> New Note
          </button>
        }
      />

      <div className="grid grid-cols-12 gap-4">
        {/* List */}
        <Card className="col-span-12 md:col-span-4 p-2">
          <div className="relative mb-2 mt-1 px-1">
            <Search size={13} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-soft" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              className="h-8 w-full rounded-lg border border-border bg-app/60 pl-7 pr-3 text-[12px] outline-none placeholder:text-ink-soft focus:border-accent/60"
              placeholder="Search notes"
            />
          </div>

          {filtered.length === 0 ? (
            <div className="grid place-items-center gap-2 p-8 text-center text-ink-soft">
              <FileText size={20} />
              <div className="text-[12px]">{notes.length === 0 ? 'No notes yet.' : 'No matches.'}</div>
              {notes.length === 0 && (
                <button onClick={handleNew} className="mt-1 text-[11.5px] text-accent hover:underline">Create your first note</button>
              )}
            </div>
          ) : (
            <div className="space-y-0.5">
              {filtered.map((n) => (
                <button
                  key={n.id}
                  onClick={() => setActiveId(n.id)}
                  className={cn('group block w-full rounded-lg p-2 text-left transition-colors',
                    active?.id === n.id ? 'bg-muted' : 'hover:bg-muted/60')}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="truncate text-[12.5px] font-medium">{n.title || 'Untitled note'}</div>
                    <span
                      onClick={(e) => { e.stopPropagation(); handleDelete(n.id); }}
                      className="grid h-5 w-5 shrink-0 place-items-center rounded-md text-ink-soft opacity-0 transition-opacity hover:bg-rose-500/15 hover:text-rose-500 group-hover:opacity-100"
                      aria-label="Delete note"
                    >
                      <Trash2 size={11} />
                    </span>
                  </div>
                  <div className="line-clamp-1 text-[10.5px] text-ink-soft">{n.body || 'No additional text'}</div>
                  <div className="mt-1 text-[9.5px] uppercase tracking-wider text-ink-soft">{timeLabel(n.updatedAt)}</div>
                </button>
              ))}
            </div>
          )}
        </Card>

        {/* Editor */}
        <Card className="col-span-12 md:col-span-8 p-6">
          {active ? (
            <>
              <input
                value={active.title}
                onChange={(e) => updateNote(active.id, { title: e.target.value })}
                placeholder="Untitled note"
                className="w-full bg-transparent font-serif-display text-3xl outline-none placeholder:text-ink-soft/50"
              />
              <div className="mt-1 text-[10.5px] uppercase tracking-wider text-ink-soft">{timeLabel(active.updatedAt)}</div>
              <textarea
                value={active.body}
                onChange={(e) => updateNote(active.id, { body: e.target.value })}
                placeholder="Start writing… your note saves automatically."
                className="mt-4 h-[50vh] w-full resize-none bg-transparent text-[13px] leading-relaxed text-ink outline-none placeholder:text-ink-soft/60"
              />
            </>
          ) : (
            <div className="grid h-full place-items-center gap-3 py-16 text-center text-ink-soft">
              <FileText size={28} />
              <div className="text-[13px]">Select a note, or create a new one.</div>
              <button onClick={handleNew} className="inline-flex items-center gap-1.5 rounded-full bg-accent px-3 py-1.5 text-[12px] font-medium text-accent-fg shadow-soft hover:brightness-110">
                <Plus size={12} /> New Note
              </button>
            </div>
          )}
        </Card>
      </div>
    </PageShell>
  );
}
