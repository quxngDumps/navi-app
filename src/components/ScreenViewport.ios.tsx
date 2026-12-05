import { SafeAreaView } from 'react-native-screens/experimental';

import type { ScreenViewportProps } from './ScreenViewport';

/** Read the native screen's insets, including a tab bar placed along either side. */
export function ScreenViewport({ children, backgroundColor, noTopInset, noBottomInsetIOS }: ScreenViewportProps) {
  return (
    <SafeAreaView edges={{ top: !noTopInset, left: true, right: true, bottom: !noBottomInsetIOS }} style={{ flex: 1, backgroundColor }}>
      {children}
    </SafeAreaView>
  );
}
