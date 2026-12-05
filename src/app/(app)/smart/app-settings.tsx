// Settings & Help: language, the app version and a diagnostics summary to share.
import * as Application from 'expo-application';
import Constants from 'expo-constants';
import { Share } from 'react-native';
import { useTranslation } from 'react-i18next';

import { currentLang, setLang, type Lang } from '@/i18n';
import { useSession } from '@/session/session';
import { useSmartDevices } from '@/smart/hooks';
import { ChoiceRow, FormBox, Group, LinkText, Page, Row, T } from '@/smart/kit';
import { useM3 } from '@/smart/m3';
import { SmartIcon } from '@/smart/SmartIcon';

const LANGS: { code: Lang; name: string }[] = [{ code: 'en', name: 'English' }, { code: 'vi', name: 'Tiếng Việt' }];

export default function SmartAppSettings() {
  const { t } = useTranslation();
  const { c } = useM3();
  const { session } = useSession();
  const devices = useSmartDevices();
  const lang = currentLang();
  const version = `${Constants.expoConfig?.version ?? '?'} (${Application.nativeBuildVersion ?? '–'})`;
  const share = () =>
    void Share.share({
      message: [
        `NaviCare Smart ${version}`, `build: ${String(Constants.expoConfig?.extra?.variant ?? 'smart')}`,
        `mode: ${session.status === 'signedIn' ? session.mode : '—'}`, `devices (EView): ${devices.list.length}`,
        `language: ${lang}`, `time: ${new Date().toISOString()}`,
      ].join('\n'),
    }).catch(() => undefined);
  return (
    <Page title={t('sm_settings_help')}>
      <FormBox>
        <Group>
          {LANGS.map(l => (
            <Row key={l.code} label={l.name} onPress={() => setLang(l.code)}>
              <T variant="bodyLarge" style={{ flex: 1 }}>{l.name}</T>
              {lang === l.code ? <SmartIcon name="check" size={24} color={c.primary} /> : null}
            </Row>
          ))}
        </Group>
        <Group><ChoiceRow label={t('sm_version')} value={version} /></Group>
        <LinkText label={t('sm_share_diagnostics')} onPress={share} />
      </FormBox>
    </Page>
  );
}
