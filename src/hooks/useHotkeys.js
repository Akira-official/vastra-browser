import { useEffect } from 'react';

// useHotkeys({ 'mod+k': () => ..., 'esc': () => ... })
export function useHotkeys(map) {
  useEffect(() => {
    const onKey = (e) => {
      const mod = e.metaKey || e.ctrlKey;
      const shift = e.shiftKey;
      const key = e.key.toLowerCase();
      const combos = [];
      if (mod) combos.push('mod');
      if (shift) combos.push('shift');
      combos.push(key);
      const combo = combos.join('+');
      const altCombo = mod ? `mod+${key}` : key;
      const fn = map[combo] || map[altCombo] || map[key];
      if (fn) {
        const tag = (document.activeElement?.tagName || '').toLowerCase();
        const isText = tag === 'input' || tag === 'textarea' || document.activeElement?.isContentEditable;
        if (key === 'escape' || mod || !isText) {
          e.preventDefault();
          fn(e);
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [map]);
}
