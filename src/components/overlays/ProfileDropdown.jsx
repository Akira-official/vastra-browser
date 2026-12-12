import React, { useEffect, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  X, User, Building2, LogOut, Check, ChevronRight, Pencil, VenetianMask,
  RefreshCw, ShieldCheck, ExternalLink,
} from 'lucide-react';
import { useUIStore } from '@/store/uiStore';
import { useSessionStore } from '@/store/sessionStore';
import { useTabStore } from '@/store/tabStore';
import { useWorkspaceStore } from '@/store/workspaceStore';
import { usePrefsStore } from '@/store/prefsStore';
import { Avatar } from '../ui/Avatar';
import { ProfileEditor } from './ProfileEditor';
import { Glyph } from '../ui/Glyph';
import { toast } from './Toast';
import { useDialog } from '@/hooks/useDialog';

const GOOGLE_ACCOUNT_URL = 'https://myaccount.google.com/';

export function ProfileDropdown() {
  const open = useUIStore((state) => state.showProfile);
  const close = useUIStore((state) => state.setProfile);
  const anchor = useUIStore((state) => state.profileAnchor);
  const fromToolbar = anchor === 'toolbar';
  // Side-tabs mode has a single 44px toolbar row; top-tabs adds the tab strip.
  const toolbarBottom = usePrefsStore((state) => state.tabsPosition) === 'side' ? 50 : 90;
  const setRoute = useUIStore((state) => state.setSidebarRoute);
  const openSettingsSection = useUIStore((state) => state.openSettingsSection);
  const user = useSessionStore((state) => state.user);
  const guestId = useSessionStore((state) => state.guestId);
  const profile = useSessionStore((state) => state.profile);
  const google = useSessionStore((state) => state.googleConnection);
  const checkGoogleConnection = useSessionStore((state) => state.checkGoogleConnection);
  const openPage = useTabStore((state) => state.openPage);
  const openWeb = useTabStore((state) => state.openWeb);
  const openIncognito = useTabStore((state) => state.openIncognito);
  const workspaceId = useWorkspaceStore((state) => state.activeId);
  const [editorOpen, setEditorOpen] = useState(false);
  // Escape already closed this via the global hotkey, but the menu also needs
  // a focus trap and focus restoration for keyboard-only users.
  const { ref: menuRef, dialogProps } = useDialog(open, () => close(false), { label: 'Profile and account menu' });

  useEffect(() => {
    if (open) checkGoogleConnection();
  }, [open, checkGoogleConnection]);

  const goSettings = (section) => {
    openSettingsSection(section);
    openPage('settings', workspaceId, 'Settings');
    setRoute('settings');
    close(false);
  };

  const goWorkspaces = () => {
    openPage('workspaces', workspaceId, 'Workspaces');
    setRoute('workspaces');
    close(false);
  };

  const openGooglePage = (url) => {
    // These are fixed HTTPS destinations. Google's own page owns the complete
    // authentication flow; Vastra never asks for or stores a password/token.
    openWeb(url, workspaceId, { incognito: false });
    close(false);
  };

  const openPrivateWindow = () => {
    if (window.vastra?.window?.newIncognitoWindow) window.vastra.window.newIncognitoWindow({ workspaceId });
    else openIncognito(workspaceId);
    close(false);
  };

  const currentName = profile?.name || user?.name || 'Guest';
  const isGoogleUser = user?.provider === 'google';
  const profiles = [{
    name: currentName,
    plan: isGoogleUser
      ? (profile?.email || user?.email || 'Google account')
      : user ? 'Vastra account' : `${guestId}`,
    active: true,
    glyph: 'sunrise',
    avatar: profile?.avatar,
  }];

  // Chrome-style: signing out removes Google's session from every tab (and
  // any desktop OAuth grant), then drops the Google identity from the profile.
  const signOutGoogle = async () => {
    try {
      const result = await useSessionStore.getState().signOutOfGoogle();
      if (result?.warning) toast.error(result.warning);
      else toast.success('Signed out of Google in Vastra');
    } catch {
      toast.error('Google could not be signed out.');
    }
  };
  const [signingIn, setSigningIn] = useState(false);
  const signInGoogle = async () => {
    setSigningIn(true);
    try {
      const result = await useSessionStore.getState().signInWithGoogle();
      if (result?.ok) toast.success(`Signed in as ${result.account?.email || 'your Google account'}`);
      else if (!result?.canceled) {
        toast.error(result?.error || 'Google sign-in did not finish.');
        if (/declined/i.test(result?.error || '')) { openPage('google-auth', workspaceId, 'Google account'); close(false); }
      }
    } finally {
      setSigningIn(false);
    }
  };
  const webAccount = google.webAccount;

  const googleStatus = google.checking
    ? 'Checking Google session…'
    : webAccount?.email
      ? `Signed in as ${webAccount.email}`
      : google.oauthConnected
        ? `Connected${google.profile?.email ? ` as ${google.profile.email}` : ' through desktop OAuth'}`
        : google.webSessionConnected
          ? 'Signed in to Google sites'
          : google.status === 'unavailable'
            ? 'Status temporarily unavailable'
            : 'Not signed in';

  return (
    <>
      <AnimatePresence>
        {open ? (
          <>
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="fixed inset-0 z-40"
              onClick={() => close(false)}
            />
            <motion.div
              ref={menuRef}
              {...dialogProps}
              initial={{ y: fromToolbar ? -6 : 8, opacity: 0, scale: 0.97 }}
              animate={{ y: 0, opacity: 1, scale: 1 }}
              exit={{ y: fromToolbar ? -4 : 5, opacity: 0, scale: 0.98 }}
              transition={{ type: 'spring', stiffness: 410, damping: 31, mass: 0.72 }}
              style={fromToolbar
                ? { transformOrigin: 'top right', top: toolbarBottom, maxHeight: `calc(100vh - ${toolbarBottom + 12}px)` }
                : { transformOrigin: 'bottom left' }}
              className={`fixed z-50 w-[340px] overflow-y-auto rounded-2xl border border-border bg-elevated shadow-pop ${fromToolbar ? 'right-3' : 'bottom-14 left-2 max-h-[calc(100vh-72px)]'}`}
            >
              <header className="sticky top-0 z-10 flex items-center justify-between border-b border-border/70 bg-elevated/95 px-3.5 py-3 backdrop-blur-xl">
                <div className="flex min-w-0 items-center gap-2.5">
                  <Avatar name={currentName} src={profile?.avatar} size={34} plan={user?.plan} badge />
                  <div className="min-w-0">
                    <div className="truncate text-[13px] font-semibold">{currentName}</div>
                    {user?.plan?.name && (
                      <div className="truncate text-[10.5px] font-medium text-[#1a73e8] dark:text-[#8ab4f8]">
                        {user.plan.name}{user.plan.storage ? ` · ${user.plan.storage}` : ''}
                      </div>
                    )}
                    <div className="truncate text-[10.5px] text-ink-soft">
                      {profile?.email || (google.oauthConnected ? 'Google account connected' : google.connected ? 'Local profile · Google sites connected' : 'Local Vastra profile')}
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  aria-label="Close profile menu"
                  onClick={() => close(false)}
                  className="grid h-7 w-7 place-items-center rounded-lg text-ink-soft transition-colors hover:bg-muted hover:text-ink"
                >
                  <X size={13} />
                </button>
              </header>

              <section className="border-b border-border/70 p-3">
                <div className="rounded-xl border border-border/80 bg-muted/25 p-3">
                  <div className="flex items-center gap-2.5">
                    <GoogleMark />
                    <div className="min-w-0 flex-1">
                      <div className="text-[12.5px] font-semibold text-ink">Google account</div>
                      <div className="mt-0.5 flex items-center gap-1.5 text-[10.5px] text-ink-soft" role="status">
                        <span className={`h-1.5 w-1.5 rounded-full ${google.checking ? 'animate-pulse bg-amber-400' : google.connected ? 'bg-emerald-500' : 'bg-ink-soft/50'}`} />
                        <span>{googleStatus}</span>
                      </div>
                    </div>
                    <button
                      type="button"
                      aria-label="Refresh Google connection status"
                      onClick={() => checkGoogleConnection({ verify: true, force: true })}
                      disabled={google.checking}
                      className="grid h-7 w-7 place-items-center rounded-lg text-ink-soft transition-colors hover:bg-muted hover:text-ink disabled:opacity-50"
                    >
                      <RefreshCw size={12.5} className={google.checking ? 'animate-spin' : ''} />
                    </button>
                  </div>

                  <p className="mt-2.5 text-[10.5px] leading-[1.5] text-ink-soft">
                    {google.connected
                      ? 'You’re signed in across Vastra: Gmail, YouTube, Docs and “Sign in with Google” on other sites use this account. Incognito stays separate.'
                      : 'Sign in once and Vastra uses your Google account everywhere: Gmail, YouTube, Docs and “Sign in with Google” on any site.'}
                  </p>

                  <button
                    type="button"
                    onClick={() => google.connected ? openGooglePage(GOOGLE_ACCOUNT_URL) : signInGoogle()}
                    disabled={signingIn}
                    className="mt-3 flex h-9 w-full items-center justify-center gap-2 rounded-lg bg-accent px-3 text-[11.5px] font-semibold text-accent-fg shadow-sm transition-[transform,filter] hover:brightness-105 active:scale-[0.985] disabled:opacity-70"
                  >
                    <GoogleMark compact />
                    {google.connected ? 'Manage Google Account' : signingIn ? 'Waiting for Google…' : 'Sign in with Google'}
                    {google.connected && <ExternalLink size={11.5} className="opacity-75" />}
                  </button>

                  {google.connected ? (
                    <div className="mt-1.5 grid grid-cols-2 gap-1.5">
                      <button
                        type="button"
                        onClick={signInGoogle}
                        disabled={signingIn}
                        className="rounded-lg px-2 py-2 text-[10.5px] font-medium text-ink-soft transition-colors hover:bg-muted hover:text-ink"
                      >
                        Switch account
                      </button>
                      <button
                        type="button"
                        onClick={signOutGoogle}
                        className="rounded-lg px-2 py-2 text-[10.5px] font-medium text-rose-500 transition-colors hover:bg-rose-500/10"
                      >
                        Sign out of Google
                      </button>
                    </div>
                  ) : null}
                </div>

                <div className="mt-2.5 flex gap-2 rounded-lg bg-accent/[0.06] px-2.5 py-2 text-[9.75px] leading-[1.45] text-ink-soft">
                  <ShieldCheck size={13} className="mt-0.5 shrink-0 text-accent" />
                  <p>
                    Google signs you in on its own page; Vastra never sees your password. Bookmarks and passwords stay on this computer (this is not Chrome Sync).
                  </p>
                </div>
              </section>

              <div className="px-3.5 pt-2.5 text-[10px] font-semibold uppercase tracking-[0.12em] text-ink-soft">Vastra profile</div>
              <ul className="px-2.5 pb-2">
                {profiles.map((item) => (
                  <li key={item.name}>
                    <button
                      type="button"
                      onClick={() => { setEditorOpen(true); close(false); }}
                      className="flex w-full items-center gap-2.5 rounded-xl p-2 text-left transition-colors hover:bg-muted/60"
                    >
                      {item.avatar ? (
                        <Avatar name={item.name} src={item.avatar} size={32} />
                      ) : (
                        <span className="grid h-8 w-8 place-items-center rounded-full bg-accent/15 text-accent">
                          <Glyph name={item.glyph} size={14} />
                        </span>
                      )}
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-[12.5px] font-medium">{item.name}</div>
                        <div className="truncate text-[10.5px] text-ink-soft">{item.plan}</div>
                      </div>
                      <Check size={14} className="text-accent" />
                    </button>
                  </li>
                ))}
              </ul>

              <div className="border-t border-border/70 p-2.5">
                <Action icon={Pencil} label="Edit local profile" onClick={() => { setEditorOpen(true); close(false); }} />
                <Action icon={User} label="Account & sync settings" onClick={() => goSettings('sync')} />
                <Action icon={Building2} label="Workspace settings" onClick={goWorkspaces} />
                <Action icon={VenetianMask} label="New Incognito window" onClick={openPrivateWindow} />
                {user ? (
                  <Action
                    icon={LogOut}
                    label={isGoogleUser ? 'Sign out of Google' : 'Sign out of Vastra profile'}
                    danger
                    onClick={() => { if (isGoogleUser) signOutGoogle(); else useSessionStore.getState().signOut(); close(false); }}
                  />
                ) : null}
              </div>
            </motion.div>
          </>
        ) : null}
      </AnimatePresence>

      <ProfileEditor open={editorOpen} onClose={() => setEditorOpen(false)} />
    </>
  );
}

function GoogleMark({ compact = false }) {
  return (
    <span className={`${compact ? 'h-5 w-5 bg-white text-[10px]' : 'h-8 w-8 bg-white text-[14px]'} grid shrink-0 place-items-center rounded-full border border-black/10 font-bold text-[#4285f4] shadow-sm`} aria-hidden="true">
      G
    </span>
  );
}

function Action({ icon: Icon, label, danger = false, onClick }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`flex w-full items-center gap-2.5 rounded-xl p-2 text-left text-[12px] transition-colors ${danger ? 'text-rose-500 hover:bg-rose-500/10' : 'text-ink-soft hover:bg-muted/60 hover:text-ink'}`}
    >
      <span className={`grid h-7 w-7 place-items-center rounded-lg ${danger ? 'bg-rose-500/15 text-rose-500' : 'bg-muted text-ink-soft'}`}>
        <Icon size={13} />
      </span>
      <span className="flex-1">{label}</span>
      <ChevronRight size={12} className="text-ink-soft" />
    </button>
  );
}
