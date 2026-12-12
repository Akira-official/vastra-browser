import { useCallback, useEffect, useRef } from 'react';

// Keyboard and screen-reader behaviour that every modal overlay owes the user:
//
//   * Escape closes it, even while focus sits inside a text field.
//   * Tab cycles within the dialog instead of escaping into the page behind it.
//   * Focus moves into the dialog on open and returns to whatever opened it
//     on close, so keyboard-only users are never dropped at the top of the DOM.
//
// Spread `dialogProps` onto the dialog element and give it `ref`. Pass
// `labelledBy` when a visible heading names the dialog, or `label` for a plain
// string.

const FOCUSABLE = [
  'a[href]',
  'button:not([disabled])',
  'input:not([disabled]):not([type="hidden"])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  '[tabindex]:not([tabindex="-1"])',
].join(',');

function focusableWithin(node) {
  if (!node) return [];
  return Array.from(node.querySelectorAll(FOCUSABLE)).filter((el) => (
    // offsetParent is null for display:none; also skip anything visually hidden
    // or inert so Tab does not land on something the user cannot see.
    el.offsetParent !== null && !el.hasAttribute('inert') && el.getAttribute('aria-hidden') !== 'true'
  ));
}

export function useDialog(open, onClose, { label, labelledBy, autoFocus = true, closeOnEscape = true } = {}) {
  const ref = useRef(null);
  const restoreTo = useRef(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  // Remember the trigger before focus moves, and hand it back on close.
  useEffect(() => {
    if (!open) return undefined;
    restoreTo.current = document.activeElement;
    return () => {
      const target = restoreTo.current;
      restoreTo.current = null;
      // The trigger can disappear while the dialog is open (e.g. the row that
      // opened it was deleted); only restore when it is still focusable.
      if (target && document.contains(target) && typeof target.focus === 'function') {
        target.focus({ preventScroll: true });
      }
    };
  }, [open]);

  // Move focus into the dialog once it has rendered. Overlays mount through
  // AnimatePresence, so the node is not in the DOM on the first tick after
  // `open` flips — retry briefly rather than giving up immediately.
  //
  // This deliberately uses timers, not requestAnimationFrame: rAF does not run
  // while the window is hidden or minimised, so a dialog opened in a background
  // window would never take focus and the user would come back to a dialog
  // their keyboard cannot reach.
  useEffect(() => {
    if (!open || !autoFocus) return undefined;
    let attempts = 0;
    let timer = 0;
    const attempt = () => {
      const node = ref.current;
      if (!node) {
        // Give the mount animation a few ticks to produce the node.
        if (attempts < 20) { attempts += 1; timer = setTimeout(attempt, 16); }
        return;
      }
      if (node.contains(document.activeElement)) return;
      const first = focusableWithin(node)[0];
      if (first) first.focus({ preventScroll: true });
      else {
        // Nothing focusable inside: focus the container so Escape still works
        // and screen readers announce the dialog.
        node.setAttribute('tabindex', '-1');
        node.focus({ preventScroll: true });
      }
    };
    timer = setTimeout(attempt, 0);
    return () => clearTimeout(timer);
  }, [open, autoFocus]);

  // Escape to close, Tab to cycle. Captured on the document so it works even
  // when focus is inside an input that stops propagation.
  useEffect(() => {
    if (!open) return undefined;
    const onKeyDown = (event) => {
      const node = ref.current;
      if (!node) return;
      if (closeOnEscape && event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        onCloseRef.current?.();
        return;
      }
      if (event.key !== 'Tab') return;
      const items = focusableWithin(node);
      if (!items.length) {
        event.preventDefault();
        return;
      }
      const first = items[0];
      const last = items[items.length - 1];
      const active = document.activeElement;
      // Wrap at both ends, and pull focus back in if it escaped the dialog.
      if (event.shiftKey && (active === first || !node.contains(active))) {
        event.preventDefault();
        last.focus({ preventScroll: true });
      } else if (!event.shiftKey && (active === last || !node.contains(active))) {
        event.preventDefault();
        first.focus({ preventScroll: true });
      }
    };
    document.addEventListener('keydown', onKeyDown, true);
    return () => document.removeEventListener('keydown', onKeyDown, true);
  }, [open, closeOnEscape]);

  const close = useCallback(() => onCloseRef.current?.(), []);

  return {
    ref,
    close,
    dialogProps: {
      role: 'dialog',
      'aria-modal': 'true',
      ...(labelledBy ? { 'aria-labelledby': labelledBy } : {}),
      ...(label && !labelledBy ? { 'aria-label': label } : {}),
    },
  };
}
