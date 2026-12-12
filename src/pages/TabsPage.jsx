import React from 'react';
import { motion } from 'framer-motion';
import {
  Plus, X, PanelLeft, Columns2, Layers, LayoutGrid, ChevronDown, ChevronUp,
  Pencil, Check, Trash2,
} from 'lucide-react';
import { PageHeader, PageShell } from '@/components/ui/PageHeader';
import { Card } from '@/components/ui/Card';
import { Favicon } from '@/components/ui/Favicon';
import { PageIcon } from '@/components/ui/PageIcon';
import { useTabStore } from '@/store/tabStore';
import { useWorkspaceStore } from '@/store/workspaceStore';
import { usePrefsStore } from '@/store/prefsStore';
import { toast } from '@/components/overlays/Toast';
import { cn } from '@/utils/cn';

export function TabsPage() {
  const tabs        = useTabStore((s) => s.tabs);
  const activeId    = useTabStore((s) => s.activeId);
  const setActive   = useTabStore((s) => s.setActive);
  const close       = useTabStore((s) => s.close);
  const openNewTab  = useTabStore((s) => s.openNewTab);
  const workspaces  = useWorkspaceStore((s) => s.workspaces);
  const activeWsId  = useWorkspaceStore((s) => s.activeId);
  const setWs       = useWorkspaceStore((s) => s.setActive);

  const tabsPosition = usePrefsStore((s) => s.tabsPosition);
  const setKey       = usePrefsStore((s) => s.setKey);
  const groups       = useTabStore((s) => s.groups);
  const createGroup  = useTabStore((s) => s.createGroup);
  const assignGroup  = useTabStore((s) => s.assignGroup);
  const renameGroup  = useTabStore((s) => s.renameGroup);
  const setGroupColor = useTabStore((s) => s.setGroupColor);
  const toggleGroupCollapsed = useTabStore((s) => s.toggleGroupCollapsed);
  const removeGroup  = useTabStore((s) => s.removeGroup);
  const [editingGroup, setEditingGroup] = React.useState(null);
  const [groupName, setGroupName] = React.useState('');

  const webTabs = tabs.filter((t) => t.kind === 'web' && !t.glance && !t.aiPanel);
  const wsTabs  = tabs.filter((t) => t.workspaceId === activeWsId && !t.glance);
  const groupColors = ['#f97316', '#3b82f6', '#8b5cf6', '#10b981', '#ec4899', '#eab308'];

  const STATS = [
    { l: 'Total Tabs',      v: tabs.length },
    { l: 'Web Pages',       v: webTabs.length },
    { l: 'This Workspace',  v: wsTabs.length },
    { l: 'Workspaces',      v: workspaces.length },
  ];

  const toggleVerticalTabs = () => {
    const next = tabsPosition === 'side' ? 'top' : 'side';
    setKey('tabsPosition', next);
    toast.success(next === 'side' ? 'Vertical tabs on — top strip hidden' : 'Vertical tabs off — top strip restored');
  };

  const splitView = () => {
    toast.info('Split view is coming in v0.2');
  };

  return (
    <PageShell>
      <PageHeader
        title="Tab Management"
        subtitle="Organize, group and manage your tabs efficiently."
        right={
          <>
            <button
              onClick={toggleVerticalTabs}
              className={cn('inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-[12px] transition-colors',
                tabsPosition === 'side'
                  ? 'border-accent/40 bg-accent-soft text-accent'
                  : 'border-border bg-card text-ink-soft hover:bg-muted hover:text-ink')}
            >
              <PanelLeft size={12} /> Vertical Tabs {tabsPosition === 'side' && '· On'}
            </button>
            <button onClick={splitView} className="v-pill text-[12px]">
              <Columns2 size={12} /> Split View
            </button>
          </>
        }
      />

      <div className="mb-5 grid grid-cols-2 gap-3 md:grid-cols-4">
        {STATS.map((s) => (
          <Card key={s.l} className="p-3">
            <div className="text-[10.5px] uppercase tracking-wider text-ink-soft">{s.l}</div>
            <div className="font-serif-display text-3xl">{s.v}</div>
          </Card>
        ))}
      </div>

      <div className="mb-2 flex items-center justify-between">
        <div className="text-[10.5px] font-semibold uppercase tracking-wider text-ink-soft">Tab Groups</div>
        <button
          type="button"
          onClick={() => { const group = createGroup(null); if (group) toast.success(`${group.name} created`); }}
          className="inline-flex items-center gap-1 text-[11px] text-accent hover:underline"
        >
          <Plus size={11} /> Create group
        </button>
      </div>

      {groups.length === 0 ? (
        <Card className="mb-5 border-dashed p-5 text-center">
          <Layers className="mx-auto text-ink-soft" size={22} />
          <div className="mt-2 text-[12.5px] font-semibold">No tab groups yet</div>
          <div className="mt-1 text-[10.5px] text-ink-soft">Group the active tab, then move other tabs into it from this page or a tab’s context menu.</div>
        </Card>
      ) : (
        <div className="mb-5 grid grid-cols-1 gap-3 lg:grid-cols-2">
          {groups.map((group) => {
            const groupedTabs = tabs.filter((item) => item.groupId === group.id);
            const editing = editingGroup === group.id;
            return (
              <Card key={group.id} className="overflow-hidden">
                <div className="flex items-center gap-2.5 border-b border-border/60 px-3.5 py-3">
                  <span className="h-3 w-3 shrink-0 rounded-full" style={{ backgroundColor: group.color }} />
                  {editing ? (
                    <form className="flex min-w-0 flex-1 items-center gap-1.5" onSubmit={(event) => { event.preventDefault(); renameGroup(group.id, groupName); setEditingGroup(null); }}>
                      <input autoFocus value={groupName} onChange={(event) => setGroupName(event.target.value.slice(0, 50))} className="h-7 min-w-0 flex-1 rounded-lg border border-accent/40 bg-app px-2 text-[11.5px] outline-none" />
                      <button type="submit" className="grid h-7 w-7 place-items-center rounded-lg bg-accent-soft text-accent" aria-label="Save group name"><Check size={12} /></button>
                    </form>
                  ) : (
                    <button type="button" onClick={() => { setEditingGroup(group.id); setGroupName(group.name); }} className="flex min-w-0 flex-1 items-center gap-1.5 text-left">
                      <span className="truncate text-[12.5px] font-semibold">{group.name}</span><Pencil size={10.5} className="text-ink-soft" />
                    </button>
                  )}
                  <span className="rounded-full bg-muted px-1.5 py-0.5 text-[9.5px] text-ink-soft">{groupedTabs.length}</span>
                  <button type="button" onClick={() => toggleGroupCollapsed(group.id)} className="grid h-7 w-7 place-items-center rounded-lg text-ink-soft hover:bg-muted hover:text-ink" title={group.collapsed ? 'Expand group' : 'Collapse group'}>
                    {group.collapsed ? <ChevronDown size={13} /> : <ChevronUp size={13} />}
                  </button>
                  <button type="button" onClick={() => removeGroup(group.id)} className="grid h-7 w-7 place-items-center rounded-lg text-ink-soft hover:bg-rose-500/10 hover:text-rose-500" title="Delete group"><Trash2 size={12} /></button>
                </div>

                <div className="flex items-center gap-1.5 px-3.5 py-2">
                  <span className="mr-1 text-[9.5px] uppercase tracking-wider text-ink-soft">Color</span>
                  {groupColors.map((color) => (
                    <button key={color} type="button" onClick={() => setGroupColor(group.id, color)} aria-label={`Use group color ${color}`} className={cn('h-4 w-4 rounded-full ring-offset-2 ring-offset-card transition-transform hover:scale-110', group.color === color && 'ring-2 ring-ink/40')} style={{ backgroundColor: color }} />
                  ))}
                  <span className="ml-auto text-[9.5px] text-ink-soft">{group.collapsed ? 'Collapsed in tab bars' : 'Expanded in tab bars'}</span>
                </div>

                <div className="border-t border-border/50 px-2.5 py-2">
                  {groupedTabs.length === 0 ? (
                    <div className="rounded-lg border border-dashed border-border p-3 text-center text-[10.5px] text-ink-soft">No tabs in this group.</div>
                  ) : (
                    <ul className="space-y-0.5">
                      {groupedTabs.map((item) => (
                        <li key={item.id} className="flex items-center gap-2 rounded-lg px-2 py-1.5 hover:bg-muted/50">
                          {item.kind === 'page' ? <PageIcon page={item.page} size={13} /> : <Favicon url={item.url} src={item.favicon} size={13} />}
                          <button type="button" onClick={() => setActive(item.id)} className="min-w-0 flex-1 truncate text-left text-[10.5px]">{item.title || 'New Tab'}</button>
                          <select value={item.groupId || ''} onChange={(event) => assignGroup(item.id, event.target.value || null)} className="h-6 max-w-28 rounded-md border border-border bg-app px-1 text-[9.5px] text-ink-soft outline-none">
                            <option value="">No group</option>
                            {groups.map((option) => <option key={option.id} value={option.id}>{option.name}</option>)}
                          </select>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </Card>
            );
          })}
        </div>
      )}

      {/* Open tabs grouped by real workspace */}
      <div className="mb-2 flex items-center justify-between">
        <div className="text-[10.5px] font-semibold uppercase tracking-wider text-ink-soft">Open Tabs by Workspace</div>
        <button onClick={() => openNewTab(activeWsId)} className="inline-flex items-center gap-1 text-[11px] text-accent hover:underline">
          <Plus size={11} /> New tab
        </button>
      </div>

      <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
        {workspaces.map((w) => {
          const list = tabs.filter((t) => t.workspaceId === w.id && !t.glance);
          return (
            <Card key={w.id} className="p-4">
              <button
                onClick={() => setWs(w.id)}
                className="mb-2 flex w-full items-center gap-2 text-left"
              >
                <span className="grid h-6 w-6 place-items-center rounded-md bg-muted text-ink-soft"><Layers size={12} /></span>
                <span className="text-[12.5px] font-semibold">{w.name}</span>
                <span className="ml-auto rounded-full bg-muted px-1.5 py-0.5 text-[10px] text-ink-soft">{list.length}</span>
              </button>

              {list.length === 0 ? (
                <div className="rounded-lg border border-dashed border-border bg-app/40 p-3 text-center text-[11px] text-ink-soft">
                  No tabs here yet.
                </div>
              ) : (
                <ul className="space-y-0.5">
                  {list.map((t) => {
                    const active = t.id === activeId;
                    return (
                      <li key={t.id}>
                        <div className={cn('group flex items-center gap-2 rounded-lg px-2 py-1.5 text-[12px] transition-colors',
                          active ? 'bg-accent-soft' : 'hover:bg-muted/60')}>
                          <button
                            onClick={() => { setWs(w.id); setActive(t.id); }}
                            className="flex min-w-0 flex-1 items-center gap-2 text-left"
                          >
                            {t.kind === 'page'
                              ? <PageIcon page={t.page} size={14} />
                              : <Favicon url={t.url} src={t.favicon} size={14} />}
                            <span className="truncate">{t.title || 'New Tab'}</span>
                          </button>
                          <button
                            onClick={() => close(t.id)}
                            className="opacity-0 transition-opacity group-hover:opacity-100"
                            aria-label="Close tab"
                          >
                            <X size={12} className="text-ink-soft hover:text-ink" />
                          </button>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </Card>
          );
        })}
      </div>

      {/* Layout hint */}
      <Card className="mt-5 p-4">
        <div className="flex items-center gap-3">
          <span className="grid h-9 w-9 place-items-center rounded-xl bg-accent-soft text-accent"><LayoutGrid size={16} /></span>
          <div className="min-w-0 flex-1">
            <div className="text-[12.5px] font-semibold">Tab layout</div>
            <div className="text-[10.5px] text-ink-soft">
              {tabsPosition === 'side'
                ? 'Vertical tabs are on — tabs show only in the sidebar. The top strip is hidden.'
                : 'Tabs show in the top strip. Turn on Vertical Tabs to move them to the sidebar.'}
            </div>
          </div>
          <button onClick={toggleVerticalTabs} className="v-pill text-[11.5px]">
            <PanelLeft size={12} /> {tabsPosition === 'side' ? 'Use top tabs' : 'Use vertical tabs'}
          </button>
        </div>
      </Card>
    </PageShell>
  );
}
