import React, { useEffect, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { X, Camera, Trash2, Check, ExternalLink, ShieldCheck } from 'lucide-react';
import { useSessionStore } from '@/store/sessionStore';
import { useTabStore } from '@/store/tabStore';
import { useWorkspaceStore } from '@/store/workspaceStore';
import { useDialog } from '@/hooks/useDialog';
import { Avatar } from '@/components/ui/Avatar';
import { toast } from './Toast';
import { cn } from '@/utils/cn';

// Editor for the local Vastra profile. Google account authentication is
// intentionally handed to the system browser when no existing Vastra website
// session is present; no OAuth secret or cookie value enters this profile.

export function ProfileEditor({ open, onClose }) {
  const profile  = useSessionStore((s) => s.profile);
  const guestId  = useSessionStore((s) => s.guestId);
  const setProfile = useSessionStore((s) => s.setProfile);
  const clearAvatar = useSessionStore((s) => s.clearAvatar);
  const google = useSessionStore((s) => s.googleConnection);
  const checkGoogle = useSessionStore((s) => s.checkGoogleConnection);
  const openWeb = useTabStore((s) => s.openWeb);
  const workspaceId = useWorkspaceStore((s) => s.activeId);

  // Escape to close, Tab trapped inside, focus returned to whatever opened it.
  const { ref: dialogRef, dialogProps } = useDialog(open, onClose, { labelledBy: 'profile-editor-title' });

  const [name, setName]     = useState('');
  const [email, setEmail]   = useState('');
  const [avatar, setAvatar] = useState(null);
  const fileRef = useRef(null);

  // Seed the fields only when the dialog opens. Depending on `profile` here
  // would reset whatever the user is typing every time the store updates —
  // including the background Google status check.
  const seeded = useRef(false);
  useEffect(() => {
    if (!open) { seeded.current = false; return; }
    if (seeded.current) return;
    seeded.current = true;
    setName(profile?.name || '');
    setEmail(profile?.email || '');
    setAvatar(profile?.avatar || null);
    checkGoogle();
  }, [open, profile, checkGoogle]);

  if (!open) return null;

  const pickImage = () => fileRef.current?.click();
  const onFile = (e) => {
    const f = e.target.files?.[0];
    if (!f) return;
    if (!/^image\//.test(f.type)) { toast.error('Pick an image file (PNG, JPG, WebP)'); return; }
    if (f.size > 2_500_000) { toast.error('Image is too large (max 2.5 MB)'); return; }
    const fr = new FileReader();
    fr.onload = () => setAvatar(fr.result);
    fr.readAsDataURL(f);
  };

  const save = () => {
    const candidate = {
      name:   (name || '').trim() || 'Guest',
      email:  (email || '').trim(),
      avatar: avatar || null,
    };
    // Only write the fields the user actually changed. Writing a field marks
    // it as a manual override, which stops the connected Google account from
    // refreshing it — so an untouched field must not be written back.
    const next = Object.fromEntries(
      Object.entries(candidate).filter(([key, value]) => value !== (profile?.[key] ?? (key === 'avatar' ? null : '')))
    );
    if (Object.keys(next).length) setProfile(next);
    toast.success('Profile saved');
    onClose();
  };

  const openGoogle = async () => {
    if (google.connected) openWeb('https://myaccount.google.com/', workspaceId, { incognito: false });
    else openWeb('https://accounts.google.com/AccountChooser?continue=https%3A%2F%2Fmyaccount.google.com%2F', workspaceId, { incognito: false });
    onClose();
  };

  return (
    <AnimatePresence>
      <motion.div
        initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
        onClick={onClose}
        className="fixed inset-0 z-[60] grid place-items-center bg-black/35 backdrop-blur-sm"
      >
        <motion.div
          ref={dialogRef}
          {...dialogProps}
          initial={{ y: 16, opacity: 0, scale: 0.97 }}
          animate={{ y: 0, opacity: 1, scale: 1 }}
          exit={{ opacity: 0, scale: 0.97 }}
          onClick={(e) => e.stopPropagation()}
          className="w-[460px] max-w-[94vw] overflow-hidden rounded-2xl border border-border bg-elevated shadow-pop"
        >
          <header className="flex items-center justify-between border-b border-border/70 px-4 py-3">
            <div>
              <div id="profile-editor-title" className="text-[14px] font-semibold">Your profile</div>
              <div className="text-[11px] text-ink-soft">Stored locally on this device · {guestId}</div>
            </div>
            <button type="button" aria-label="Close profile editor" onClick={onClose} className="grid h-7 w-7 place-items-center rounded-md text-ink-soft hover:bg-muted hover:text-ink">
              <X size={13} />
            </button>
          </header>

          <div className="p-5">
            {/* Avatar block */}
            <div className="flex items-center gap-4">
              <div className="relative">
                {avatar
                  ? <img src={avatar} alt="" className="h-20 w-20 rounded-2xl object-cover shadow-soft" />
                  : <Avatar name={name || 'Guest'} size={80} className="rounded-2xl !text-2xl" />}
                <button
                  onClick={pickImage}
                  className="absolute -bottom-1 -right-1 grid h-7 w-7 place-items-center rounded-full bg-accent text-accent-fg shadow-pop hover:brightness-110"
                  aria-label="Change avatar"
                >
                  <Camera size={12} />
                </button>
                <input ref={fileRef} onChange={onFile} type="file" accept="image/*" className="hidden" />
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <button onClick={pickImage} className="inline-flex items-center gap-1.5 rounded-full border border-border bg-card px-3 py-1.5 text-[11.5px] text-ink-soft hover:bg-muted hover:text-ink">
                    <Camera size={11} /> Upload photo
                  </button>
                  {avatar && (
                    <button onClick={() => { setAvatar(null); clearAvatar(); }} className="inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[11.5px] text-rose-500 hover:bg-rose-500/10">
                      <Trash2 size={11} /> Remove
                    </button>
                  )}
                </div>
                <p className="mt-1.5 text-[10.5px] text-ink-soft">PNG, JPG or WebP. Up to 2.5 MB. Used everywhere in Vastra.</p>
              </div>
            </div>

            {/* Name + email */}
            <div className="mt-5 space-y-3">
              <Field
                label="Display name"
                value={name} onChange={setName}
                placeholder="What should we call you?"
                autoFocus
              />
              <Field
                label="Email (optional)"
                value={email} onChange={setEmail}
                type="email" placeholder="kept in this local profile"
              />
            </div>

            {/* Google website session — separate from the local profile. */}
            <div className="mt-5 rounded-2xl border border-border/70 bg-card p-3">
              <div className="flex items-center gap-2">
                <span className="grid h-8 w-8 place-items-center rounded-xl bg-white text-[13px] font-bold text-[#4285f4] shadow-sm ring-1 ring-black/10">
                  G
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5 text-[12.5px] font-semibold">
                    Google websites
                    {google.connected && <ShieldCheck size={12} className="text-emerald-500" />}
                  </div>
                  <div className="text-[10.5px] text-ink-soft">{google.connected ? 'Existing session detected in regular Vastra tabs.' : 'Secure sign-in opens in your default browser.'}</div>
                </div>
                <button
                  type="button"
                  onClick={openGoogle}
                  className="inline-flex items-center gap-1 rounded-full border border-border bg-app/60 px-3 py-1.5 text-[11.5px] font-medium text-ink-soft hover:bg-muted hover:text-ink"
                >
                  {google.connected ? 'Manage' : 'Open sign-in'} <ExternalLink size={11} />
                </button>
              </div>
            </div>
          </div>

          <footer className="flex items-center justify-between border-t border-border/70 px-4 py-3">
            <span className="text-[10.5px] text-ink-soft">All changes stay on this device.</span>
            <div className="flex items-center gap-2">
              <button onClick={onClose} className="rounded-full px-3 py-1.5 text-[12px] font-medium text-ink-soft hover:bg-muted hover:text-ink">Cancel</button>
              <motion.button
                whileHover={{ y: -1 }} whileTap={{ scale: 0.97 }}
                onClick={save}
                className="inline-flex items-center gap-1 rounded-full bg-gradient-to-br from-accent to-[rgb(var(--accent))]/85 px-3.5 py-1.5 text-[12px] font-medium text-accent-fg shadow-soft"
              >
                <Check size={12} /> Save
              </motion.button>
            </div>
          </footer>
        </motion.div>
      </motion.div>
    </AnimatePresence>
  );
}

function Field({ label, value, onChange, type = 'text', placeholder, autoFocus }) {
  return (
    <label className="block">
      <span className="mb-1 block text-[10px] font-semibold uppercase tracking-wider text-ink-soft">{label}</span>
      <input
        value={value} onChange={(e) => onChange(e.target.value)}
        type={type} placeholder={placeholder} autoFocus={autoFocus}
        className="h-9 w-full rounded-lg border border-border bg-card px-3 text-[12.5px] outline-none focus:border-accent/60"
      />
    </label>
  );
}
