import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';

import { useSession } from '@/session/session';
import { useTheme } from '@/theme';

import { PhIcon } from './safety/PhIcon';
import { Button, Txt } from './ui';

/** Compact header pill for Navi Safety tabs in demo mode, avoiding full-width banner layout shifts. */
export function SampleDataPill() {
  const { t } = useTranslation();
  const { c } = useTheme();
  const { session } = useSession();
  if (session.status !== 'signedIn' || session.mode === 'real') return null;
  return (
    // Icon only: the words took ~110 dp of a 393 dp header and cut the team name to "Tất c…". TalkBack still gets them.
    <View accessible accessibilityLabel={t('safety_sample_badge')} style={[styles.pill, { backgroundColor: c.surface2 }]}>
      <PhIcon name="flask" size={16} color={c.text2} />
    </View>
  );
}

/** Shown on every signed-in screen while the app runs on sample data. */
export function DemoBanner({ compact = false }: { compact?: boolean }) {
  const { t } = useTranslation();
  const { c } = useTheme();
  const { session, signOut } = useSession();
  if (session.status !== 'signedIn' || session.mode === 'real') return null;
  return (
    <View className="flex-row items-center gap-2 rounded-full border-hairline border-line bg-surface2 px-3 py-1.5">
      <PhIcon name="flask" size={14} color={c.text2} />
      <Txt variant="caption" weight="medium" className="flex-1 text-muted" style={{ fontSize: 12, lineHeight: 16 }}>{t('demo_banner')}</Txt>
      {session.mode === 'demo' && !compact ? <Button small variant="ghost" label={t('demo_exit')} onPress={() => void signOut()} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  pill: { width: 28, height: 28, alignItems: 'center', justifyContent: 'center', borderRadius: 999 },
});
