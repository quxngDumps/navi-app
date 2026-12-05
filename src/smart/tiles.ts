// The settings grid in Smart-Locator's exact section order. `state` is what this server can drive today:
// live = a command exists, soon = no command yet (shown dimmed, a tap says so). Internet Settings is listed like the
// vendor does, but stays dimmed on purpose: a wrong APN or server takes a device offline, so the server does not allow it.
import type { IconName } from './icons';

export type Section = 'general' | 'more' | 'advanced';
export type TileState = 'live' | 'soon';
export type TileKey =
  | 'contacts' | 'continueLocate' | 'lowBattery' | 'fall' | 'motion' | 'motionAlarm' | 'noMotionAlarm' | 'timezone' | 'phoneSwitches' | 'sos' | 'volume'
  | 'find' | 'beacon' | 'homeWifi' | 'welfare' | 'spo2' | 'heartRate'
  | 'workingMode' | 'nameInSms' | 'alarmClock' | 'dnd' | 'overspeed' | 'buttons' | 'smsPassword' | 'switches' | 'medicalId'
  | 'internet' | 'heartbeat' | 'clearGps' | 'reboot' | 'shutdown' | 'deviceInfo';

export type Tile = { key: TileKey; section: Section; icon: IconName; state: TileState };

const tile = (key: TileKey, section: Section, icon: IconName, state: TileState): Tile => ({ key, section, icon, state });

export const TILES: Tile[] = [
  // General (Smart-Locator order)
  tile('contacts', 'general', 'contacts', 'live'),
  tile('continueLocate', 'general', 'continueLocate', 'live'),
  tile('lowBattery', 'general', 'lowBattery', 'live'),
  tile('fall', 'general', 'fall', 'live'),
  tile('noMotionAlarm', 'general', 'noMotion', 'live'),
  tile('motionAlarm', 'general', 'motion', 'live'),
  tile('timezone', 'general', 'timezone', 'live'),
  tile('phoneSwitches', 'general', 'phoneSwitches', 'live'),
  tile('sos', 'general', 'sos', 'live'),
  tile('volume', 'general', 'volume', 'live'),
  tile('find', 'general', 'find', 'live'),
  tile('beacon', 'general', 'beacon', 'live'),
  tile('homeWifi', 'general', 'homeWifi', 'live'),
  tile('welfare', 'general', 'welfare', 'live'),
  tile('spo2', 'general', 'spo2', 'live'),
  tile('heartRate', 'general', 'heartRate', 'live'),

  // More Settings (Smart-Locator order)
  tile('workingMode', 'more', 'workingMode', 'live'),
  tile('nameInSms', 'more', 'nameInSms', 'live'),
  tile('alarmClock', 'more', 'alarmClock', 'live'),
  tile('dnd', 'more', 'dnd', 'live'),
  tile('overspeed', 'more', 'overspeed', 'live'),
  tile('buttons', 'more', 'buttons', 'live'),
  tile('switches', 'more', 'switches', 'live'),
  tile('medicalId', 'more', 'medicalId', 'live'),

  // Advanced (Smart-Locator order)
  tile('internet', 'advanced', 'internet', 'soon'),
  tile('heartbeat', 'advanced', 'heartbeat', 'live'),
  tile('clearGps', 'advanced', 'clearGps', 'live'),
  tile('reboot', 'advanced', 'reboot', 'live'),
  tile('shutdown', 'advanced', 'shutdown', 'live'),
  tile('deviceInfo', 'advanced', 'deviceInfo', 'live'),
];

/** What each kind of device can do from the grid. EView gets every tile; a ReachFar watch only the ones the server can
 *  send it (SOS numbers, fall alarm, find); a room sensor has no grid at all (it has its own page). */
const REACHFAR: TileKey[] = ['contacts', 'fall', 'find'];
export type TileFamily = 'eview' | 'reachfar' | 'radar';
export const tilesFor = (section: Section, family: TileFamily) =>
  family === 'eview' ? tilesIn(section) : family === 'reachfar' ? tilesIn(section).filter(x => REACHFAR.includes(x.key)) : [];

export const tileByKey = (key: string): Tile | undefined => TILES.find(x => x.key === key);
export const tilesIn = (section: Section) => TILES.filter(x => x.section === section);
