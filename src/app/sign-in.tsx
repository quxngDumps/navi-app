import { useEffect, useRef, useState } from 'react';
import { Dimensions, Keyboard, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, TextInput, View, type ScrollViewInstance, type TextInputInstance, type TextInputProps } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { isApiError } from '@/api/errors';
import { LangSwitch } from '@/components/LangSwitch';
import { Logo } from '@/components/Logo';
import { Banner, Button, Card, Field, Txt } from '@/components/ui';
import { errorMessage } from '@/lib/format';
import { defaultServer, useSession } from '@/session/session';
import { PREF, prefsStore } from '@/storage/kv';
import { Icon } from '@/components/parts';
import { isSafetyVariant, isSmartVariant } from '@/config/variant';
import { SmartSignIn } from '@/smart/SmartSignIn';
import { useTheme } from '@/theme';

/** NaviCare Smart has its own sign-in; this file keeps the route for every product. */
export default function SignIn() {
  return isSmartVariant() ? <SmartSignIn /> : <CareSignIn />;
}

function CareSignIn() {
  const { t } = useTranslation();
  const { c } = useTheme();
  const insets = useSafeAreaInsets();
  const { signIn, startDemo } = useSession();
  // The default address is never shown: the field stays empty (placeholder "NaviCare's server") until the user types their own.
  const [server, setServer] = useState(() => {
    const saved = prefsStore().getString(PREF.server);
    return saved && saved !== defaultServer() ? saved : '';
  });
  const [advanced, setAdvanced] = useState(server !== '');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPw, setShowPw] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitted, setSubmitted] = useState(false);
  const [serverRecovery, setServerRecovery] = useState(false);
  const submitting = useRef(false);
  const userRef = useRef<TextInputInstance>(null);
  const pwRef = useRef<TextInputInstance>(null);
  // Navi Safety signs in on a calm, plain page: top-anchored logo, native fields, one button, quiet links.
  // NaviCare keeps its card layout.
  const calm = isSafetyVariant();
  const Form = calm ? View : Card;
  const scrollRef = useRef<ScrollViewInstance>(null);
  const [kbHeight, setKbHeight] = useState(0);
  useEffect(() => {
    if (!calm || Platform.OS !== 'android') return;
    const show = Keyboard.addListener('keyboardDidShow', e => {
      const kbTop = Dimensions.get('screen').height - e.endCoordinates.height - insets.bottom;
      setKbHeight(Math.max(0, Math.round(Dimensions.get('window').height - kbTop)));
      requestAnimationFrame(() => scrollRef.current?.scrollToEnd({ animated: true }));
    });
    const hide = Keyboard.addListener('keyboardDidHide', () => {
      setKbHeight(0);
    });
    return () => { show.remove(); hide.remove(); };
  }, [calm, insets.bottom]);

  const submit = async () => {
    if (submitting.current) return;
    setSubmitted(true);
    if (!username.trim() || !password) {
      (!username.trim() ? userRef : pwRef).current?.focus();
      return;
    }
    submitting.current = true;
    setBusy(true);
    setError(null);
    setServerRecovery(false);
    try {
      await signIn(calm ? defaultServer() : server.trim() || defaultServer(), username, password);
    } catch (e) {
      setServerRecovery(!isApiError(e) || e.kind !== 'auth');
      // checkServer() problems come back as http errors without a status.
      if (isApiError(e) && e.status === null && (e.message === 'https_only' || e.message === 'bad_server')) {
        setError(t(e.message));
      } else {
        setError(errorMessage(t, e));
      }
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  };

  return (
    <KeyboardAvoidingView className="flex-1 bg-bg" behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView
        ref={scrollRef}
        contentContainerClassName={calm ? 'w-full max-w-[420px] gap-6 self-center px-6' : 'w-full max-w-[560px] gap-4 self-center px-4'}
        contentContainerStyle={{
          paddingTop: insets.top + (calm ? 64 : 16),
          paddingBottom: insets.bottom + 28 + kbHeight,
          ...(calm ? { flexGrow: 1 } : null),
        }}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        {calm ? (
          <View style={styles.brandBlock}>
            <Logo size={64} />
            <Txt muted style={{ textAlign: 'center', fontSize: 14 }}>{t('signin_intro')}</Txt>
          </View>
        ) : (
          <>
            <View className="flex-row items-center justify-between gap-3">
              <Logo size={48} wordmark={false} horizontal />
              <LangSwitch />
            </View>
            <View className="mt-3 gap-2">
              <Txt variant="h1" accessibilityRole="header">
                {t('welcome')}
              </Txt>
              <Txt muted>{t('signin_intro')}</Txt>
            </View>
          </>
        )}

        <Form className="gap-4">
          <NativeInput
            inputRef={userRef}
            label={t('username')}
            value={username}
            onChangeText={setUsername}
            editable={!busy}
            error={submitted && !username.trim() ? t('username_required') : undefined}
            autoCapitalize="none"
            autoCorrect={false}
            autoComplete="username"
            textContentType="username"
            returnKeyType="next"
            onSubmitEditing={() => pwRef.current?.focus()}
            testID="username"
          />
          <NativeInput
            inputRef={pwRef}
            label={t('password')}
            value={password}
            onChangeText={setPassword}
            editable={!busy}
            error={submitted && !password ? t('password_required') : undefined}
            secureTextEntry={!showPw}
            autoCapitalize="none"
            autoCorrect={false}
            autoComplete="current-password"
            textContentType="password"
            returnKeyType="go"
            onSubmitEditing={submit}
            testID="password"
            right={
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={showPw ? t('hide_pw') : t('show_pw')}
                hitSlop={8}
                onPress={() => { if (!busy) setShowPw(v => !v); }}
                style={styles.eyeBtn}
                className="active:opacity-70"
              >
                <Icon name={showPw ? 'eye-off-outline' : 'eye-outline'} size={20} color={c.text2} />
              </Pressable>
            }
          />
          {error ? <Banner tone="bad" text={error} /> : null}
          {!calm && serverRecovery && !advanced ? <Button small variant="ghost" label={t('signin_change_server')} onPress={() => setAdvanced(true)} /> : null}
          <Button label={busy ? t('signing_in') : t('signin')} variant="primary" busy={busy} onPress={submit} testID="submit" />
          {!calm ? (
            <Pressable
              disabled={busy}
              accessibilityRole="button"
              accessibilityState={{ expanded: advanced, disabled: busy }}
              accessibilityLabel={t('signin_server_settings')}
              onPress={() => setAdvanced(v => !v)}
              className="min-h-touch flex-row items-center gap-3"
            >
              <Txt variant="caption" className="flex-1" weight="semibold">{t('signin_server_settings')}</Txt>
              <Icon name={advanced ? 'chevron-up' : 'chevron-down'} />
            </Pressable>
          ) : null}
          {!calm && advanced ? <Field
            label={t('server')}
            placeholder={t('navicare_server')}
            value={server}
            onChangeText={setServer}
            editable={!busy}
            autoCapitalize="none"
            autoCorrect={false}
            keyboardType="url"
            textContentType="URL"
            returnKeyType="next"
            onSubmitEditing={() => userRef.current?.focus()}
            testID="server"
          /> : null}
        </Form>
        {!calm ? <Txt variant="caption" muted>{t('signin_account_help')}</Txt> : null}

        <View className={calm ? 'gap-2' : 'mt-2 gap-2'} style={calm ? styles.demoBlock : undefined}>
          <Button label={t('try_demo')} variant="ghost" onPress={startDemo} disabled={busy} testID="demo" />
          <Txt muted className="text-center text-[13px]">
            {t('demo_note')}
          </Txt>
        </View>
      </ScrollView>
      {calm ? (
        <View style={{ position: 'absolute', top: insets.top + 8, right: 16 }}>
          <LangSwitch />
        </View>
      ) : null}
    </KeyboardAvoidingView>
  );
}

function NativeInput({
  inputRef,
  label,
  error,
  right,
  ...rest
}: TextInputProps & {
  inputRef?: React.RefObject<TextInputInstance | null>;
  label: string;
  error?: string;
  right?: React.ReactNode;
}) {
  const { c } = useTheme();
  const [focused, setFocused] = useState(false);
  return (
    <View style={styles.fieldWrap}>
      <Txt variant="caption" weight="semibold" style={{ color: error ? c.sosText : focused ? c.accent : c.text2, fontSize: 13 }}>
        {label}
      </Txt>
      <View
        style={[
          styles.inputBox,
          {
            backgroundColor: c.surface,
            borderColor: error ? c.sosFill : focused ? c.accent : c.borderStrong,
            borderWidth: focused || error ? 1.5 : 1,
          },
        ]}
      >
        <TextInput
          ref={inputRef}
          placeholderTextColor={c.text2}
          selectionColor={c.accent}
          onFocus={e => { setFocused(true); rest.onFocus?.(e); }}
          onBlur={e => { setFocused(false); rest.onBlur?.(e); }}
          {...rest}
          style={[styles.input, { color: c.title }]}
        />
        {right}
      </View>
      {error ? <Txt variant="caption" style={{ color: c.sosText, fontSize: 12 }}>{error}</Txt> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  brandBlock: { alignItems: 'center', gap: 12, marginBottom: 8 },
  fieldWrap: { gap: 6 },
  inputBox: {
    minHeight: 50,
    borderRadius: 14,
    borderCurve: 'continuous',
    flexDirection: 'row',
    alignItems: 'center',
    paddingLeft: 14,
    paddingRight: 6,
  },
  input: {
    flex: 1,
    fontSize: 16,
    paddingVertical: 12,
  },
  eyeBtn: {
    width: 40,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
  },
  demoBlock: { marginTop: 'auto', paddingTop: 12 },
});
