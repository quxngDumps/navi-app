// Official emblem; switches dynamically between NaviCare and Navi Safety.
import { Image, StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { isSafetyVariant, isSmartVariant } from '@/config/variant';
import { BRAND_GREEN, useTheme } from '@/theme';

import { Txt } from './ui';

export function Logo({
  size = 88,
  wordmark = true,
  horizontal = false,
}: {
  size?: number;
  wordmark?: boolean;
  horizontal?: boolean;
}) {
  const { c, isDark } = useTheme();
  const { t } = useTranslation();
  const safety = isSafetyVariant();

  if (safety) {
    // The owner's logo: the red heart-and-hand mark, with the wordmark set live in the logo's navy and green.
    const mark = <Image source={require('../../assets/brand/navisafety-mark.png')} style={{ width: size, height: size }} resizeMode="contain" accessible={false} accessibilityIgnoresInvertColors />;
    const word = (fontSize: number) => (
      <Txt weight="semibold" style={{ fontSize, lineHeight: Math.round(fontSize * 1.25) }}>
        <Txt weight="semibold" style={{ fontSize, lineHeight: Math.round(fontSize * 1.25), color: c.title }}>Navi </Txt>
        <Txt weight="semibold" style={{ fontSize, lineHeight: Math.round(fontSize * 1.25), color: isDark ? BRAND_GREEN.dark : BRAND_GREEN.light }}>Safety</Txt>
      </Txt>
    );
    if (horizontal) {
      return (
        <View style={styles.safetyHorizontal} accessible accessibilityRole="header" accessibilityLabel="Navi Safety">
          {mark}
          {word(Math.max(18, Math.round(size * 0.52)))}
        </View>
      );
    }
    return (
      <View className="shrink items-center gap-2" accessible accessibilityRole="header" accessibilityLabel="Navi Safety">
        {mark}
        {wordmark ? (
          <>
            {word(32)}
            <Txt variant="caption" weight="medium" className="text-title text-center">
              {t('slogan')}
            </Txt>
          </>
        ) : null}
      </View>
    );
  }

  if (isSmartVariant()) {
    const emblem = <Image source={require('../../assets/smart/splash-icon.png')} style={{ width: size, height: size }} resizeMode="contain" accessible={false} accessibilityIgnoresInvertColors />;
    if (horizontal) {
      return (
        <View style={styles.safetyHorizontal} accessible accessibilityRole="header" accessibilityLabel={t('app_name')}>
          {emblem}
          <Txt weight="semibold" style={{ color: c.title, fontSize: Math.max(17, Math.round(size * 0.42)) }}>{t('app_name')}</Txt>
        </View>
      );
    }
    return (
      <View className="shrink items-center gap-1.5" accessible accessibilityLabel={t('app_name')}>
        {emblem}
        {wordmark ? (
          <>
            <Txt variant="h1" className="text-[32px] leading-10">{t('app_name')}</Txt>
            <Txt variant="caption" weight="medium" className="text-title">{t('slogan')}</Txt>
          </>
        ) : null}
      </View>
    );
  }

  return (
    <View className="shrink items-center gap-1.5" accessible accessibilityLabel={t('app_name')}>
      <Image
        source={
          horizontal
            ? isDark
              ? require('../../assets/brand/navicare-horizontal-dark.png')
              : require('../../assets/brand/navicare-horizontal.png')
            : require('../../assets/splash-icon.png')
        }
        style={{ width: horizontal ? size * (1954 / 572) : size, height: size, maxWidth: '100%' }}
        resizeMode="contain"
        accessible={false}
        accessibilityIgnoresInvertColors
      />
      {wordmark && !horizontal ? (
        <>
          <Txt variant="h1" className="text-[32px] leading-10">
            {t('app_name')}
          </Txt>
          <Txt variant="caption" weight="medium" className="text-title">
            {t('slogan')}
          </Txt>
        </>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  safetyHorizontal: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
});
