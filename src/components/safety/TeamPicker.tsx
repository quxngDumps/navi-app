// Navi Safety team picker: a chip showing the team in view and a sheet to change it. The chip carries a red dot while
// someone in another team needs the supervisor, and a red row says so in words.
import { BottomSheetScrollView } from '@gorhom/bottom-sheet';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AnimatedSheetModal } from '@/components/AnimatedSheet';
import type { TeamScope } from '@/hooks/useTeamScope';
import { useTheme } from '@/theme';

import { Txt } from '../ui';
import { PhIcon } from './PhIcon';

/** Chip for the top of a list screen. Renders nothing for someone with one team. */
export function TeamChip({ scope, fill = false }: { scope: TeamScope; fill?: boolean }) {
  const { t } = useTranslation();
  const { c } = useTheme();
  const [open, setOpen] = useState(false);
  if (!scope.canPick) return null;
  const label = scope.team ? scope.team.name : t('team_all');
  const alarm = scope.elsewhere.length > 0;
  return (
    <>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${t('team_pick_title')}: ${label}${alarm ? `, ${t('team_elsewhere', { n: scope.elsewhere.length, team: scope.elsewhereTeams.map(x => x.name).join(', ') })}` : ''}`}
        hitSlop={{ top: 6, bottom: 6, left: 4, right: 4 }}
        onPress={() => setOpen(true)}
        style={[
          styles.chip,
          fill && styles.chipFill,
          {
            backgroundColor: scope.team ? c.accentWeak : c.surface,
            borderColor: alarm ? c.sosBorder : c.border,
          },
        ]}
        className="active:opacity-70"
      >
        <PhIcon name="users" size={14} color={c.title} />
        <Txt variant="caption" weight="semibold" numberOfLines={1} style={[styles.chipText, { color: c.title }]}>{label}</Txt>
        {alarm ? <View style={[styles.dot, { backgroundColor: c.sosFill }]} /> : null}
        <PhIcon name="expand" size={13} color={c.text2} />
      </Pressable>
      <TeamSheet scope={scope} visible={open} onClose={() => setOpen(false)} />
    </>
  );
}

/** The red row that keeps another team's unaccepted incident in view. Tapping it switches to that team. */
export function ElsewhereRow({ scope }: { scope: TeamScope }) {
  const { t } = useTranslation();
  const { c } = useTheme();
  if (!scope.elsewhere.length) return null;
  const names = scope.elsewhereTeams.map(x => x.name).join(', ');
  const text = t('team_elsewhere', { n: scope.elsewhere.length, team: names });
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLiveRegion="polite"
      accessibilityLabel={text}
      onPress={() => scope.select(scope.elsewhereTeams.length === 1 ? scope.elsewhereTeams[0]!.id : null)}
      style={[styles.elsewhere, { backgroundColor: c.sosWeak }]}
      className="active:opacity-70"
    >
      <PhIcon name="siren" size={20} color={c.sosText} />
      <Txt weight="semibold" style={{ color: c.sosText, flex: 1 }}>{text}</Txt>
      <PhIcon name="next" size={18} color={c.sosText} />
    </Pressable>
  );
}

function TeamSheet({ scope, visible, onClose }: { scope: TeamScope; visible: boolean; onClose: () => void }) {
  const { t } = useTranslation();
  const { c } = useTheme();
  const insets = useSafeAreaInsets();
  const total = scope.teams.reduce((n, x) => n + x.people, 0);
  const rows: { id: number | null; name: string; people: number; needs: number }[] = [
    { id: null, name: t('team_all'), people: total, needs: scope.needsTotal },
    ...scope.teams,
  ];
  return (
    <AnimatedSheetModal
      visible={visible}
      onClose={onClose}
      dismissLabel={t('cancel')}
      scrollable
    >
      <BottomSheetScrollView contentContainerStyle={[styles.sheet, { backgroundColor: c.surface, paddingBottom: insets.bottom + 16 }]}>
      <Txt variant="h3" accessibilityRole="header" style={styles.title}>{t('team_pick_title')}</Txt>
      {rows.map(r => {
        const on = (scope.teamId ?? null) === r.id;
        return (
          <Pressable
            key={String(r.id)}
            accessibilityRole="radio"
            accessibilityState={{ checked: on }}
            accessibilityLabel={`${r.name}, ${t('team_people', { n: r.people })}${r.needs ? `, ${t('team_needs', { n: r.needs })}` : ''}`}
            onPress={() => { scope.select(r.id); onClose(); }}
            style={[styles.row, on ? { backgroundColor: c.accentWeak } : null]}
            className="active:opacity-70"
          >
            <View style={styles.flex}>
              <Txt weight="semibold" style={{ color: c.title }}>{r.name}</Txt>
              <Txt variant="caption" style={{ color: c.text2 }}>{t('team_people', { n: r.people })}</Txt>
            </View>
            {r.needs ? (
              <View style={[styles.tag, { backgroundColor: c.sosWeak }]}>
                <Txt variant="caption" weight="semibold" style={{ color: c.sosText }}>{t('team_needs', { n: r.needs })}</Txt>
              </View>
            ) : null}
            {on ? <PhIcon name="check" size={20} color={c.title} /> : null}
          </Pressable>
        );
      })}
      <Txt variant="caption" style={[styles.note, { color: c.text2 }]}>{t('team_note')}</Txt>
      </BottomSheetScrollView>
    </AnimatedSheetModal>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  chip: {
    alignSelf: 'flex-start',
    minHeight: 36,
    maxWidth: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    borderRadius: 10,
    borderCurve: 'continuous',
  },
  // Shares a row equally with its neighbours (the Team map's top row), as tall as they are.
  // Beside the search field: as wide as its label (up to under half the row), so "All teams" is not cut.
  chipFill: { flexShrink: 1, minWidth: 0, maxWidth: '46%', alignSelf: 'auto', minHeight: 44, justifyContent: 'center', borderRadius: 12 },
  chipText: { fontSize: 12.5, lineHeight: 16, flexShrink: 1 },
  dot: { width: 8, height: 8, borderRadius: 4 },
  elsewhere: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 14,
    borderCurve: 'continuous',
  },
  sheet: { paddingHorizontal: 16, paddingTop: 4, borderTopLeftRadius: 24, borderTopRightRadius: 24, borderCurve: 'continuous', gap: 4 },
  title: { paddingVertical: 8 },
  row: { minHeight: 60, flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 12, borderRadius: 16, borderCurve: 'continuous' },
  tag: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 99 },
  note: { paddingHorizontal: 12, paddingTop: 8 },
});
