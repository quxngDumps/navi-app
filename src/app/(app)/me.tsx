// Your name, for the "Xin chào, …" greeting. Stored on this phone only.
import { router } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Screen, TopBar } from '@/components/parts';
import { Button, Card, Field, Txt } from '@/components/ui';
import { useMyName } from '@/hooks/useWearer';
import { setMyName } from '@/state/profiles';

export default function Me() {
  const { t } = useTranslation();
  const [name, setName] = useState(useMyName() ?? '');
  return (
    <Screen header={<TopBar title={t('my_profile')} />}>
      <Card className="gap-3">
        <Field label={t('my_name')} placeholder={t('my_name_ph')} value={name} onChangeText={setName} maxLength={60} autoFocus />
        <Txt variant="caption" muted>
          {t('my_name_note')}
        </Txt>
      </Card>
      <Button
        variant="primary"
        label={t('save')}
        onPress={() => {
          setMyName(name);
          router.back();
        }}
      />
    </Screen>
  );
}
