// Who wears this device: the name shown everywhere (kept on the server) and a photo (kept on this phone).
import { useQueryClient } from '@tanstack/react-query';
import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Image, Pressable } from 'react-native';
import { useTranslation } from 'react-i18next';

import type { Device } from '@/api/schemas';
import { qk } from '@/hooks/queries';
import { errorMessage } from '@/lib/format';
import { useApi } from '@/session/session';
import { pickWearerPhoto, useProfiles } from '@/state/profiles';
import { deviceTitle, useSmartDevice } from '@/smart/hooks';
import { FormBox, Group, InputRow, NoteText, Page, Round, SaveButton, LinkText } from '@/smart/kit';
import { useM3 } from '@/smart/m3';
import { notify } from '@/smart/save';
import { useDiscardGuard } from '@/smart/guards';

export default function SmartProfile() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t } = useTranslation();
  const { c } = useM3();
  const api = useApi();
  const qc = useQueryClient();
  const { device } = useSmartDevice(id);
  const photo = useProfiles().wearers[id ?? '']?.photo;
  const saved = device?.name?.trim() ?? '';
  const [name, setName] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const value = name ?? saved;
  const dirty = value.trim() !== saved;
  useDiscardGuard(dirty);

  const save = async () => {
    if (!id || busy) return;
    // The server unassigns a device whose name is emptied, so a name is required once it has one.
    if (!value.trim()) return notify(t('sm_profile_need_name'));
    if (!dirty) return notify(t('sm_saved'));
    // The new name shows everywhere at once; the old one comes back if the server refuses.
    const next = value.trim();
    const prev = qc.getQueryData<Device[]>(qk.devices);
    qc.setQueryData<Device[]>(qk.devices, list => list?.map(d => (d.id === id ? { ...d, name: next } : d)));
    setName(null);
    notify(t('sm_saved'));
    setBusy(true);
    try {
      await api.setDeviceName(id, next);
      void qc.invalidateQueries({ queryKey: qk.devices });
    } catch (e) {
      qc.setQueryData(qk.devices, prev);
      setName(next);
      notify(errorMessage(t, e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Page title={t('sm_profile')}>
      <FormBox>
        <Pressable accessibilityRole="button" accessibilityLabel={t('sm_profile_photo')} onPress={() => id && void pickWearerPhoto(id)} style={{ alignSelf: 'center' }}>
          {photo ? <Image source={{ uri: photo }} accessibilityIgnoresInvertColors style={{ width: 96, height: 96, borderRadius: 48, backgroundColor: c.surfaceContainer }} /> : <Round icon="user" size={96} iconSize={48} />}
        </Pressable>
        <LinkText label={t('sm_profile_photo')} onPress={() => id && void pickWearerPhoto(id)} />
        <Group>
          <InputRow label={t('sm_profile_name')} value={value} onChange={v => setName(v.slice(0, 40))} placeholder={device ? deviceTitle(device) : undefined} />
        </Group>
        <NoteText>{t('sm_profile_note')}</NoteText>
        <SaveButton label={t('sm_save')} onPress={() => void save()} busy={busy} />
      </FormBox>
    </Page>
  );
}
