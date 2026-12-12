'use strict';
// Voice typing for the search boxes.
//
// Chromium's Web Speech API needs Google's private speech keys, which Electron
// builds don't have, so `webkitSpeechRecognition` always fails with "network".
// On Windows we use the speech recognizer that ships with the OS
// (System.Speech, offline, no account) through a short-lived PowerShell
// process: listen once, return the words. One dictation at a time.

const { spawn } = require('node:child_process');

let current = null; // { child, resolve }

const SCRIPT = String.raw`
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
try {
  Add-Type -AssemblyName System.Speech
  $want = $env:VASTRA_SPEECH_LANG
  $all = [System.Speech.Recognition.SpeechRecognitionEngine]::InstalledRecognizers()
  if (-not $all -or $all.Count -eq 0) { Write-Output 'ERR:no-recognizer'; exit 0 }
  $info = $all | Where-Object { $_.Culture.Name -eq $want } | Select-Object -First 1
  if (-not $info) { $info = $all | Where-Object { $_.Culture.Name -like ($want.Split('-')[0] + '*') } | Select-Object -First 1 }
  if (-not $info) { $info = $all | Where-Object { $_.Culture.Name -like 'en*' } | Select-Object -First 1 }
  if (-not $info) { $info = $all[0] }
  $rec = New-Object System.Speech.Recognition.SpeechRecognitionEngine($info)
  $rec.LoadGrammar((New-Object System.Speech.Recognition.DictationGrammar))
  try { $rec.SetInputToDefaultAudioDevice() } catch { Write-Output 'ERR:no-mic'; exit 0 }
  $rec.InitialSilenceTimeout = [TimeSpan]::FromSeconds(7)
  $rec.EndSilenceTimeout = [TimeSpan]::FromMilliseconds(900)
  $rec.BabbleTimeout = [TimeSpan]::FromSeconds(5)
  Write-Output 'READY'
  $r = $rec.Recognize([TimeSpan]::FromSeconds(15))
  if ($r -and $r.Text) { Write-Output ('TEXT:' + $r.Text) } else { Write-Output 'NONE' }
  $rec.Dispose()
} catch {
  Write-Output ('ERR:' + $_.Exception.Message)
}
`;

const ENCODED = Buffer.from(SCRIPT, 'utf16le').toString('base64');

function stop() {
  if (!current) return false;
  try { current.child.kill(); } catch { /* already gone */ }
  return true;
}

// Resolves { ok: true, text } | { ok: false, error: 'no-speech'|'no-mic'|
// 'no-recognizer'|'unsupported'|'canceled'|message }.
function dictate({ lang = 'en-US', onReady } = {}) {
  if (process.platform !== 'win32') return Promise.resolve({ ok: false, error: 'unsupported' });
  stop();
  return new Promise((resolve) => {
    let out = '';
    let settled = false;
    const finish = (res) => { if (settled) return; settled = true; current = null; clearTimeout(timer); resolve(res); };
    const child = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', ENCODED], {
      windowsHide: true,
      env: { ...process.env, VASTRA_SPEECH_LANG: String(lang || 'en-US').slice(0, 12) },
    });
    current = { child };
    const timer = setTimeout(() => { try { child.kill(); } catch { /* ignore */ } finish({ ok: false, error: 'no-speech' }); }, 25000);
    child.stdout.setEncoding('utf8');
    child.stdout.on('data', (chunk) => {
      out += chunk;
      if (/READY/.test(chunk) && onReady) { try { onReady(); } catch { /* ignore */ } }
    });
    child.on('error', (err) => finish({ ok: false, error: err.message || 'unsupported' }));
    child.on('close', () => {
      const lines = out.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
      const text = lines.find((l) => l.startsWith('TEXT:'));
      const err = lines.find((l) => l.startsWith('ERR:'));
      if (text) finish({ ok: true, text: text.slice(5).trim() });
      else if (err) finish({ ok: false, error: err.slice(4).trim() });
      else if (lines.includes('NONE')) finish({ ok: false, error: 'no-speech' });
      else finish({ ok: false, error: 'canceled' });
    });
  });
}

module.exports = { dictate, stop };
