import { useLocalSearchParams } from 'expo-router';
import { useTranslation } from 'react-i18next';

import { ClockEdit } from '@/smart/screens2';

export default function SmartClock() {
  const { id, index } = useLocalSearchParams<{ id: string; index: string }>();
  const { t } = useTranslation();
  return <ClockEdit id={id} index={Number(index)} title={t('sm_edit_clock')} />;
}
