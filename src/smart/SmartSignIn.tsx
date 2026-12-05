// Sign-in for NaviCare Smart (Material Design 3): an outlined-field form and a filled button.
import { useRef, useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { isApiError } from '@/api/errors';
import { defaultServer, useSession } from '@/session/session';
import { PREF, prefsStore } from '@/storage/kv';

import { FormBox, Header, InputRow, LinkText, NoteText, SaveButton, T } from './kit';
import { useM3 } from './m3';

export function SmartSignIn() {
  const { t } = useTranslation();
  const { c } = useM3();
  const { signIn, startDemo } = useSession();
  const [server, setServer] = useState(() => {
    const saved = prefsStore().getString(PREF.server);
    return saved && saved !== defaultServer() ? saved : '';
  });
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const submitting = useRef(false);

  const submit = async () => {
    if (submitting.current || !username.trim() || !password) return;
    submitting.current = true;
    setBusy(true);
    setError(null);
    try {
      await signIn(server.trim() || defaultServer(), username, password);
    } catch (e) {
      setError(isApiError(e) && e.kind === 'auth' ? t('sm_err_auth') : t('sm_err_signin'));
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  };

  return (
    <View style={{ flex: 1, backgroundColor: c.surface }}>
      <Header title={t('app_name')} hideBack />
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView keyboardShouldPersistTaps="handled">
          <FormBox>
            <View>
              <InputRow label={t('sm_server')} placeholder={t('navicare_server')} value={server} onChange={setServer} />
              <InputRow label={t('sm_username')} value={username} onChange={setUsername} />
              <InputRow label={t('sm_password')} value={password} onChange={setPassword} secure />
            </View>
            {error ? <NoteText><T variant="bodySmall" color={c.error}>{error}</T></NoteText> : null}
            <SaveButton label={t('sm_log_in')} busy={busy} onPress={() => void submit()} />
            <LinkText label={t('sm_try_demo')} onPress={startDemo} />
          </FormBox>
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
}
