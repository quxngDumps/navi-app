// Phosphor icons (MIT, assets/fonts/LICENSE-Phosphor.txt), bundled as an icon font. Each name maps to its glyph.
export const ICONS = {
  // hub
  devices: '\ue4e6', // watch
  bluetooth: '\ue0da',
  user: '\ue4c4', // user-circle
  settings: '\ue272', // gear-six
  logout: '\ue42a', // sign-out
  // device page
  locate: '\uedd6', // gps-fix
  history: '\ue1a0', // clock-counter-clockwise
  geofence: '\uee3a', // map-pin-area
  alerts: '\ue5e8', // bell-ringing
  tools: '\ue272', // gear-six
  phone: '\ue3b8',
  siren: '\ue9b8',
  directions: '\ueade', // navigation-arrow
  // general settings tiles
  contacts: '\ue6f8', // address-book
  continueLocate: '\ue1d8', // crosshair-simple
  lowBattery: '\ue0c8', // battery-warning
  fall: '\ue524', // arrow-fat-lines-down
  motion: '\ue73a', // person-simple-walk
  noMotion: '\ue19a', // clock (stillness)
  timezone: '\ue28a', // globe-hemisphere-east
  phoneSwitches: '\ue3ba', // phone-call
  sos: '\ue9b8', // siren
  volume: '\ue44a', // speaker-high
  find: '\ue5e8', // bell-ringing
  beacon: '\ue0f2', // broadcast
  homeWifi: '\ue4ea', // wifi-high
  welfare: '\ue40c', // shield-check
  spo2: '\ue210', // drop
  heartRate: '\ue2ac', // heartbeat
  // more settings tiles
  workingMode: '\ue434', // sliders-horizontal
  nameInSms: '\ue17a', // chat-text
  alarmClock: '\ue006', // alarm
  dnd: '\ue58e', // moon-stars
  overspeed: '\ue628', // gauge
  buttons: '\uec90', // hand-tap
  smsPassword: '\ue2fe', // lock-key
  switches: '\ue676', // toggle-right
  medicalId: '\ue570', // first-aid-kit
  // advanced tiles
  heartbeat: '\ue000', // pulse
  clearGps: '\ue21e', // eraser
  reboot: '\ue094', // arrows-clockwise
  shutdown: '\ue3da', // power
  deviceInfo: '\ue2ce', // info
  // status
  warning: '\ue4e0',
  offline: '\ue4f2', // wifi-slash
  handling: '\ue57e', // hand-palm
  batteryMedium: '\ue0c6',
  // chrome
  chevronRight: '\ue13a', // caret-right
  back: '\ue138', // caret-left
  add: '\ue3d4', // plus
  remove: '\ue32a', // minus
  pin: '\ue316', // map-pin
  batteryFull: '\ue0c0',
  batteryLow: '\ue0c8', // battery-warning
  expand: '\ue136', // caret-down
  collapse: '\ue13c', // caret-up
  search: '\ue30c', // magnifying-glass
  clock: '\ue19a',
  language: '\ue4a2', // translate
  theme: '\ue18c', // circle-half
  info: '\ue2ce',
  lock: '\ue2fe', // lock-key
  company: '\ue102', // buildings
  satellite: '\ue28a', // globe-hemisphere-east
  internet: '\ue288', // globe
  check: '\ue182',
  scan: '\ue30c', // magnifying-glass
  edit: '\ue3b4', // pencil-simple
  trash: '\ue4a6',
  refresh: '\ue094', // arrows-clockwise
} as const;

export type IconName = keyof typeof ICONS;
