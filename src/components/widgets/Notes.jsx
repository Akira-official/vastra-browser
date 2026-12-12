import React from 'react';
import { Card } from '../ui/Card';
import { ChevronRight, FileText } from 'lucide-react';
import { useNotesStore } from '@/store/notesStore';
import { useTabStore } from '@/store/tabStore';
import { useWorkspaceStore } from '@/store/workspaceStore';

// Home dashboard "Notes" widget — shows your most recent real notes and opens
// the full Notes page. No fake data; reads from the notes store.
export function Notes() {
  const notes = useNotesStore((s) => s.notes).slice(0, 4);
  const openPage = useTabStore((s) => s.openPage);
  const ws = useWorkspaceStore((s) => s.activeId);
  const openNotes = () => openPage('notes', ws, 'Notes');

  return (
    <Card className="p-4">
      <div className="mb-2 flex items-center justify-between">
        <div className="text-[10px] font-semibold uppercase tracking-wider text-ink-soft">Notes</div>
        <button onClick={openNotes} className="inline-flex items-center gap-0.5 text-[11px] text-ink-soft hover:text-ink">
          View all <ChevronRight size={12} />
        </button>
      </div>
      {notes.length === 0 ? (
        <button onClick={openNotes} className="flex w-full items-center gap-2 rounded-lg border border-dashed border-border bg-app/40 p-3 text-left text-[11.5px] text-ink-soft hover:border-accent/40 hover:text-ink">
          <FileText size={13} /> No notes yet — create one
        </button>
      ) : (
        <ul className="space-y-1.5">
          {notes.map((n, i) => (
            <li key={n.id}>
              <button onClick={openNotes} className="flex w-full items-center gap-2 rounded-md p-1 text-left text-[12.5px] hover:bg-muted/60">
                <span className="grid h-4 w-4 shrink-0 place-items-center rounded border border-border text-[9px] text-ink-soft">{i + 1}</span>
                <span className="truncate">{n.title || n.body || 'Untitled note'}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
