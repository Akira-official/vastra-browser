// Voice typing for search boxes and Helix.
//
// In the desktop app this uses the speech recognizer built into Windows
// (through the main process): Chromium's own Web Speech API needs Google keys
// that Electron doesn't have, so it always fails there. Outside the app (or on
// systems without it) we fall back to the Web Speech API.
//
// startVoice({ onListening, onText(text, final), onDone, onError(kind) })
// returns stop(). Error kinds: 'no-speech' | 'denied' | 'no-mic' | 'unavailable'.

export function startVoice({ onListening, onText, onDone, onError, lang } = {}) {
  const language = lang || (typeof navigator !== 'undefined' && navigator.language) || 'en-US';
  let rec = null;
  const native = typeof window !== 'undefined' ? window.vastra?.speech : null;

  if (native?.dictate) {
    let stopped = false;
    const off = native.onReady?.(() => { if (!stopped) onListening?.(); });
    native.dictate(language).then((res) => {
      off?.();
      if (stopped && !res?.ok) { onDone?.(); return; }
      if (res?.ok && res.text) { onText?.(res.text, true); onDone?.(); return; }
      const err = String(res?.error || '');
      if (err === 'canceled') { onDone?.(); return; }
      if (err === 'no-speech') onError?.('no-speech');
      else if (err === 'no-mic') onError?.('no-mic');
      else if (err === 'unsupported') { webSpeech(); return; }
      else onError?.('unavailable');
      onDone?.();
    }).catch(() => { off?.(); onError?.('unavailable'); onDone?.(); });
    return () => { stopped = true; native.stop?.(); };
  }

  function webSpeech() {
    const SR = typeof window !== 'undefined' && (window.SpeechRecognition || window.webkitSpeechRecognition);
    if (!SR) { onError?.('unavailable'); onDone?.(); return; }
    rec = new SR();
    rec.lang = language;
    rec.interimResults = true;
    rec.continuous = false;
    rec.onstart = () => onListening?.();
    rec.onend = () => onDone?.();
    rec.onerror = (ev) => {
      if (ev.error === 'not-allowed' || ev.error === 'service-not-allowed') onError?.('denied');
      else if (ev.error === 'no-speech') onError?.('no-speech');
      else if (ev.error === 'audio-capture') onError?.('no-mic');
      else if (ev.error !== 'aborted') onError?.('unavailable');
    };
    rec.onresult = (ev) => {
      let txt = '';
      let final = false;
      for (let i = 0; i < ev.results.length; i += 1) { txt += ev.results[i][0].transcript; final = ev.results[i].isFinal; }
      onText?.(txt, final);
    };
    try { rec.start(); } catch { onError?.('unavailable'); onDone?.(); }
  }
  webSpeech();
  return () => { try { rec?.stop(); } catch { /* ignore */ } };
}

export const VOICE_MESSAGES = {
  'no-speech': "Didn't catch that. Tap the mic and speak again.",
  denied: 'Microphone access is off. Allow it in Windows Settings → Privacy → Microphone.',
  'no-mic': 'No microphone found. Plug one in and try again.',
  unavailable: "Voice typing isn't available on this computer.",
};
