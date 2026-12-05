import { BottomSheetBackdrop, BottomSheetModal, BottomSheetView, useBottomSheetSpringConfigs, type BottomSheetBackdropProps, type BottomSheetFooterProps } from '@gorhom/bottom-sheet';
import { useCallback, useEffect, useMemo, useRef, type ReactNode } from 'react';
import { BackHandler, View, useWindowDimensions, type StyleProp, type ViewStyle } from 'react-native';
import { ReduceMotion } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { radius, useTheme } from '@/theme';
import { SHEET_SPRING, useReducedMotion } from '@/theme/motion';
import { paletteVars } from '@/theme/nativeVars';

/** Draggable bottom sheet backed by @gorhom/bottom-sheet (spring physics, velocity dismiss, backdrop tap). */
export function AnimatedSheetModal({
  visible,
  onClose,
  dismissLabel,
  children,
  sheetStyle,
  snapPoints,
  scrollable = false,
  dismissible = true,
  footerComponent,
}: {
  visible: boolean;
  onClose: () => void;
  dismissLabel: string;
  children: ReactNode;
  sheetStyle?: StyleProp<ViewStyle>;
  snapPoints?: (string | number)[];
  /** Set true when children manage their own BottomSheetScrollView / BottomSheetFlashList. */
  scrollable?: boolean;
  /** Set false while a destructive/saving mutation is in flight. */
  dismissible?: boolean;
  /** Optional sticky footer pinned to the bottom of the screen via BottomSheetFooter. */
  footerComponent?: React.FC<BottomSheetFooterProps>;
}) {
  const { c } = useTheme();
  const themeVars = useMemo(() => paletteVars(c), [c]);
  const reduced = useReducedMotion();
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const ref = useRef<BottomSheetModal>(null);
  const wasVisible = useRef(false);

  useEffect(() => {
    if (visible && !wasVisible.current) {
      wasVisible.current = true;
      ref.current?.present();
    } else if (!visible && wasVisible.current) {
      wasVisible.current = false;
      ref.current?.dismiss();
    }
  }, [visible]);

  // Android Back closes the sheet (when it may be closed) instead of leaving the screen underneath it.
  useEffect(() => {
    if (!visible) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (dismissible) ref.current?.dismiss();
      return true;
    });
    return () => sub.remove();
  }, [visible, dismissible]);

  const handleDismiss = useCallback(() => {
    if (!wasVisible.current) return;
    wasVisible.current = false;
    onClose();
  }, [onClose]);

  const renderBackdrop = useCallback(
    (props: BottomSheetBackdropProps) => (
      <BottomSheetBackdrop
        {...props}
        appearsOnIndex={0}
        disappearsOnIndex={-1}
        pressBehavior={dismissible ? 'close' : 'none'}
        opacity={0.4}
        accessibilityLabel={dismissLabel}
      />
    ),
    [dismissLabel, dismissible],
  );

  const backgroundStyle = useMemo(
    () => ({ backgroundColor: c.surface, borderTopLeftRadius: radius.card, borderTopRightRadius: radius.card }),
    [c.surface],
  );
  const handleIndicatorStyle = useMemo(
    () => ({ backgroundColor: c.borderStrong, width: 36, height: 4 }),
    [c.borderStrong],
  );

  const animationConfigs = useBottomSheetSpringConfigs(SHEET_SPRING);

  return (
    <BottomSheetModal
      ref={ref}
      snapPoints={snapPoints}
      animationConfigs={animationConfigs}
      enableDynamicSizing={!snapPoints}
      maxDynamicContentSize={height - insets.top - 24}
      enablePanDownToClose={dismissible}
      overrideReduceMotion={reduced ? ReduceMotion.Always : ReduceMotion.System}
      keyboardBehavior="interactive"
      keyboardBlurBehavior="restore"
      android_keyboardInputMode="adjustResize"
      backdropComponent={renderBackdrop}
      footerComponent={footerComponent}
      backgroundStyle={backgroundStyle}
      handleIndicatorStyle={handleIndicatorStyle}
      onDismiss={handleDismiss}
    >
      {scrollable ? <View accessibilityViewIsModal style={[{ flex: 1 }, themeVars]}>{children}</View> : <BottomSheetView accessibilityViewIsModal style={[themeVars, sheetStyle]}>{children}</BottomSheetView>}
    </BottomSheetModal>
  );
}
