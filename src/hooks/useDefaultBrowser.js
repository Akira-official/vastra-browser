import { useEffect, useState, useCallback } from 'react';

// Shared hook for the DefaultBrowserPrompt banner and the Settings → General
// pane. Tracks live status, subscribes to push updates from the main process,
// re-polls on visibility/focus return.

const FALLBACK_STATUS = { isHttp: false, isHttps: false, isMailto: false, platform: 'web' };

export function useDefaultBrowser() {
  const [status, setStatus] = useState(FALLBACK_STATUS);
  const [busy, setBusy] = useState(false);
  const [mode, setMode] = useState(null);          // 'silent' | 'os-settings' | 'web' | null
  const [awaitingReturn, setAwaitingReturn] = useState(false);

  const refresh = useCallback(async () => {
    if (!window.vastra?.defaultBrowser?.status) return;
    try {
      const s = await window.vastra.defaultBrowser.status();
      setStatus(s);
      return s;
    } catch (e) { /* main not ready */ }
  }, []);

  useEffect(() => {
    refresh();
    if (!window.vastra?.defaultBrowser?.onStatus) return;
    const off = window.vastra.defaultBrowser.onStatus((s) => {
      setStatus(s);
      // Once we hear we became default, the awaiting flag clears.
      if (s.isHttp && s.isHttps) setAwaitingReturn(false);
    });
    return () => off?.();
  }, [refresh]);

  // Re-poll on focus / visibility change — the user usually flips the OS
  // setting and comes back to Vastra; we want to celebrate immediately.
  useEffect(() => {
    const onFocus = () => refresh();
    const onVis = () => { if (document.visibilityState === 'visible') refresh(); };
    window.addEventListener('focus', onFocus);
    document.addEventListener('visibilitychange', onVis);
    return () => {
      window.removeEventListener('focus', onFocus);
      document.removeEventListener('visibilitychange', onVis);
    };
  }, [refresh]);

  const isDefault = status.isHttp && status.isHttps;

  const setAsDefault = useCallback(async () => {
    setBusy(true);
    let result = { ok: false, mode: 'web' };
    if (window.vastra?.defaultBrowser?.setAsDefault) {
      try { result = await window.vastra.defaultBrowser.setAsDefault(); }
      catch (e) { result = { ok: false, mode: 'web' }; }
    } else {
      // Web preview — simulate the silent success path.
      await new Promise((r) => setTimeout(r, 400));
      result = { ok: true, mode: 'silent' };
      setStatus({ ...status, isHttp: true, isHttps: true });
    }
    setMode(result.mode);
    setBusy(false);
    if (result.mode === 'os-settings') setAwaitingReturn(true);
    await refresh();
    return result;
  }, [refresh, status]);

  const openSettings = useCallback(() => {
    if (window.vastra?.defaultBrowser?.openSettings) {
      window.vastra.defaultBrowser.openSettings();
      setAwaitingReturn(true);
    }
  }, []);

  return {
    status,
    isDefault,
    busy,
    mode,
    awaitingReturn,
    setAwaitingReturn,
    setAsDefault,
    openSettings,
    refresh,
  };
}
