// Alarm kinds from /api/alarms (API.md): a row's `kind` is a comma-separated list ("SOS,LOW_BATTERY").
import type { T } from './format';
import { isSafetyVariant } from '@/config/variant';

export type Severity = 'critical' | 'warning' | 'info';

/** Alert types the user can switch on/off in app settings. */
export type AlertType = 'sos' | 'fall' | 'removed' | 'lowbat' | 'zone' | 'other' | 'offline' | 'still' | 'tilt' | 'welfare';

const KNOWN: Record<string, { severity: Severity; type: AlertType }> = {
  SOS: { severity: 'critical', type: 'sos' },
  FALL_or_bit21: { severity: 'critical', type: 'fall' },
  // May mean a fall or an abnormal heart rate (vendor docs disagree): wording stays neutral.
  FALL_or_HR_bit22: { severity: 'critical', type: 'fall' },
  REMOVED: { severity: 'warning', type: 'removed' },
  LOW_BATTERY: { severity: 'warning', type: 'lowbat' },
  OUT_OF_FENCE: { severity: 'warning', type: 'zone' },
  ENTER_FENCE: { severity: 'info', type: 'zone' },
  VIBRATION: { severity: 'warning', type: 'other' },
  UNKNOWN: { severity: 'warning', type: 'other' },
  // EView (EVIEW.md §3.5). End/cancel kinds share their parent's type, so the user's switches cover both.
  FALL: { severity: 'critical', type: 'fall' },
  INTRUSION: { severity: 'warning', type: 'other' },
  SOS_END: { severity: 'info', type: 'sos' },
  SOS_CANCEL: { severity: 'info', type: 'sos' },
  FALL_END: { severity: 'info', type: 'fall' },
  FALL_CANCEL: { severity: 'info', type: 'fall' },
  SPO2_DANGER: { severity: 'warning', type: 'other' },
  SPO2_LOW: { severity: 'warning', type: 'other' },
  HR_LOW: { severity: 'warning', type: 'other' },
  HR_HIGH: { severity: 'warning', type: 'other' },
  NO_MOTION: { severity: 'critical', type: 'still' },
  NO_MOTION_END: { severity: 'info', type: 'other' },
  POWER_OFF: { severity: 'warning', type: 'other' },
  POWER_ON: { severity: 'info', type: 'other' },
  WELFARE: { severity: 'warning', type: 'other' },
  WELFARE_CHECKIN: { severity: 'info', type: 'other' },
  WELFARE_CHECKOUT: { severity: 'info', type: 'other' },
  LEAVE_HOME: { severity: 'warning', type: 'other' },
  AT_HOME: { severity: 'info', type: 'other' },
  GEO: { severity: 'warning', type: 'other' },
  GEO_IN: { severity: 'info', type: 'other' },
  GEO_OUT: { severity: 'warning', type: 'other' },
  MOTION: { severity: 'warning', type: 'other' },
  MOTION_END: { severity: 'info', type: 'other' },
  TILT: { severity: 'warning', type: 'other' },
  OVER_SPEED: { severity: 'warning', type: 'other' },
  SIDE_CALL_1: { severity: 'warning', type: 'other' },
  SIDE_CALL_2: { severity: 'warning', type: 'other' },
  TEST_ALERT: { severity: 'warning', type: 'other' },
  SIM_CHANGE: { severity: 'warning', type: 'other' },
};

/** Shared emergency endings. Safety additionally recognizes reported movement ending immobility. */
const ENDS: Record<string, string> = { SOS_END: 'SOS', SOS_CANCEL: 'SOS', FALL_END: 'FALL', FALL_CANCEL: 'FALL' };

export const isEndKind = (k: string) => endsKind(k) !== null;
/** The kind an end/cancel kind closes ('SOS_END' → 'SOS'), else null. */
export const endsKind = (k: string): string | null => k === 'NO_MOTION_END' && isSafetyVariant() ? 'NO_MOTION' : ENDS[k] ?? null;
/** True when every kind of the row only ends an emergency. */
export const isEndRow = (kinds: string[]) => kinds.length > 0 && kinds.every(isEndKind);
/** Whether `end` (an end/cancel kind) closes the emergency kind `k`; any fall kind is closed by a fall end. */
export const closes = (end: string, k: string) => {
  const parent = endsKind(end);
  if (!parent) return false;
  return parent === 'FALL' ? kindType(k) === 'fall' && kindSeverity(k) === 'critical' : parent === k;
};

export function splitKinds(kind: string | null | undefined): string[] {
  const parts = String(kind ?? '')
    .split(',')
    .map(s => s.trim())
    .filter(Boolean);
  const unique = [...new Set(parts)];
  return unique.length ? unique : ['UNKNOWN'];
}

/** Safety dispatch treats reported immobility/tilt as incidents; Care keeps vendor warning levels. */
export const kindSeverity = (k: string): Severity => isSafetyVariant() && (k === 'NO_MOTION' || k === 'TILT')
  ? 'critical' : KNOWN[k]?.severity ?? 'warning';
/** Navi Safety lets a supervisor switch each worker-safety alarm on or off on its own; the family app keeps them under "other". */
const SAFETY_TYPE: Record<string, AlertType> = { NO_MOTION: 'still', NO_MOTION_END: 'still', TILT: 'tilt', WELFARE: 'welfare' };
export const kindType = (k: string): AlertType => (isSafetyVariant() ? SAFETY_TYPE[k] : undefined) ?? KNOWN[k]?.type ?? 'other';

export function kindText(t: T, k: string): string {
  // Typed keys a_SOS… exist in the string tables for every known kind.
  return KNOWN[k] ? t(`a_${k}` as Parameters<T>[0]) : t('a_other', { k });
}

/** The most severe of a row's kinds. */
export function rowSeverity(kinds: string[]): Severity {
  const s = kinds.map(kindSeverity);
  return s.includes('critical') ? 'critical' : s.includes('warning') ? 'warning' : 'info';
}

/** One drawn icon per kind of alarm, so a list can be scanned by shape before it is read. Names are Material glyphs. */
export function kindIcon(kinds: string[]): string {
  const k = kinds.find(x => kindSeverity(x) === 'critical') ?? kinds[0] ?? 'UNKNOWN';
  switch (kindType(k)) {
    case 'sos': return 'sos';
    case 'fall': return 'personal-injury';
    case 'still': return 'sensors-off';
    case 'tilt': return 'screen-rotation';
    case 'welfare': return 'event-busy';
    case 'lowbat': return 'battery-alert';
    case 'zone': return 'fence';
    default: return 'warning';
  }
}
