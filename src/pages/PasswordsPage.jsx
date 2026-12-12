import React, { useCallback, useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  AlertTriangle, CheckCircle2, Copy, CreditCard, Eye, EyeOff, FileDown,
  FileUp, Fingerprint, Globe2, KeyRound, MapPin, Pencil, Plus, RefreshCw,
  ShieldCheck, Sparkles, Trash2, UserRound, X,
} from 'lucide-react';
import { PageHeader, PageShell } from '@/components/ui/PageHeader';
import { Card } from '@/components/ui/Card';
import { toast } from '@/components/overlays/Toast';
import { useTabStore } from '@/store/tabStore';
import { useWorkspaceStore } from '@/store/workspaceStore';
import { cn } from '@/utils/cn';

const SECTIONS = [
  { id: 'passwords', label: 'Passwords', icon: KeyRound },
  { id: 'passkeys', label: 'Passkeys', icon: Fingerprint },
  { id: 'payments', label: 'Payment methods', icon: CreditCard },
  { id: 'addresses', label: 'Addresses', icon: MapPin },
  { id: 'check', label: 'Security check', icon: ShieldCheck },
];

const EMPTY = { passwords: [], payments: [], addresses: [] };

export function PasswordsPage() {
  const [section, setSection] = useState('passwords');
  const [items, setItems] = useState(EMPTY);
  const [loading, setLoading] = useState(true);
  const [editor, setEditor] = useState(null);
  const [revealed, setRevealed] = useState({});
  const [audit, setAudit] = useState(null);
  const openWeb = useTabStore((state) => state.openWeb);
  const workspaceId = useWorkspaceStore((state) => state.activeId);
  const vault = window.vastra?.vault;

  const refresh = useCallback(async () => {
    if (!vault?.list) {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const [passwords, payments, addresses] = await Promise.all([
        vault.list('passwords'),
        vault.list('payments'),
        vault.list('addresses'),
      ]);
      setItems({ passwords: passwords || [], payments: payments || [], addresses: addresses || [] });
    } catch (error) {
      toast.error(error?.message || 'Could not open the secure vault');
    } finally {
      setLoading(false);
    }
  }, [vault]);

  useEffect(() => { refresh(); }, [refresh]);

  const add = (type) => setEditor({ type, value: {} });

  const edit = async (type, record) => {
    try {
      const full = await vault?.reveal?.(type, record.id);
      setEditor({ type, value: full || record });
    } catch {
      toast.error('Could not decrypt this item');
    }
  };

  const remove = async (type, record) => {
    if (!vault?.remove) return;
    try {
      await vault.remove(type, record.id);
      await refresh();
      toast.success('Removed from your secure vault');
    } catch (error) {
      toast.error(error?.message || 'Could not remove this item');
    }
  };

  const save = async (type, value) => {
    if (!vault?.upsert) return;
    try {
      await vault.upsert(type, value);
      setEditor(null);
      await refresh();
      toast.success('Saved with Windows encryption');
    } catch (error) {
      toast.error(error?.message || 'Could not save securely');
    }
  };

  const reveal = async (record) => {
    if (revealed[record.id]) {
      setRevealed((current) => ({ ...current, [record.id]: null }));
      return;
    }
    try {
      const full = await vault?.reveal?.('passwords', record.id);
      if (!full?.password) return;
      setRevealed((current) => ({ ...current, [record.id]: full.password }));
      setTimeout(() => setRevealed((current) => ({ ...current, [record.id]: null })), 15000);
    } catch {
      toast.error('Could not decrypt this password');
    }
  };

  const openAndFill = (record) => {
    if (!record.url) {
      toast.error('Add a website address before using autofill');
      return;
    }
    const tab = openWeb(record.url, workspaceId);
    window.setTimeout(async () => {
      try {
        const result = await vault?.fill?.(tab.id, record.id);
        if (!result?.ok) toast.info(result?.error || 'Open the login form, then try Autofill again');
      } catch {
        toast.info('Open the login form, then try Autofill again');
      }
    }, 700);
  };

  const copyPassword = async (record) => {
    try {
      const full = await vault?.reveal?.('passwords', record.id);
      if (!full?.password) return;
      await window.vastra?.clipboard?.writeText?.(full.password);
      toast.success('Password copied — clipboard will clear in 60 seconds');
      window.setTimeout(() => window.vastra?.clipboard?.clearText?.(full.password), 60000);
    } catch {
      toast.error('Could not copy this password');
    }
  };

  const runAudit = async () => {
    try {
      const result = await vault?.audit?.();
      setAudit(result || { checked: 0, findings: [] });
    } catch {
      toast.error('Security check could not run');
    }
  };

  return (
    <PageShell className="max-w-7xl">
      <PageHeader
        title="Passwords & autofill"
        subtitle="Passwords, cards, and addresses protected by your Windows account."
        right={
          <div className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/25 bg-emerald-500/10 px-3 py-1.5 text-[11px] font-medium text-emerald-600">
            <ShieldCheck size={13} /> OS-encrypted vault
          </div>
        }
      />

      <div className="grid grid-cols-12 gap-6">
        <aside className="col-span-12 lg:col-span-3">
          <Card className="p-2">
            <nav aria-label="Passwords and autofill sections" className="space-y-1">
              {SECTIONS.map(({ id, label, icon: Icon }) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setSection(id)}
                  className={cn(
                    'flex min-h-10 w-full items-center gap-2.5 rounded-xl px-3 text-left text-[12.5px] transition-all duration-200',
                    section === id
                      ? 'bg-accent-soft font-medium text-ink shadow-sm'
                      : 'text-ink-soft hover:bg-muted/70 hover:text-ink',
                  )}
                >
                  <Icon size={15} className={section === id ? 'text-accent' : ''} />
                  <span>{label}</span>
                  {id !== 'passkeys' && id !== 'check' && (
                    <span className="ml-auto rounded-full bg-muted px-1.5 py-0.5 text-[9.5px] tabular-nums">
                      {items[id]?.length || 0}
                    </span>
                  )}
                </button>
              ))}
            </nav>
          </Card>

          <div className="mt-3 rounded-2xl border border-border/70 bg-card/70 p-3 text-[10.5px] leading-relaxed text-ink-soft">
            Vastra never sends vault data to Google or a Vastra server. Google sign-in and this local encrypted vault are separate.
          </div>
        </aside>

        <section className="col-span-12 min-w-0 lg:col-span-9">
          <AnimatePresence mode="wait">
            <motion.div
              key={section}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -5 }}
              transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
            >
              {section === 'passwords' && (
                <PasswordsSection
                  items={items.passwords}
                  loading={loading}
                  revealed={revealed}
                  onAdd={() => add('passwords')}
                  onEdit={(item) => edit('passwords', item)}
                  onRemove={(item) => remove('passwords', item)}
                  onReveal={reveal}
                  onCopy={copyPassword}
                  onFill={openAndFill}
                  onImport={async () => { const result = await vault?.importPasswords?.(); if (result?.ok) { await refresh(); toast.success(`Imported ${result.count} passwords`); } }}
                  onExport={async () => { const result = await vault?.exportPasswords?.(); if (result?.ok) toast.success(`Exported ${result.count} passwords`); }}
                />
              )}
              {section === 'passkeys' && <PasskeysSection />}
              {section === 'payments' && (
                <RecordsSection
                  title="Payment methods"
                  description="Save card details without the security code. Autofill is always a deliberate action."
                  icon={CreditCard}
                  type="payments"
                  items={items.payments}
                  onAdd={() => add('payments')}
                  onEdit={(item) => edit('payments', item)}
                  onRemove={(item) => remove('payments', item)}
                />
              )}
              {section === 'addresses' && (
                <RecordsSection
                  title="Addresses"
                  description="Keep delivery and contact information ready for checkout forms."
                  icon={MapPin}
                  type="addresses"
                  items={items.addresses}
                  onAdd={() => add('addresses')}
                  onEdit={(item) => edit('addresses', item)}
                  onRemove={(item) => remove('addresses', item)}
                />
              )}
              {section === 'check' && <SecurityCheck audit={audit} items={items.passwords} onRun={runAudit} />}
            </motion.div>
          </AnimatePresence>
        </section>
      </div>

      <AnimatePresence>
        {editor && (
          <VaultEditor
            key={`${editor.type}-${editor.value?.id || 'new'}`}
            type={editor.type}
            initial={editor.value}
            onClose={() => setEditor(null)}
            onSave={save}
          />
        )}
      </AnimatePresence>
    </PageShell>
  );
}

function SectionHeading({ icon: Icon, title, description, action }) {
  return (
    <div className="mb-4 flex items-start justify-between gap-4">
      <div className="flex min-w-0 items-start gap-3">
        <div className="grid h-10 w-10 shrink-0 place-items-center rounded-2xl bg-accent-soft text-accent">
          <Icon size={18} />
        </div>
        <div>
          <h2 className="text-[18px] font-semibold tracking-tight">{title}</h2>
          <p className="mt-0.5 max-w-xl text-[11.5px] leading-relaxed text-ink-soft">{description}</p>
        </div>
      </div>
      {action}
    </div>
  );
}

function PasswordsSection({ items, loading, revealed, onAdd, onEdit, onRemove, onReveal, onCopy, onFill, onImport, onExport }) {
  return (
    <div>
      <SectionHeading
        icon={KeyRound}
        title="Saved passwords"
        description="Store logins locally, reveal them briefly, or open the exact saved origin and autofill its login form."
        action={
          <button type="button" onClick={onAdd} className="inline-flex h-9 items-center gap-1.5 rounded-full bg-accent px-3.5 text-[11.5px] font-semibold text-accent-fg shadow-soft transition hover:-translate-y-0.5 hover:brightness-110">
            <Plus size={13} /> Add password
          </button>
        }
      />

      <div className="mb-3 flex items-center gap-2">
        <button type="button" onClick={onImport} className="v-pill py-1.5 text-[11px]"><FileUp size={12} /> Import CSV</button>
        <button type="button" onClick={onExport} className="v-pill py-1.5 text-[11px]"><FileDown size={12} /> Export CSV</button>
        <span className="text-[10px] text-ink-soft">Exports are plaintext — keep the file private.</span>
      </div>

      <Card className="overflow-hidden">
        {loading ? (
          <div className="grid min-h-48 place-items-center text-[11.5px] text-ink-soft"><RefreshCw className="mb-2 animate-spin" size={18} /> Opening secure vault…</div>
        ) : items.length === 0 ? (
          <EmptyState icon={KeyRound} title="No passwords saved yet" detail="Add a login or import a CSV exported by Chrome, Edge, or another password manager." action="Add your first login" onAction={onAdd} />
        ) : (
          <div className="divide-y divide-border/60">
            {items.map((item) => (
              <div key={item.id} className="group flex min-h-[74px] items-center gap-3 px-4 py-3 transition-colors hover:bg-muted/35">
                <div className="grid h-9 w-9 shrink-0 place-items-center rounded-xl border border-border/70 bg-app/70 text-ink-soft">
                  <Globe2 size={15} />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="truncate text-[12.5px] font-semibold">{item.name || host(item.url) || 'Saved login'}</div>
                  <div className="mt-0.5 flex min-w-0 items-center gap-2 text-[10.5px] text-ink-soft">
                    <span className="truncate">{item.username || 'No username'}</span>
                    <span aria-hidden="true">•</span>
                    <span className="max-w-48 truncate">{host(item.url) || 'No website'}</span>
                  </div>
                  <div className="mt-1 flex items-center gap-1.5 font-mono text-[10.5px] text-ink-soft">
                    <span className="max-w-52 truncate">{revealed[item.id] || '••••••••••••'}</span>
                    <button type="button" onClick={() => onReveal(item)} className="rounded-md p-1 hover:bg-muted hover:text-ink" aria-label={revealed[item.id] ? 'Hide password' : 'Reveal password'}>
                      {revealed[item.id] ? <EyeOff size={12} /> : <Eye size={12} />}
                    </button>
                    <button type="button" onClick={() => onCopy(item)} className="rounded-md p-1 hover:bg-muted hover:text-ink" aria-label="Copy password"><Copy size={12} /></button>
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-1.5">
                  <button type="button" onClick={() => onFill(item)} className="rounded-full bg-accent-soft px-3 py-1.5 text-[10.5px] font-semibold text-accent hover:brightness-110">Open & autofill</button>
                  <IconAction label="Edit" icon={Pencil} onClick={() => onEdit(item)} />
                  <IconAction label="Delete" icon={Trash2} danger onClick={() => onRemove(item)} />
                </div>
              </div>
            ))}
          </div>
        )}
      </Card>
    </div>
  );
}

function PasskeysSection() {
  return (
    <div>
      <SectionHeading
        icon={Fingerprint}
        title="Passkeys"
        description="Use fingerprint, face, PIN, or a security key on sites that support passkeys."
      />
      <Card className="relative overflow-hidden p-6">
        <div className="pointer-events-none absolute -right-12 -top-14 h-44 w-44 rounded-full bg-accent/10 blur-3xl" />
        <div className="relative grid grid-cols-12 gap-5">
          <div className="col-span-12 md:col-span-7">
            <div className="mb-3 inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-500/12 text-emerald-600">
              <Fingerprint size={24} />
            </div>
            <h3 className="text-[16px] font-semibold">Passkeys work directly on supported websites</h3>
            <p className="mt-1 max-w-lg text-[11.5px] leading-relaxed text-ink-soft">
              Vastra uses Chromium’s WebAuthn support and your operating system’s protected authenticator. A website creates or uses a passkey only after you approve its native prompt.
            </p>
          </div>
          <div className="col-span-12 space-y-2 md:col-span-5">
            {[
              'Protected by your device unlock',
              'No reusable password sent to the site',
              'Site-by-site control from each account',
            ].map((line) => (
              <div key={line} className="flex items-center gap-2 rounded-xl border border-border/60 bg-app/45 px-3 py-2.5 text-[11px]">
                <CheckCircle2 size={13} className="shrink-0 text-emerald-500" /> {line}
              </div>
            ))}
          </div>
        </div>
      </Card>
      <div className="mt-3 rounded-2xl border border-amber-500/20 bg-amber-500/8 p-3 text-[10.5px] leading-relaxed text-ink-soft">
        Passkey metadata belongs to the operating system or security key. Vastra does not copy it into the local password vault or expose private key material.
      </div>
    </div>
  );
}

function RecordsSection({ title, description, icon, type, items, onAdd, onEdit, onRemove }) {
  const isPayment = type === 'payments';
  return (
    <div>
      <SectionHeading
        icon={icon}
        title={title}
        description={description}
        action={
          <button type="button" onClick={onAdd} className="inline-flex h-9 items-center gap-1.5 rounded-full bg-accent px-3.5 text-[11.5px] font-semibold text-accent-fg shadow-soft transition hover:-translate-y-0.5 hover:brightness-110">
            <Plus size={13} /> Add {isPayment ? 'card' : 'address'}
          </button>
        }
      />
      <Card className="overflow-hidden">
        {items.length === 0 ? (
          <EmptyState icon={icon} title={`No ${title.toLowerCase()} saved`} detail={isPayment ? 'Vastra encrypts the card number and never stores a CVV.' : 'Add a home, work, or delivery address for faster forms.'} action={`Add ${isPayment ? 'a card' : 'an address'}`} onAction={onAdd} />
        ) : (
          <div className="divide-y divide-border/60">
            {items.map((item) => (
              <div key={item.id} className="flex min-h-[70px] items-center gap-3 px-4 py-3 hover:bg-muted/35">
                <div className="grid h-10 w-10 shrink-0 place-items-center rounded-2xl bg-accent-soft text-accent">{isPayment ? <CreditCard size={17} /> : <MapPin size={17} />}</div>
                <div className="min-w-0 flex-1">
                  <div className="truncate text-[12.5px] font-semibold">{isPayment ? (item.nickname || item.network || 'Payment card') : (item.label || item.name || 'Saved address')}</div>
                  <div className="mt-0.5 truncate text-[10.5px] text-ink-soft">
                    {isPayment
                      ? `${item.cardholder || 'No cardholder'} •••• ${item.last4 || '••••'} · ${item.expiry || 'No expiry'}`
                      : [item.line1, item.city, item.region, item.country].filter(Boolean).join(', ') || 'No address details'}
                  </div>
                </div>
                <IconAction label="Edit" icon={Pencil} onClick={() => onEdit(item)} />
                <IconAction label="Delete" icon={Trash2} danger onClick={() => onRemove(item)} />
              </div>
            ))}
          </div>
        )}
      </Card>
    </div>
  );
}

function SecurityCheck({ audit, items, onRun }) {
  const findingMap = new Map((audit?.findings || []).map((finding) => [finding.id, finding]));
  return (
    <div>
      <SectionHeading
        icon={ShieldCheck}
        title="Password security check"
        description="A private local check for short, weak, or reused saved passwords. Passwords never leave this device."
        action={
          <button type="button" onClick={onRun} className="inline-flex h-9 items-center gap-1.5 rounded-full bg-accent px-3.5 text-[11.5px] font-semibold text-accent-fg shadow-soft hover:brightness-110">
            <Sparkles size={13} /> Run check
          </button>
        }
      />
      {!audit ? (
        <Card className="p-6 text-center">
          <div className="mx-auto grid h-14 w-14 place-items-center rounded-2xl bg-emerald-500/12 text-emerald-600"><ShieldCheck size={26} /></div>
          <h3 className="mt-3 text-[15px] font-semibold">Ready to check {items.length} saved {items.length === 1 ? 'password' : 'passwords'}</h3>
          <p className="mx-auto mt-1 max-w-md text-[11px] text-ink-soft">The check compares only local strength and reuse patterns. It does not upload hashes or query a breach service.</p>
        </Card>
      ) : audit.findings?.length === 0 ? (
        <Card className="border-emerald-500/25 p-6 text-center">
          <CheckCircle2 className="mx-auto text-emerald-500" size={30} />
          <h3 className="mt-2 text-[15px] font-semibold">No local password issues found</h3>
          <p className="mt-1 text-[11px] text-ink-soft">Checked {audit.checked} saved passwords.</p>
        </Card>
      ) : (
        <Card className="overflow-hidden">
          <div className="border-b border-border/60 bg-amber-500/8 px-4 py-3 text-[11.5px] font-medium text-amber-700 dark:text-amber-300">
            <AlertTriangle className="mr-1.5 inline" size={13} /> {audit.findings.length} {audit.findings.length === 1 ? 'login needs' : 'logins need'} attention
          </div>
          <div className="divide-y divide-border/60">
            {items.filter((item) => findingMap.has(item.id)).map((item) => (
              <div key={item.id} className="px-4 py-3">
                <div className="text-[12px] font-semibold">{item.name || host(item.url) || item.username || 'Saved login'}</div>
                <ul className="mt-1 space-y-0.5 text-[10.5px] text-ink-soft">
                  {findingMap.get(item.id).reasons.map((reason) => <li key={reason}>• {reason}</li>)}
                </ul>
              </div>
            ))}
          </div>
        </Card>
      )}
    </div>
  );
}

function VaultEditor({ type, initial, onClose, onSave }) {
  const [value, setValue] = useState(initial || {});
  const [showSecret, setShowSecret] = useState(false);
  const isPassword = type === 'passwords';
  const isPayment = type === 'payments';
  const title = `${initial?.id ? 'Edit' : 'Add'} ${isPassword ? 'password' : isPayment ? 'payment method' : 'address'}`;
  const update = (key) => (event) => setValue((current) => ({ ...current, [key]: event.target.value }));
  const generatePassword = () => {
    const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$%^&*()-_=+';
    const random = new Uint32Array(24);
    crypto.getRandomValues(random);
    setValue((current) => ({ ...current, password: Array.from(random, (number) => alphabet[number % alphabet.length]).join('') }));
    setShowSecret(true);
  };
  const passwordScore = (() => {
    const password = String(value.password || '');
    return [password.length >= 12, password.length >= 18, /[a-z]/.test(password) && /[A-Z]/.test(password), /\d/.test(password), /[^A-Za-z0-9]/.test(password)].filter(Boolean).length;
  })();
  const submit = (event) => {
    event.preventDefault();
    onSave(type, value);
  };

  return (
    <motion.div
      className="fixed inset-0 z-[90] grid place-items-center bg-black/45 p-6 backdrop-blur-sm"
      initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
      onMouseDown={(event) => { if (event.currentTarget === event.target) onClose(); }}
    >
      <motion.form
        onSubmit={submit}
        initial={{ opacity: 0, scale: 0.96, y: 12 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.97, y: 8 }}
        transition={{ type: 'spring', stiffness: 360, damping: 30 }}
        className="w-full max-w-lg rounded-3xl border border-border bg-elevated p-5 shadow-pop"
      >
        <div className="mb-4 flex items-center justify-between gap-3">
          <div>
            <h2 className="text-[16px] font-semibold">{title}</h2>
            <p className="mt-0.5 text-[10.5px] text-ink-soft">Saved only after OS encryption succeeds.</p>
          </div>
          <button type="button" onClick={onClose} className="grid h-8 w-8 place-items-center rounded-full text-ink-soft hover:bg-muted hover:text-ink" aria-label="Close"><X size={15} /></button>
        </div>

        <div className="grid grid-cols-2 gap-3">
          {isPassword ? (
            <>
              <Field className="col-span-2" label="Name" value={value.name || ''} onChange={update('name')} placeholder="Work account" />
              <Field className="col-span-2" label="Website" type="url" required value={value.url || ''} onChange={update('url')} placeholder="https://example.com" />
              <Field className="col-span-2" label="Username or email" value={value.username || ''} onChange={update('username')} autoComplete="off" />
              <label className="col-span-2 block">
                <span className="mb-1 block text-[10.5px] font-medium text-ink-soft">Password</span>
                <div className="relative">
                  <input required type={showSecret ? 'text' : 'password'} value={value.password || ''} onChange={update('password')} autoComplete="new-password" className="h-10 w-full rounded-xl border border-border bg-app px-3 pr-10 text-[12px] outline-none focus:border-accent/60" />
                  <button type="button" onClick={() => setShowSecret((visible) => !visible)} className="absolute right-1.5 top-1.5 grid h-7 w-7 place-items-center rounded-lg text-ink-soft hover:bg-muted hover:text-ink" aria-label={showSecret ? 'Hide password' : 'Show password'}>{showSecret ? <EyeOff size={13} /> : <Eye size={13} />}</button>
                </div>
                <div className="mt-1.5 flex items-center justify-between gap-2">
                  <span className={`text-[10px] ${passwordScore >= 4 ? 'text-emerald-500' : passwordScore >= 3 ? 'text-amber-500' : 'text-ink-soft'}`}>{value.password ? (passwordScore >= 4 ? 'Strong password' : passwordScore >= 3 ? 'Good password' : 'Use a longer, unique password') : 'At least 12 characters recommended'}</span>
                  <button type="button" onClick={generatePassword} className="text-[10px] font-semibold text-accent hover:underline">Generate strong password</button>
                </div>
              </label>
            </>
          ) : isPayment ? (
            <>
              <Field className="col-span-2" label="Nickname" value={value.nickname || ''} onChange={update('nickname')} placeholder="Personal Visa" />
              <Field className="col-span-2" label="Name on card" required value={value.cardholder || ''} onChange={update('cardholder')} />
              <Field className="col-span-2" label="Card number" required inputMode="numeric" value={value.number || ''} onChange={update('number')} placeholder="•••• •••• •••• ••••" />
              <Field label="Expiry" required value={value.expiry || ''} onChange={update('expiry')} placeholder="MM/YY" />
              <Field label="Network" value={value.network || ''} onChange={update('network')} placeholder="Visa" />
              <div className="col-span-2 rounded-xl border border-emerald-500/20 bg-emerald-500/8 p-2.5 text-[10px] text-ink-soft">For your safety, Vastra never asks for or stores the CVV security code.</div>
            </>
          ) : (
            <>
              <Field label="Label" value={value.label || ''} onChange={update('label')} placeholder="Home" />
              <Field label="Full name" required value={value.name || ''} onChange={update('name')} />
              <Field className="col-span-2" label="Organization" value={value.organization || ''} onChange={update('organization')} />
              <Field className="col-span-2" label="Address line 1" required value={value.line1 || ''} onChange={update('line1')} />
              <Field className="col-span-2" label="Address line 2" value={value.line2 || ''} onChange={update('line2')} />
              <Field label="City" required value={value.city || ''} onChange={update('city')} />
              <Field label="State / region" value={value.region || ''} onChange={update('region')} />
              <Field label="Postal code" value={value.postalCode || ''} onChange={update('postalCode')} />
              <Field label="Country" required value={value.country || ''} onChange={update('country')} />
              <Field label="Phone" value={value.phone || ''} onChange={update('phone')} />
              <Field label="Email" type="email" value={value.email || ''} onChange={update('email')} />
            </>
          )}
        </div>

        <div className="mt-5 flex justify-end gap-2">
          <button type="button" onClick={onClose} className="rounded-full px-3.5 py-2 text-[11.5px] text-ink-soft hover:bg-muted hover:text-ink">Cancel</button>
          <button type="submit" className="rounded-full bg-accent px-4 py-2 text-[11.5px] font-semibold text-accent-fg shadow-soft hover:brightness-110">Save securely</button>
        </div>
      </motion.form>
    </motion.div>
  );
}

function Field({ className, label, ...props }) {
  return (
    <label className={cn('block', className)}>
      <span className="mb-1 block text-[10.5px] font-medium text-ink-soft">{label}</span>
      <input {...props} className="h-10 w-full rounded-xl border border-border bg-app px-3 text-[12px] outline-none transition focus:border-accent/60 focus:bg-card" />
    </label>
  );
}

function IconAction({ label, icon: Icon, onClick, danger = false }) {
  return (
    <button type="button" onClick={onClick} title={label} aria-label={label} className={cn('grid h-8 w-8 place-items-center rounded-xl text-ink-soft transition hover:bg-muted hover:text-ink', danger && 'hover:bg-rose-500/10 hover:text-rose-500')}>
      <Icon size={13} />
    </button>
  );
}

function EmptyState({ icon: Icon, title, detail, action, onAction }) {
  return (
    <div className="grid min-h-56 place-items-center p-6 text-center">
      <div>
        <div className="mx-auto grid h-12 w-12 place-items-center rounded-2xl bg-muted text-ink-soft"><Icon size={21} /></div>
        <h3 className="mt-3 text-[14px] font-semibold">{title}</h3>
        <p className="mx-auto mt-1 max-w-sm text-[10.5px] leading-relaxed text-ink-soft">{detail}</p>
        <button type="button" onClick={onAction} className="mt-3 rounded-full bg-accent-soft px-3.5 py-1.5 text-[11px] font-semibold text-accent hover:brightness-110">{action}</button>
      </div>
    </div>
  );
}

function host(value) {
  try { return new URL(value).hostname.replace(/^www\./, ''); } catch { return ''; }
}
