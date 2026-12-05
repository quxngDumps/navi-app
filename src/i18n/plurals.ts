// English singular forms. The plain key stays the plural, so "{n} incidents" is used for 0 and 2 or more and the `_one` key below for exactly 1.
// i18next picks the `_one` key when a call passes `count`; i18n/index.ts treats `n` as `count`, so call sites keep passing `n`.
// Vietnamese has no plural forms, so nothing is needed here for it.

export const EN_ONE: Record<string, string> = {
  safety_view_personnel_one: 'View {n} worker',
  band_unowned_one: '{n} incident nobody has accepted',
  incident_open_count_one: '{n} open urgent report',
  alerts_n_incidents_one: '{n} incident',
  map_team_count_one: '{n} person',
  safety_profiles_missing_one: '{n} profile without a phone number',
  team_people_one: '{n} person',
  team_elsewhere_one: '{n} more needs you in {team}',
  safety_fleet_located_count_one: '{n} device located',
  staged_n_one: '{n} change waiting',
  aw_notice_one: '{n} device has no wearer yet',
  aw_has_devices_one: 'Holds {n} device',
  bt_fallback_body_one: 'The server could not get {n} change to the device. Stand near the device, then send it over Bluetooth.',
  alerts_power_group_one: 'Device on/off, {n} event',
  alerts_info_group_one: 'Device activity, {n} event',
  location_same_place_one: '{n} person at this location',
  map_cluster_people_one: '{n} person in this map group',
  home_steps_one: '{n} step reported',
  bulk_change_one: 'Change a setting for {n} worker',
  bulk_send_one: 'Send to {n} worker',
  bulk_sent_to_one: 'Sent to {n} worker',
  summary_range_one: 'Last day',
  summary_entry_one: '{n} incident in {d} days',
  n_points_one: '{n} location',
  age_n_one: '{n} year old',
  loc_summary_sites_one: '{n} site',
};

/** Navi Safety says "worker" where the family app says "person". */
export const SAFETY_EN_ONE: Record<string, string> = {
  location_same_place_one: '{n} worker at this location',
  map_cluster_people_one: '{n} worker in this map group',
};

/** Lets every translate call that passes `n` choose a singular form without changing the call sites. */
export function withCount<T>(options: T): T {
  if (options && typeof options === 'object') {
    const o = options as { n?: unknown; count?: unknown };
    if (typeof o.n === 'number' && o.count === undefined) return { ...options, count: o.n };
  }
  return options;
}
