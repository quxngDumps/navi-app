// Personal wording for alerts: "Mẹ vừa bấm nút SOS", "Mẹ đã rời Nhà"…
import { useTranslation } from 'react-i18next';

import { kindText } from '@/lib/alarms';
import type { AlertItem } from '@/lib/alertList';

/** Kinds with a personal sentence (n_<KIND>); the others read "<name>: <alarm text>". */
const PERSONAL = new Set(['SOS', 'FALL', 'FALL_or_bit21', 'FALL_or_HR_bit22', 'REMOVED', 'LOW_BATTERY', 'OUT_OF_FENCE', 'ENTER_FENCE', 'VIBRATION', 'UNKNOWN']);

export function useAlertTitle() {
  const { t } = useTranslation();
  /** `room`: a fixed room sensor reads "Phòng ngủ: Phát hiện té ngã" instead of a sentence about a person. */
  return (item: AlertItem, name: string, room = false) => {
    if (item.zone) return t(item.zone.kind === 'enter' ? 'zn_enter' : 'zn_exit', { name, zone: item.zone.zone_name ?? '' });
    return item.kinds.map(k => (PERSONAL.has(k) && !room ? t(`n_${k}` as 'n_SOS', { name }) : t('n_any', { name, what: kindText(t, k) }))).join(', ');
  };
}
