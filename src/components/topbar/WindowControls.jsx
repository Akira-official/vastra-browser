import React, { useEffect, useState } from 'react';
import { Minus, Square, X } from 'lucide-react';

export function WindowControls() {
  const [platform, setPlatform] = useState('win32');

  useEffect(() => {
    window.vastra?.app.getPlatform().then(setPlatform).catch(() => {});
  }, []);

  // macOS draws native traffic lights with hiddenInset.
  if (platform === 'darwin') return <div className="h-11 w-20 shrink-0" />;

  const controlClass = 'grid w-11 place-items-center transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent/60';

  return (
    <div className="no-drag flex h-11 shrink-0 items-stretch text-ink-soft">
      <button
        type="button"
        aria-label="Minimize"
        title="Minimize"
        onClick={() => window.vastra?.window.minimize()}
        className={`${controlClass} hover:bg-muted hover:text-ink`}
      >
        <Minus size={14} strokeWidth={1.6} />
      </button>
      <button
        type="button"
        aria-label="Maximize or restore"
        title="Maximize or restore"
        onClick={() => window.vastra?.window.maximize()}
        className={`${controlClass} hover:bg-muted hover:text-ink`}
      >
        <Square size={11} strokeWidth={1.5} />
      </button>
      <button
        type="button"
        aria-label="Close"
        title="Close"
        onClick={() => window.vastra?.window.close()}
        className={`${controlClass} hover:bg-[#c42b1c] hover:text-white focus-visible:ring-white/80`}
      >
        <X size={15} strokeWidth={1.6} />
      </button>
    </div>
  );
}
