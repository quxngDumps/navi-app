// A worker without leaving the Incidents list: a modal sheet with the same panel the map's sheet uses (who, what is wrong,
// where and how old that is, and the actions), pulled up for the device and recent events. The drag itself comes from the
// bottom-sheet library the app already uses; nothing here re-implements it.
import { BottomSheetScrollView } from '@gorhom/bottom-sheet';
import { useTranslation } from 'react-i18next';
import { StyleSheet } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AnimatedSheetModal } from '@/components/AnimatedSheet';

import { WorkerMore, WorkerPeek } from './WorkerPanel';

// The first stop holds the whole first screenful (the panel measures about 290 dp); the second shows the rest.
const SNAP = ['46%', '80%'];

export function WorkerPeekSheet({ deviceId, onClose }: { deviceId: string | null; onClose: () => void }) {
  const { t } = useTranslation();
  return (
    <AnimatedSheetModal visible={deviceId !== null} onClose={onClose} dismissLabel={t('picker_close')} snapPoints={SNAP} scrollable>
      {deviceId ? <PeekBody id={deviceId} onClose={onClose} /> : null}
    </AnimatedSheetModal>
  );
}

function PeekBody({ id, onClose }: { id: string; onClose: () => void }) {
  const insets = useSafeAreaInsets();
  return (
    <BottomSheetScrollView contentContainerStyle={[styles.body, { paddingBottom: insets.bottom + 24 }]} showsVerticalScrollIndicator={false}>
      <WorkerPeek id={id} onBeforeOpen={onClose} autoLocate />
      <WorkerMore id={id} />
    </BottomSheetScrollView>
  );
}

const styles = StyleSheet.create({
  body: { paddingTop: 4 },
});
