import type { ReactNode } from 'react';
import { SafeAreaView, type Edge } from 'react-native-safe-area-context';

export type ScreenViewportProps = {
  children: ReactNode;
  backgroundColor: string;
  noTopInset?: boolean;
  /** Tab screens on Android sit above AppTabs, which already consumes the bottom system inset. */
  noBottomInset?: boolean;
  /** Stack screens that manage their own bottom safe-area inset on iOS (e.g. SafetyScreen). */
  noBottomInsetIOS?: boolean;
};

/** Keep the whole screen, including its fixed header, inside the usable window. */
export function ScreenViewport({ children, backgroundColor, noTopInset, noBottomInset }: ScreenViewportProps) {
  const edges: Edge[] = ['left', 'right'];
  if (!noTopInset) edges.push('top');
  if (!noBottomInset) edges.push('bottom');
  return (
    <SafeAreaView edges={edges} style={{ flex: 1, backgroundColor }}>
      {children}
    </SafeAreaView>
  );
}
