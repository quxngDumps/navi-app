export const FALL_PRESETS = [
  { id: 'quiet', sens: 2 }, { id: 'balanced', sens: 5 }, { id: 'sensitive', sens: 8 },
] as const;
export const LOCATION_PRESETS = [
  { id: 'battery', upload: 3600, moving_s: 1800, still_s: 21600 },
  { id: 'balanced', upload: 600, moving_s: 300, still_s: 3600 },
  { id: 'precise', upload: 55, moving_s: 60, still_s: 600 },
] as const;
export const fallPreset = (sens: number | null) => FALL_PRESETS.find(p => p.sens === sens)?.id ?? null;
export const locationPreset = (value: number | { moving_s: number | null; still_s: number | null } | null) =>
  LOCATION_PRESETS.find(p => typeof value === 'number' ? p.upload === value : value !== null && p.moving_s === value.moving_s && p.still_s === value.still_s)?.id ?? null;
