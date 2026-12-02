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

/** while the page is open: `ask` returns the question to ask before leaving it, or '' when nothing would be lost */
export function useLeaveGuard(ask: () => string) {
  const latest = useRef(ask);
  latest.current = ask;
  useEffect(() => {
    // again after every render: a "yes" that did not end up leaving (the next page could not open) asks next time
    question = () => latest.current();
  });
  useEffect(() => {
    const onUnload = (e: BeforeUnloadEvent) => {
      if (!latest.current()) return;
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', onUnload);
    return () => {
      window.removeEventListener('beforeunload', onUnload);
      question = null;
    };
  }, []);
}
