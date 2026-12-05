import { Pressable, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { currentLang, setLang, type Lang } from '@/i18n';
import { cn } from '@/lib/cn';
import { fontStyle } from '@/theme';

/** "VI | EN" pill, like the web simple view's header. */
export function LangSwitch() {
  const { t } = useTranslation();
  const lang = currentLang();
  const item = (l: Lang, label: string, a11y: string) => {
    const on = l === lang;
    return (
      <Pressable
        key={l}
        onPress={() => setLang(l)}
        accessibilityRole="radio"
        accessibilityLabel={a11y}
        accessibilityState={{ selected: on }}
        hitSlop={8}
        className={cn('min-h-[44px] min-w-[48px] items-center justify-center rounded-full px-2.5', on && 'bg-accent')}
      >
        <Text className={cn('text-[14px]', on ? 'text-on-accent' : 'text-muted')} style={fontStyle.semibold}>{label}</Text>
      </Pressable>
    );
  };
  return (
    <View accessibilityRole="radiogroup" accessibilityLabel={t('language')} className="flex-row rounded-full border border-line bg-surface p-[3px]">
      {item('vi', 'VI', t('lang_vi'))}
      {item('en', 'EN', t('lang_en'))}
    </View>
  );
}
