import { Redirect } from 'expo-router';

import AppTabs from '@/components/AppTabs';
import { isSmartVariant } from '@/config/variant';
import { PREF, prefsStore } from '@/storage/kv';

/** Both tab implementations share the same routes and first-sign-in setup gate. */
export default function TabsLayout() {
  // NaviCare Smart has no tabs: its hub is the first screen.
  if (isSmartVariant()) return <Redirect href="/smart" />;
  if (prefsStore().getString(PREF.onboarded) !== '1') return <Redirect href="/onboarding" />;
  return <AppTabs />;
}
