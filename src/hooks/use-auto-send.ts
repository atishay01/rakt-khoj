import { useCallback, useEffect, useRef, useState, type RefObject } from 'react';

export type AutoSend = ReturnType<typeof useAutoSend>;

// Pasted or dictated text is sent by itself after a short pause, unless the visitor turns this off,
// keeps typing, is composing with an input method, or a request is already running (`busy`).
export function useAutoSend(busy: RefObject<boolean>) {
  const [enabled, setEnabled] = useState(true);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const composing = useRef(false);

  const cancel = useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
  }, []);

  function schedule(field: HTMLTextAreaElement) {
    cancel();
    if (!enabled || composing.current || busy.current || !field.value.trim()) return;
    const value = field.value;
    timer.current = setTimeout(() => {
      timer.current = null;
      if (field.isConnected && field.value === value && !composing.current && !busy.current) {
        field.form?.requestSubmit();
      }
    }, 700);
  }

  useEffect(() => cancel, [cancel]);

  return {
    enabled,
    setEnabled,
    cancel,
    schedule,
    // While an input method is composing, Enter and pauses belong to it, not to sending.
    isComposing: () => composing.current,
    startComposing: () => {
      composing.current = true;
      cancel();
    },
    endComposing: () => {
      composing.current = false;
    },
  };
}
