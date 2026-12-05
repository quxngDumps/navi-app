import { isSafetyVariant, isSmartVariant } from './variant';

export type FeaturePolicy = {
  /** Clinical measurements: Blood pressure, heart rate, and wrist temperature on Health screen */
  showVitalsMeasurements: boolean;
  /** Daily medicine / wake-up alarm reminders */
  showReminders: boolean;
  /** Consumer "remember to move / exercise" sedentary nudge on main Device Settings */
  showSedentaryReminder: boolean;
  /** Promote Man-Down immobility (no_motion) to the primary Safety group */
  promoteNoMotionManDown: boolean;
  /** Expose horizontal tilt-angle Man-Down (set_tilt) in the primary Safety group */
  showTiltManDown: boolean;
  /** Expose vehicle / field patrol overspeed alert (set_overspeed) */
  showOverspeedAlert: boolean;
  /** Promote power-off tamper alert (power.alert_off) to the primary Safety group */
  promotePowerTamper: boolean;
};

export function getFeaturePolicy(): FeaturePolicy {
  const safety = isSafetyVariant();
  // NaviCare Smart mirrors Smart-Locator's EView settings: overspeed and tilt/motion alarms are standard tiles,
  // there are no radar rooms, and the consumer reminders/vitals stay out of the primary groups.
  const smart = isSmartVariant();
  return {
    showVitalsMeasurements: !safety && !smart,
    showReminders: !safety && !smart,
    showSedentaryReminder: !safety && !smart,
    promoteNoMotionManDown: safety || smart,
    showTiltManDown: safety || smart,
    showOverspeedAlert: safety || smart,
    promotePowerTamper: safety,
  };
}
