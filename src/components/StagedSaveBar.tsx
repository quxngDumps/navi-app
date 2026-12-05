// Navi Safety: the sticky bar under a device's settings. It counts the changes that are waiting and sends them on Lưu
// (one command per setting) or drops them on Hủy. Nothing reaches the device before Lưu.
import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Alert, Pressable, StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { sendStagedOverBluetooth, BluetoothError } from '@/commands/bluetooth';
import { commitStaged, discardStaged, useStaged, type StagedItem } from '@/commands/staged';
import { toast } from '@/components/Toast';
import { Button, Txt } from '@/components/ui';
import type { StringKey } from '@/i18n';
import { invalidateWatch } from '@/hooks/queries';
import { errorMessage } from '@/lib/format';
import { useAccount, useApi } from '@/session/session';
import { useTheme } from '@/theme';

const STAGED_LABELS: Record<string, StringKey> = {
  set_fall: 'dev_tile_fall',
  'contacts:draft': 'dev_tile_contacts',
  set_no_motion: 'dev_tile_no_motion',
  set_tilt: 'dev_tile_tilt',
  set_welfare: 'dev_tile_welfare',
  set_low_battery: 'dev_tile_power',
  set_report: 'dev_tile_report',
  set_overspeed: 'dev_tile_overspeed',
  set_volume: 'dev_tile_volume',
  set_dnd: 'dev_tile_dnd',
  set_switches: 'dev_tile_switches',
  set_fall_mode: 'dev_tile_fall_mode',
  set_fall_timer: 'dev_tile_buffer',
  set_install_height: 'dev_tile_mount',
  set_work_range: 'dev_tile_mount',
  set_heatmap_enable: 'dev_tile_heatmap',
};

export function StagedSaveBar({ device, noBottomSpacer, online = true }: { device: string; noBottomSpacer?: boolean; online?: boolean }) {
  const { t } = useTranslation();
  const { c } = useTheme();
  const waiting = useStaged(device);
  const api = useApi();
  const qc = useQueryClient();
  const { canConfigure } = useAccount();
  const [busy, setBusy] = useState(false);
  if (!waiting.length) return null;

  const names = [...new Set(
    waiting
      .map(item => {
        const suffix = item.key.slice(device.length + 1);
        const k = STAGED_LABELS[suffix];
        return k ? t(k) : null;
      })
      .filter((x): x is string => Boolean(x)),
  )];
  const summary = !online ? t('staged_offline_hint') : names.join(', ');

  // The server could not get these to the device. Bluetooth works from this phone, so it is offered once, for all of them, and only
  // when the person asks for it: it needs them to stand near the device.
  const sendOverBluetooth = async (items: StagedItem[]) => {
    setBusy(true);
    try {
      const r = await sendStagedOverBluetooth(api, device, items);
      if (!r.failed) toast(t('bt_sent'), false);
      else if (r.sent) toast(t('bt_partial', { sent: r.sent, failed: r.failed }), true);
      else toast(t(`bt_err_${r.reason ?? 'failed'}`), true);
      await invalidateWatch(qc, device);
    } catch (e) {
      toast(e instanceof BluetoothError ? t(`bt_err_${e.reason}`) : errorMessage(t, e), true);
    } finally {
      setBusy(false);
    }
  };
  const offerBluetooth = (items: StagedItem[], queued: boolean) => {
    const body = t('bt_fallback_body', { n: items.length });
    Alert.alert(t('bt_fallback_title'), queued ? `${body}\n\n${t('bt_fallback_queued')}` : body, [
      { text: t('cancel'), style: 'cancel' },
      { text: t('bt_fallback_send'), onPress: () => void sendOverBluetooth(items) },
    ]);
  };

  const save = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const r = await commitStaged(device);
      toast(r.failed ? t('staged_partial', { sent: r.sent, failed: r.failed }) : t('staged_sent', { n: r.sent }), r.failed > 0);
      if (r.unconfirmed.length && canConfigure) offerBluetooth(r.unconfirmed, r.queued);
    } catch (e) {
      toast(errorMessage(t, e), true);
    } finally {
      setBusy(false);
    }
  };

  return (
    <View
      accessibilityLabel={t('staged_bar')}
      style={[
        styles.bar,
        !noBottomSpacer && { backgroundColor: c.surface, paddingHorizontal: 16, paddingVertical: 10 },
      ]}
    >
      <View style={styles.count}>
        <Txt weight="semibold" accessibilityLiveRegion="polite" style={{ color: c.title, fontSize: 14 }}>
          {t('staged_n', { n: waiting.length })}
        </Txt>
        {summary ? (
          <Txt variant="caption" numberOfLines={1} style={{ color: !online ? c.warn : c.text2, fontSize: 12, lineHeight: 16 }}>
            {summary}
          </Txt>
        ) : null}
      </View>
      {/* A plain text button measured 27 dp tall; this one is a full 48 dp target. */}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t('cancel')}
        disabled={busy}
        onPress={() => discardStaged(device)}
        className="active:opacity-70"
        style={[styles.cancel, busy && { opacity: 0.55 }]}
      >
        <Txt weight="semibold" style={{ color: c.title, fontSize: 14 }}>{t('cancel')}</Txt>
      </Pressable>
      <Button small variant="primary" label={t('staged_save')} busy={busy} onPress={() => void save()} />
    </View>
  );
}

const styles = StyleSheet.create({
  // At large text the three controls wrap onto a second line instead of squeezing the count to nothing.
  bar: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 },
  count: { flex: 1, minWidth: 120 },
  cancel: { minHeight: 48, minWidth: 56, paddingHorizontal: 12, alignItems: 'center', justifyContent: 'center' },
});
