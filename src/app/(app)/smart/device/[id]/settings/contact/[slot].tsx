import { useLocalSearchParams } from 'expo-router';
import { useTranslation } from 'react-i18next';

import { ContactEdit } from '@/smart/screens2';

export default function SmartContact() {
  const { id, slot } = useLocalSearchParams<{ id: string; slot: string }>();
  const { t } = useTranslation();
  return <ContactEdit id={id} slot={Number(slot)} title={t('sm_edit_contact')} />;
}
