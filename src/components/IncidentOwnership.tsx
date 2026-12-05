// Navi Safety: who owns an incident, and a one-tap Accept when nobody does. Used wherever an incident is listed, so a
// supervisor never has to open it just to learn whether a colleague already has it.
import { useMemo } from 'react';
import { StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import type { ServerIncident } from '@/api/schemas';
import { useIncidentActions } from '@/hooks/useIncidentWorkflow';
import { kindSeverity, splitKinds } from '@/lib/alarms';
import { compareServerIncidentPriority } from '@/lib/safetyPriority';
import { useAccount } from '@/session/session';
import { useServerIncidents } from '@/state/serverIncidents';
import { useTheme } from '@/theme';

import { PhIcon } from './safety/PhIcon';
import { Icon } from './parts';
import { Button, Txt } from './ui';

export type OwnershipState = 'open' | 'acknowledged';

/** The open or handled critical incident of one device, newest first. */
export function useDeviceIncident(device: string | undefined): ServerIncident | undefined {
  const server = useServerIncidents();
  return useMemo(() => {
    if (!device) return undefined;
    return [...server.rows.values()]
      .filter(r => r.device === device && r.lifecycle !== 'resolved' && splitKinds(r.kind).some(k => kindSeverity(k) === 'critical'))
      .sort(compareServerIncidentPriority)[0];
  }, [server, device]);
}

export function IncidentOwnership({ id, state, owner, align, block, onCall }: { id: string; state: OwnershipState; owner?: string | null; align?: 'start' | 'between'; block?: boolean; onCall?: () => void }) {
  const { t } = useTranslation();
  const { c } = useTheme();
  const { account, canWrite } = useAccount();
  const accept = useIncidentActions(id);
  const open = state === 'open';
  const text = open ? t('safety_unowned')
    : owner ? (owner === account?.user ? t('safety_queue_mine') : t('safety_queue_owner', { who: owner }))
    : t('incident_acknowledged');
  if (block) {
    return (
      <View style={styles.block}>
        <View style={[styles.pill, { backgroundColor: open ? c.sosWeak : c.surface2 }]}>
          <PhIcon name={open ? 'siren' : 'check'} fill={open} size={15} color={open ? c.sosText : c.title} />
          <Txt variant="caption" weight="semibold" style={{ color: open ? c.sosText : c.title, flexShrink: 1 }}>{text}</Txt>
        </View>
        {open && (canWrite || onCall) ? (
          <View style={styles.blockActions}>
            {canWrite ? <Button variant="sos" label={t('safety_accept_short')} busy={accept.busy} onPress={() => void accept.accept()} style={styles.acceptBlock} icon={<PhIcon name="hand" size={18} color="#FFFFFF" />} /> : null}
            {onCall ? <Button variant="secondary" label={t('safety_call_short')} onPress={onCall} style={styles.callBlock} icon={<PhIcon name="phone" size={17} color={c.title} />} /> : null}
          </View>
        ) : null}
      </View>
    );
  }
  return (
    <View style={[styles.row, align === 'between' ? styles.between : null]}>
      <Icon name={open ? 'error' : 'check-circle'} size={18} color={open ? c.sosText : c.title} />
      <Txt variant="caption" weight="semibold" style={{ color: open ? c.sosText : c.title, flexShrink: 1 }}>{text}</Txt>
      {open && canWrite ? (
        <Button small variant="sos" label={t('safety_accept_short')} busy={accept.busy} onPress={() => void accept.accept()} style={styles.accept} />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginTop: 4 },
  between: { justifyContent: 'space-between' },
  accept: { minWidth: 120 },
  block: { gap: 10, marginTop: 4 },
  blockActions: { flexDirection: 'row', gap: 8 },
  acceptBlock: { flex: 1.4 },
  callBlock: { flex: 1 },
  pill: { flexDirection: 'row', alignItems: 'center', gap: 8, alignSelf: 'flex-start', paddingHorizontal: 12, paddingVertical: 6, borderRadius: 16, borderCurve: 'continuous' },
});
