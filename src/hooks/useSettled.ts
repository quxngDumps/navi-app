import { useEffect, useRef, useState } from 'react';

/**
 * `value`, but only after it has stopped changing for `delay` ms. Used to keep expensive work (re-padding the map,
 * mounting a long list) out of a bottom-sheet animation. The first value, and any value while `ready` is false, pass
 * straight through. With `growNow` an increase is returned at once and only a decrease waits (the sheet's body must be
 * tall enough while it is still growing, and may shrink after it has closed).
 */
export function useSettled(value: number, delay: number, { ready = true, growNow = false }: { ready?: boolean; growNow?: boolean } = {}): number {
  const [settled, setSettled] = useState(value);
  const armed = useRef(false);
  useEffect(() => {
    if (!ready || !armed.current || (growNow && value > settled)) {
      armed.current = ready;
      setSettled(value);
      return;
    }
    const id = setTimeout(() => setSettled(value), delay);
    return () => clearTimeout(id);
  }, [value, delay, ready, growNow, settled]);
  return growNow && value > settled ? value : settled;
}
