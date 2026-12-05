import { useEffect, useRef } from 'react';

/**
 * Leaving a page that has something unsaved. The page says what to ask (useLeaveGuard); every way out through the
 * app's own router asks it first (the menu, the bar at the bottom, a button that opens another page, the browser's
 * back button), and a refresh or closing the tab gets the browser's own question, whose words the browser sets.
 */
let question: (() => string) | null = null;

/** asks the open page's question, when it has one: true when the shop may go (nothing to lose, or they said so) */
export function confirmLeave(): boolean {
  const q = question?.() ?? '';
  if (!q) return true;
  if (!window.confirm(q)) return false;
  // they said yes: the way out does not ask again (signing out asks first, then changes the page)
  question = null;
  return true;
}

/**
 * While the page is open: `ask` returns the question to ask before leaving it, or '' when nothing would be lost.
 * What it gives back is for the page's own buttons that open another page.
 */
export function useLeaveGuard(ask: () => string) {
  const latest = useRef(ask);
  latest.current = ask;
  /** the page is taking the shop elsewhere itself (it saved first, or already asked): nothing to ask on the way */
  const leaving = useRef(false);
  const current = () => (leaving.current ? '' : latest.current());
  useEffect(() => {
    // again after every render: a "yes" that did not end up leaving (the next page could not open) asks next time
    question = current;
  });
  useEffect(() => {
    const onUnload = (e: BeforeUnloadEvent) => {
      if (!current()) return;
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', onUnload);
    return () => {
      window.removeEventListener('beforeunload', onUnload);
      question = null;
    };
  }, []);
  return {
    /** a button here opens another page: asks first when something would be lost; true = go */
    letGo: () => {
      const q = current();
      if (q && !window.confirm(q)) return false;
      leaving.current = true;
      return true;
    },
    /** the page goes on by itself, everything saved (or deleted): nothing to ask */
    pass: () => {
      leaving.current = true;
    },
    /** the other page did not open after all: ask again next time */
    stay: () => {
      leaving.current = false;
    },
  };
}
