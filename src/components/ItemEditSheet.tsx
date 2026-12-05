import { BottomSheetScrollView } from '@gorhom/bottom-sheet';
import type { ReactNode } from 'react';
import { View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AnimatedSheetModal } from './AnimatedSheet';
import { Button, Txt } from './ui';

export function ItemEditSheet({ title, children, busy, onClose, onSave, error }: { title: string; children: ReactNode; busy?: boolean; onClose: () => void; onSave: () => void; error?: string | null }) {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  return (
    <AnimatedSheetModal visible onClose={onClose} dismissLabel={t('cancel')} dismissible={!busy} scrollable>
      <BottomSheetScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ gap: 16, paddingHorizontal: 20, paddingTop: 8, paddingBottom: insets.bottom + 16 }}
      >
        <Txt variant="h3" accessibilityRole="header">{title}</Txt>
        <View className="gap-4">{children}</View>
        {error ? <Txt className="text-sos-text" accessibilityLiveRegion="polite">{error}</Txt> : null}
        <View className="flex-row flex-wrap gap-3">
          <Button className="flex-1" label={t('cancel')} disabled={busy} onPress={onClose} />
          <Button className="flex-1" variant="primary" label={t('save')} busy={busy} onPress={onSave} />
        </View>
      </BottomSheetScrollView>
    </AnimatedSheetModal>
  );
}
