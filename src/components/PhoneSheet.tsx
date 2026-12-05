// "Gọi" with no number saved for this device: ask for it right there (bottom sheet), save it to the wearer profile on
// this phone and dial, instead of sending the user to another screen. Callable from anywhere, like toast().
import { BottomSheetScrollView } from '@gorhom/bottom-sheet';
import { useEffect, useState } from 'react';
import { useWindowDimensions, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AnimatedSheetModal } from '@/components/AnimatedSheet';
import { cleanPhone, isPhone } from '@/lib/watchSettings';
import { setWearer } from '@/state/profiles';
import { Button, Field, Txt } from './ui';
import { openUrl } from '@/platform/openUrl';

type Ask = { id: string; name: string };
let open: ((a: Ask) => void) | null = null;

/** Opens the sheet for device `id` ("Số điện thoại của Mẹ"). */
export function askPhoneAndCall(id: string, name: string) {
  open?.({ id, name });
}

export const dial = (phone: string) => openUrl(`tel:${phone.replace(/[^\d+]/g, '')}`);

export function PhoneSheetHost() {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const stack = useWindowDimensions().fontScale >= 1.3;
  const [ask, setAsk] = useState<Ask | null>(null);
  const [number, setNumber] = useState('');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    open = a => {
      setNumber('');
      setError(null);
      setAsk(a);
    };
    return () => {
      open = null;
    };
  }, []);

  const close = () => setAsk(null);
  const save = () => {
    const n = cleanPhone(number);
    if (!isPhone(n)) return setError(t('phone_err'));
    setWearer(ask!.id, { phone: n });
    close();
    dial(n);
  };

  return (
    <AnimatedSheetModal visible={!!ask} onClose={close} dismissLabel={t('cancel')} scrollable>
      <BottomSheetScrollView contentContainerStyle={{ gap: 16, paddingHorizontal: 20, paddingTop: 8, paddingBottom: insets.bottom + 16 }} keyboardShouldPersistTaps="handled">
        <Txt variant="h3" accessibilityRole="header">
          {t('phone_sheet_title', { name: ask?.name ?? '' })}
        </Txt>
        <Txt muted className="text-[14px]">
          {t('phone_sheet_d')}
        </Txt>
        <Field
          label={t('phone')}
          value={number}
          onChangeText={v => {
            setNumber(v);
            setError(null);
          }}
          error={error ?? undefined}
          keyboardType="phone-pad"
          autoComplete="tel"
          autoFocus
          maxLength={20}
          onSubmitEditing={save}
        />
        <View className={stack ? 'gap-3' : 'flex-row gap-3'}>
          <Button className={stack ? undefined : 'flex-1'} label={t('cancel')} onPress={close} />
          <Button className={stack ? undefined : 'flex-[1.4]'} variant="primary" label={t('save_call')} onPress={save} />
        </View>
      </BottomSheetScrollView>
    </AnimatedSheetModal>
  );
}
