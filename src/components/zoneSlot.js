// B463 (NEXT.md 10 Dec 12:22, k): the client's zone question is one calm line at the top of the page, under the phone
// header and above the page's opening, as the coach's is (ZoneLine). ClientFrame holds the question once (ClientZoneAsk)
// and draws it into the place each page's DesignHeader keeps for it, so it sits in the same spot on every page.
import { createContext, useCallback, useContext, useRef } from 'react';

export const ZoneSlotContext = createContext(null);

/** DesignHeader's ref for the place: the newest header drawn wins, and only its own going clears it. */
export function useZoneSlotRef() {
  const ctx = useContext(ZoneSlotContext);
  const own = useRef(null);
  const setSlot = ctx?.setSlot;
  return useCallback((el) => {
    if (!setSlot) return;
    if (el) { own.current = el; setSlot(el); return; }
    const was = own.current;
    own.current = null;
    setSlot((cur) => (cur === was ? null : cur));
  }, [setSlot]);
}
