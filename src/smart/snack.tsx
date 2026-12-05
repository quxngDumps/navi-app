// MD3 snackbar for NaviCare Smart: `notify(text)` from anywhere (hooks, handlers), shown by <SnackHost/> in the layout.
import { useEffect, useState } from 'react';
import { Snackbar } from 'react-native-paper';

type Listener = (text: string, id: number) => void;
let listener: Listener | null = null;
let counter = 0;

export function notify(text: string) {
  counter += 1;
  listener?.(text, counter);
}

export function SnackHost() {
  const [msg, setMsg] = useState<{ text: string; id: number } | null>(null);
  useEffect(() => {
    listener = (text, id) => setMsg({ text, id });
    return () => { listener = null; };
  }, []);
  return (
    <Snackbar key={msg?.id} visible={!!msg} onDismiss={() => setMsg(null)} duration={3500} wrapperStyle={{ bottom: 8 }} accessibilityLiveRegion="polite">
      {msg?.text ?? ''}
    </Snackbar>
  );
}
