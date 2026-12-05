import { useQueryClient } from '@tanstack/react-query';
import { type ReactNode, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Alert, Pressable, StyleSheet, View } from 'react-native';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';
import Animated, {
  cancelAnimation,
  ReduceMotion,
  type SharedValue,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { useTranslation } from 'react-i18next';

import { sendAndConfirm, sendAndConfirmEview } from '@/commands/flows';
import { getJob, getJobGeneration, jobKey, runJob, useJob } from '@/commands/jobs';
import { stage, useStagedItem } from '@/commands/staged';
import { commandErrorText } from '@/commands/useCommand';
import { isSafetyVariant } from '@/config/variant';
import { invalidateWatch } from '@/hooks/queries';
import { applyContactOrder, closeGaps, contactOrder, type EmergencyContact } from '@/lib/contactOrder';
import { cleanPhone, isPhone } from '@/lib/watchSettings';
import { hapticImpact, hapticSelection } from '@/platform/haptics';
import { useApi } from '@/session/session';
import { setContactLabels, useProfiles } from '@/state/profiles';
import { useTheme } from '@/theme';
import { EASE_IN_OUT, EASE_OUT, useReducedMotion } from '@/theme/motion';

import { ItemEditSheet } from './ItemEditSheet';
import { Empty, GroupCard, Icon, Row, StatusLine, SwitchRow } from './parts';
import { PhIcon } from './safety/PhIcon';
import { toast } from './Toast';
import { Button, Field, Txt } from './ui';

type RowMetric = { top: number; height: number };
type RowAnimator = {
  animateSwap: (deltaY: number, isMoved: boolean) => void;
  triggerFlash: () => void;
};

/** Build stable React keys without mutating EmergencyContact objects stored in the staged draft. */
function keyedContacts(items: EmergencyContact[]): { contact: EmergencyContact; rowKey: string }[] {
  const seen = new Map<string, number>();
  return items.map(contact => {
    const occ = seen.get(contact.number) ?? 0;
    seen.set(contact.number, occ + 1);
    return { contact, rowKey: `${contact.number}#${occ}` };
  });
}

/** Discrete slot preview shown in each rank badge while dragging across sibling rows. */
function previewSlotFor(items: EmergencyContact[], index: number, preview: { from: number; to: number } | null): number {
  const slots = items.map(c => c.slot).sort((a, b) => a - b);
  if (!preview || preview.from === preview.to) return items[index]?.slot ?? index + 1;
  const { from, to } = preview;
  if (index === from) return slots[to] ?? to + 1;
  if (from < to && index > from && index <= to) return slots[index - 1] ?? index;
  if (from > to && index >= to && index < from) return slots[index + 1] ?? index + 2;
  return items[index]?.slot ?? index + 1;
}

function rubberband(offset: number, limit: number): number {
  'worklet';
  const sign = offset < 0 ? -1 : 1;
  return sign * (1 - 1 / ((Math.abs(offset) * 0.55) / Math.max(limit, 1) + 1)) * limit;
}

function clampDragY(rawY: number, from: number, metrics: RowMetric[]): number {
  'worklet';
  const origin = metrics[from];
  const first = metrics[0];
  const last = metrics[metrics.length - 1];
  if (!origin || !first || !last) return rawY;
  const minY = first.top - origin.top;
  const maxY = last.top + last.height - (origin.top + origin.height);
  if (rawY < minY) return minY + rubberband(rawY - minY, 24);
  if (rawY > maxY) return maxY + rubberband(rawY - maxY, 24);
  return rawY;
}

function computeTargetIndex(centerY: number, from: number, metrics: RowMetric[]): number {
  'worklet';
  if (!metrics.length) return from;
  let target = from;
  let nearest = Infinity;
  for (let i = 0; i < metrics.length; i++) {
    const m = metrics[i];
    if (!m) continue;
    const delta = Math.abs(centerY - (m.top + m.height / 2));
    if (delta < nearest) {
      target = i;
      nearest = delta;
    }
  }
  return target;
}

function dropOffsetFor(from: number, to: number, metrics: RowMetric[]): number {
  'worklet';
  const origin = metrics[from];
  const dest = metrics[to];
  if (from === to || !origin || !dest) return 0;
  if (to < from) return dest.top - origin.top;
  return dest.top + dest.height - (origin.top + origin.height);
}

export function EmergencyContacts({ id, family, contacts, ready = true, queuedSlots = [] }: { id: string; family: 'reachfar' | 'eview'; contacts: (Omit<EmergencyContact, 'label'> & { name?: string })[]; ready?: boolean; queuedSlots?: number[] }) {
  const { t } = useTranslation();
  const { c } = useTheme();
  const api = useApi();
  const qc = useQueryClient();
  const profiles = useProfiles();
  const generation = getJobGeneration();
  const labels = profiles.labels?.[id]?.contacts;
  const reported = contacts.filter(c => c.number).sort((a, b) => a.slot - b.slot);
  const signature = JSON.stringify(reported);
  const [confirmed, setConfirmed] = useState<{ source: string; contacts: (Omit<EmergencyContact, 'label'> & { name?: string })[] } | null>(null);
  const shown = confirmed?.source === signature ? confirmed.contacts : reported;
  // A name the device holds wins over the label typed in the app.
  // A device that reports names itself (EV05 family) keeps them: the name is sent with set_contact, never to /api/contact_name.
  const namesOnDevice = contacts.some(c => !!c.name);
  const baseItems = shown.filter(c => c.number).map(({ name, ...c }) => ({ ...c, label: name || (labels?.[c.slot]?.number === c.number ? labels[c.slot]!.label : '') }));
  // Navi Safety: add, edit, remove and reorder wait for the Lưu bar. The list shown is the draft; Lưu sends only what differs.
  const stageable = isSafetyVariant() && family === 'eview';
  const draftKey = jobKey(id, 'contacts:draft');
  const draft = useStagedItem(draftKey)?.value as EmergencyContact[] | undefined;
  const items = stageable && draft ? draft : baseItems;
  const itemsSignature = JSON.stringify(items);
  const keyed = useMemo(() => keyedContacts(JSON.parse(itemsSignature) as EmergencyContact[]), [itemsSignature]);
  const orderSignature = keyed.map(x => x.rowKey).join('|');

  const [edit, setEdit] = useState<EmergencyContact | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [dragPreview, setDragPreview] = useState<{ from: number; to: number } | null>(null);
  const key = jobKey(id, 'emergency-contacts');
  const job = useJob(key);
  const busy = job?.state === 'running' || queuedSlots.length > 0;
  const max = family === 'eview' ? 10 : 3;
  const free = Array.from({ length: max }, (_, i) => i + 1).find(slot => !items.some(c => c.slot === slot));

  // List-level UI-thread drag shared values; sibling rows displace smoothly without touching JS per frame.
  const metricsSV = useSharedValue<RowMetric[]>([]);
  const activeIndexSV = useSharedValue(-1);
  const targetIndexSV = useSharedValue(-1);
  const dragYSV = useSharedValue(0);
  const dragLiftSV = useSharedValue(0);

  const heightsRef = useRef(new Map<string, number>());
  const metricsRef = useRef<RowMetric[]>([]);
  const prevTopsRef = useRef(new Map<string, number>());
  const rowAnimatorsRef = useRef(new Map<string, RowAnimator>());
  const movedIntentRef = useRef<string | null>(null);
  const pendingDragCommitRef = useRef<{ movedKey: string } | null>(null);

  const registerAnimator = useCallback((rowKey: string, animator: RowAnimator | null) => {
    if (animator) rowAnimatorsRef.current.set(rowKey, animator);
    else rowAnimatorsRef.current.delete(rowKey);
  }, []);

  const onMeasure = useCallback((rowKey: string, index: number, layout: RowMetric) => {
    heightsRef.current.set(rowKey, layout.height);
    const prev = metricsRef.current[index];
    if (!prev || Math.abs(prev.top - layout.top) > 0.5 || Math.abs(prev.height - layout.height) > 0.5) {
      metricsRef.current[index] = layout;
      metricsSV.set([...metricsRef.current]);
    }
    if (activeIndexSV.get() === -1) prevTopsRef.current.set(rowKey, layout.top);
  }, [activeIndexSV, metricsSV]);

  // Synchronous FLIP calculation right after React commits a new contact order: animate each row from its old slot Y.
  useLayoutEffect(() => {
    if (metricsRef.current.length !== keyed.length) {
      metricsRef.current = metricsRef.current.slice(0, keyed.length);
      metricsSV.set([...metricsRef.current]);
    }
    const sampleHeight = heightsRef.current.values().next().value ?? 76;
    const nextTops = new Map<string, number>();
    let cursor = 0;
    for (const { rowKey } of keyed) {
      nextTops.set(rowKey, cursor);
      cursor += heightsRef.current.get(rowKey) ?? sampleHeight;
    }

    const dragCommit = pendingDragCommitRef.current;
    if (dragCommit) {
      pendingDragCommitRef.current = null;
      activeIndexSV.set(-1);
      targetIndexSV.set(-1);
      dragYSV.set(0);
      dragLiftSV.set(0);
      rowAnimatorsRef.current.get(dragCommit.movedKey)?.triggerFlash();
      prevTopsRef.current = nextTops;
      return;
    }

    const movedKey = movedIntentRef.current;
    movedIntentRef.current = null;
    for (const { rowKey } of keyed) {
      const prevTop = prevTopsRef.current.get(rowKey);
      const nextTop = nextTops.get(rowKey);
      if (prevTop !== undefined && nextTop !== undefined && Math.abs(prevTop - nextTop) > 0.5) {
        rowAnimatorsRef.current.get(rowKey)?.animateSwap(prevTop - nextTop, rowKey === movedKey);
      }
    }
    prevTopsRef.current = nextTops;
  }, [orderSignature, keyed, activeIndexSV, targetIndexSV, dragYSV, dragLiftSV, metricsSV]);

  const refresh = () => invalidateWatch(qc, id);
  const write = (contact: EmergencyContact) => generation !== getJobGeneration() ? Promise.reject(new Error('superseded')) : runJob(jobKey(id, `contact:${contact.slot}`), () => contact.number
    ? sendAndConfirmEview(api, id, 'set_contact', { slot: contact.slot, number: contact.number, sms: contact.sms, call: contact.call, ...(namesOnDevice ? { name: contact.label.trim().slice(0, 40) } : {}) })
    : sendAndConfirmEview(api, id, 'clear_contact', { slot: contact.slot }), { onDone: () => { void refresh(); }, retainResults: ['wait', 'queued'] });
  const sendReachFar = (after: EmergencyContact[]) => {
    const numbers = [1, 2, 3].map(slot => after.find(c => c.slot === slot)?.number ?? '');
    return sendAndConfirm(api, id, 'sos', { n1: numbers[0]!, n2: numbers[1]!, n3: numbers[2]! });
  };
  const stageContacts = (after: EmergencyContact[]) => {
    const wanted = closeGaps(after);
    stage({
      key: draftKey,
      device: id,
      value: wanted,
      original: baseItems,
      run: async () => {
        // Slots that were filled and are no longer in the draft are cleared.
        const cleared = baseItems.filter(c => !wanted.some(w => w.slot === c.slot)).map(c => ({ ...c, number: '', label: '' }));
        const result = await applyContactOrder(baseItems, [...wanted, ...cleared], contact => write(contact));
        if (generation !== getJobGeneration()) return 'superseded';
        await refresh();
        if (result.state === 'partial') {
          toast(t(result.restored ? 'contacts_restored' : 'contacts_partial'), true);
          throw new Error('partial');
        }
        setContactLabels(id, wanted);
        if (result.state === 'ok') setConfirmed({ source: signature, contacts: wanted });
        return result.state;
      },
    });
  };
  const save = async (next: EmergencyContact, removing = false) => {
    if (getJob(key)?.state === 'running') return;
    const number = cleanPhone(next.number);
    if ((!number && !removing) || number && !isPhone(number)) { setError(t('phone_err')); return; }
    if (number && family === 'eview' && !next.sms && !next.call) { setError(t('ct_need_one')); return; }
    const contact = { ...next, number };
    // Removing the first number moves the rest up, so the first slot is never empty while a later one is filled.
    const after = closeGaps([...items.filter(c => c.slot !== contact.slot), contact]);
    if (stageable) { stageContacts(after); setEdit(null); setError(null); return; }
    const cleared = family === 'eview' ? items.filter(c => !after.some(a => a.slot === c.slot)).map(c => ({ ...c, number: '', label: '' })) : [];
    const changed = [...after, ...cleared].filter(c => JSON.stringify(items.find(i => i.slot === c.slot)) !== JSON.stringify(c));
    try {
      const result = await runJob(key, async () => {
        try {
          if (family !== 'eview') return await sendReachFar(after);
          if (changed.length <= 1) return await write(contact);
          // Others moved up: write them one after another, with the restore the reorder uses.
          const moved = await applyContactOrder(items, [...after, ...cleared], c => write(c));
          if (moved.state === 'partial') { toast(t(moved.restored ? 'contacts_restored' : 'contacts_partial'), true); throw new Error('partial'); }
          return moved.state;
        }
        finally { await refresh(); }
      }, { retainResults: ['wait', 'queued'] });
      if (generation !== getJobGeneration()) return;
      if (result === 'ok') setConfirmed({ source: signature, contacts: after });
      if (result === 'ok' || result === 'queued') setContactLabels(id, after);
      setEdit(null); setError(null);
    } catch (e) { if (generation !== getJobGeneration()) return; const message = commandErrorText(t, e); if (edit) setError(message); else toast(message, true); }
  };
  const reorder = async (from: number, to: number) => {
    if (busy || !ready || to < 0 || to >= items.length || from === to || getJob(key)?.state === 'running') return;
    const after = contactOrder(items, from, to);
    if (stageable) { stageContacts(after); return; }
    try {
      await runJob(key, async () => {
        if (family === 'reachfar') {
          const result = await sendReachFar(after);
          if (generation !== getJobGeneration()) return 'superseded';
          if (result === 'ok') { setContactLabels(id, after); setConfirmed({ source: signature, contacts: after }); }
          await refresh();
          return result;
        }
        const result = await applyContactOrder(items, after, contact => write(contact));
        if (generation !== getJobGeneration()) return 'superseded';
        if (result.state === 'partial') {
          toast(t(result.restored ? 'contacts_restored' : 'contacts_partial'), true);
          if (!result.restored) setConfirmed(null);
        } else { setContactLabels(id, after); if (result.state === 'ok') setConfirmed({ source: signature, contacts: after }); }
        await refresh();
        return result.restored ? 'restored' : result.state;
      }, { onDone: () => { void refresh(); }, retainResults: ['wait', 'queued', 'partial'] });
    } catch (e) { if (generation === getJobGeneration()) toast(commandErrorText(t, e), true); }
  };

  const handleMove = (index: number, delta: number) => {
    const target = Math.max(0, Math.min(items.length - 1, index + delta));
    if (target === index || busy || !ready || getJob(key)?.state === 'running') return;
    hapticSelection();
    movedIntentRef.current = keyed[index]?.rowKey ?? null;
    void reorder(index, target);
  };

  const onDragStart = (from: number) => {
    hapticImpact('light');
    setDragPreview({ from, to: from });
  };

  const onDragTarget = (from: number, to: number) => {
    hapticSelection();
    setDragPreview({ from, to });
  };

  const onDragEnd = (from: number, to: number) => {
    setDragPreview(null);
    const canReorder = from !== to && !busy && ready && to >= 0 && to < items.length && getJob(key)?.state !== 'running';
    if (canReorder) hapticImpact('light');
    if (canReorder && stageable) {
      pendingDragCommitRef.current = { movedKey: keyed[from]?.rowKey ?? '' };
      void reorder(from, to);
      return;
    }
    activeIndexSV.set(-1);
    targetIndexSV.set(-1);
    dragYSV.set(0);
    dragLiftSV.set(0);
    if (canReorder) {
      movedIntentRef.current = keyed[from]?.rowKey ?? null;
      void reorder(from, to);
    }
  };

  const remove = (contact: EmergencyContact) => Alert.alert(t('del'), t('ct_del_confirm', { number: contact.number }), [
    { text: t('cancel'), style: 'cancel' }, { text: t('del'), style: 'destructive', onPress: () => void save({ ...contact, number: '', label: '' }, true) },
  ]);
  const safety = isSafetyVariant();
  return <GroupCard title={safety ? undefined : t('sos')} note={safety ? undefined : t('contact_order_note')}>
    {!ready ? <Row first><Txt muted>{t('unknown')}</Txt></Row> : null}
    {!items.length ? <Empty text={t('book_empty')} /> : null}
    {keyed.length > 0 ? (
      <View style={ctStyles.listWrap}>
        {keyed.map(({ contact, rowKey }, index) => (
          <ContactRow
            key={rowKey}
            rowKey={rowKey}
            contact={contact}
            displaySlot={previewSlotFor(items, index, dragPreview)}
            isBeingDragged={dragPreview?.from === index}
            index={index}
            itemCount={keyed.length}
            id={id}
            family={family}
            first={index === 0}
            disabled={busy || !ready}
            queued={queuedSlots.includes(contact.slot)}
            canUp={index > 0}
            canDown={index < items.length - 1}
            metricsSV={metricsSV}
            activeIndexSV={activeIndexSV}
            targetIndexSV={targetIndexSV}
            dragYSV={dragYSV}
            dragLiftSV={dragLiftSV}
            registerAnimator={registerAnimator}
            onMeasure={layout => onMeasure(rowKey, index, layout)}
            onDragStart={onDragStart}
            onDragTarget={onDragTarget}
            onDragEnd={onDragEnd}
            onEdit={() => { setError(null); setEdit(contact); }}
            onRemove={() => remove(contact)}
            onMove={delta => handleMove(index, delta)}
          />
        ))}
      </View>
    ) : null}
    {safety ? (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t('ct_add')}
        disabled={busy || !ready || free === undefined}
        onPress={() => { if (free) { setError(null); setEdit({ slot: free, number: '', label: '', sms: true, call: true }); } }}
        // Static style: NativeWind drops a style callback on Pressable, which left this button unstyled.
        className="active:opacity-80"
        style={[
          ctStyles.addFooter,
          { borderTopColor: c.surface2, backgroundColor: c.surface, opacity: busy || !ready || free === undefined ? 0.5 : 1 },
        ]}
      >
        <PhIcon name="plus" size={16} color={c.title} />
        <Txt weight="semibold" style={{ color: c.title, fontSize: 14 }}>
          {t('ct_add')}
        </Txt>
      </Pressable>
    ) : (
      <Row><Button small label={t('ct_add')} icon={<Icon name="plus" size={16} color={c.accent} />} disabled={busy || !ready || free === undefined} onPress={() => { if (free) { setError(null); setEdit({ slot: free, number: '', label: '', sms: true, call: true }); } }} /></Row>
    )}
    {stageable && draft ? <Row><StatusLine text={t('setting_staged')} tone="busy" /></Row> : null}
    {job ? <Row><StatusLine text={job.state === 'running' ? t('setting_pending') : job.state === 'error' ? t('setting_failed') : job.result === 'ok' ? t('saved') : job.result === 'restored' ? t('contacts_restored') : job.result === 'partial' ? t('contacts_partial') : job.result === 'queued' ? t('ev_queued') : t('not_confirmed')} tone={job.state === 'running' ? 'busy' : job.state === 'done' && job.result === 'ok' ? 'ok' : 'warn'} /></Row> : null}
    {edit ? <ItemEditSheet title={t('ct_slot', { n: edit.slot })} busy={job?.state === 'running'} error={error} onClose={() => setEdit(null)} onSave={() => void save(edit)}>
      <Field label={t('contact_label')} editable={job?.state !== 'running'} value={edit.label} onChangeText={label => setEdit({ ...edit, label })} maxLength={namesOnDevice ? 40 : 60} />
      <Txt variant="caption" muted>{t('phone_local_label')}</Txt>
      <Field label={t('phone')} editable={job?.state !== 'running'} value={edit.number} onChangeText={number => setEdit({ ...edit, number })} keyboardType="phone-pad" maxLength={20} />
      {family === 'eview' ? <><SwitchRow first icon="phone" label={t('ct_call')} value={edit.call} disabled={job?.state === 'running'} onChange={call => setEdit({ ...edit, call })} /><SwitchRow icon="message-text-outline" label={t('ct_sms')} value={edit.sms} disabled={job?.state === 'running'} onChange={sms => setEdit({ ...edit, sms })} /></> : null}
    </ItemEditSheet> : null}
  </GroupCard>;
}

/** Priority rank badge whose digit rolls directionally in sync with the contact's upward/downward move. */
function AnimatedRankBadge({ rank, active, safety }: { rank: number; active: boolean; safety: boolean }) {
  const { c } = useTheme();
  const reduced = useReducedMotion();
  const digitY = useSharedValue(0);
  const digitOpacity = useSharedValue(1);
  const badgeScale = useSharedValue(1);
  const prevRankRef = useRef(rank);

  useEffect(() => {
    const prev = prevRankRef.current;
    if (rank === prev) return;
    const dir = rank < prev ? -1 : 1;
    prevRankRef.current = rank;
    cancelAnimation(digitY);
    cancelAnimation(digitOpacity);
    cancelAnimation(badgeScale);
    if (reduced) {
      digitY.set(0);
      badgeScale.set(1);
      digitOpacity.set(0.35);
      digitOpacity.set(withTiming(1, { duration: 140, easing: EASE_OUT }));
      return;
    }
    digitY.set(-dir * 11);
    digitY.set(withTiming(0, { duration: 190, easing: EASE_OUT }));
    digitOpacity.set(0.15);
    digitOpacity.set(withTiming(1, { duration: 160, easing: EASE_OUT }));
    badgeScale.set(withSequence(
      withTiming(1.15, { duration: 95, easing: EASE_OUT }),
      withTiming(1, { duration: 155, easing: EASE_OUT }),
    ));
  }, [rank, reduced, digitY, digitOpacity, badgeScale]);

  const badgeStyle = useAnimatedStyle(() => ({
    transform: [{ scale: badgeScale.get() }],
  }));
  const digitStyle = useAnimatedStyle(() => ({
    opacity: digitOpacity.get(),
    transform: [{ translateY: digitY.get() }],
  }));

  const boxStyle = safety
    ? [ctStyles.rankBox, { backgroundColor: active ? c.accent : c.accentWeak }]
    : [ctStyles.navRankCircle, { backgroundColor: active ? c.accent : c.accentWeak }];
  const textColor = active ? c.onAccent : safety ? c.title : c.accent;

  return (
    <Animated.View accessible={false} style={[boxStyle, badgeStyle]}>
      <Animated.View style={digitStyle}>
        <Txt variant="caption" weight="bold" style={{ color: textColor, fontVariant: ['tabular-nums'] }}>
          {rank}
        </Txt>
      </Animated.View>
    </Animated.View>
  );
}

/** Icon button with crisp press-in scale and full 48dp hit area via hitSlop. */
function ScaleIconButton({
  label,
  disabled,
  bg,
  onPress,
  reduced,
  children,
}: {
  label: string;
  disabled: boolean;
  bg: string;
  onPress: () => void;
  reduced: boolean;
  children: ReactNode;
}) {
  const scale = useSharedValue(1);
  const scaleStyle = useAnimatedStyle(() => ({ transform: [{ scale: scale.get() }] }));

  return (
    <Animated.View style={scaleStyle}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={label}
        disabled={disabled}
        hitSlop={4}
        pressRetentionOffset={12}
        onPressIn={() => {
          if (reduced || disabled) return;
          cancelAnimation(scale);
          scale.set(withTiming(0.92, { duration: 90, easing: EASE_OUT }));
        }}
        onPressOut={() => {
          cancelAnimation(scale);
          scale.set(withTiming(1, { duration: 140, easing: EASE_OUT }));
        }}
        onPress={onPress}
        className="active:opacity-85"
        style={[ctStyles.iconBtn, { backgroundColor: bg, opacity: disabled ? 0.35 : 1 }]}
      >
        {children}
      </Pressable>
    </Animated.View>
  );
}

function ContactRow({
  rowKey,
  contact,
  displaySlot,
  isBeingDragged,
  index,
  itemCount,
  id,
  family,
  first,
  disabled,
  queued,
  canUp,
  canDown,
  metricsSV,
  activeIndexSV,
  targetIndexSV,
  dragYSV,
  dragLiftSV,
  registerAnimator,
  onMeasure,
  onDragStart,
  onDragTarget,
  onDragEnd,
  onEdit,
  onRemove,
  onMove,
}: {
  rowKey: string;
  contact: EmergencyContact;
  displaySlot: number;
  isBeingDragged: boolean;
  index: number;
  itemCount: number;
  id: string;
  family: 'reachfar' | 'eview';
  first: boolean;
  disabled: boolean;
  queued: boolean;
  canUp: boolean;
  canDown: boolean;
  metricsSV: SharedValue<RowMetric[]>;
  activeIndexSV: SharedValue<number>;
  targetIndexSV: SharedValue<number>;
  dragYSV: SharedValue<number>;
  dragLiftSV: SharedValue<number>;
  registerAnimator: (rowKey: string, animator: RowAnimator | null) => void;
  onMeasure: (layout: RowMetric) => void;
  onDragStart: (from: number) => void;
  onDragTarget: (from: number, to: number) => void;
  onDragEnd: (from: number, to: number) => void;
  onEdit: () => void;
  onRemove: () => void;
  onMove: (delta: number) => void;
}) {
  const { t } = useTranslation();
  const { c } = useTheme();
  const safety = isSafetyVariant();
  const reduced = useReducedMotion();
  const swapY = useSharedValue(0);
  const swapLift = useSharedValue(0);
  const flashOpacity = useSharedValue(0);
  const job = useJob(jobKey(id, `contact:${contact.slot}`));

  useEffect(() => {
    registerAnimator(rowKey, {
      animateSwap: (deltaY, isMoved) => {
        if (isMoved) {
          cancelAnimation(flashOpacity);
          flashOpacity.set(
            withSequence(
              withTiming(0.85, { duration: 80, easing: EASE_OUT }),
              withTiming(0, { duration: 360, easing: EASE_OUT }),
            ),
          );
        }
        if (reduced) {
          swapY.set(0);
          swapLift.set(0);
          return;
        }
        const startY = swapY.get() + deltaY;
        cancelAnimation(swapY);
        swapY.set(startY);
        swapY.set(withSpring(0, { duration: 280, dampingRatio: 0.92, reduceMotion: ReduceMotion.System }));
        if (isMoved) {
          cancelAnimation(swapLift);
          swapLift.set(1);
          swapLift.set(withDelay(180, withTiming(0, { duration: 140, easing: EASE_OUT })));
        }
      },
      triggerFlash: () => {
        cancelAnimation(flashOpacity);
        flashOpacity.set(
          withSequence(
            withTiming(0.75, { duration: 70, easing: EASE_OUT }),
            withTiming(0, { duration: 300, easing: EASE_OUT }),
          ),
        );
      },
    });
    return () => registerAnimator(rowKey, null);
  }, [rowKey, reduced, registerAnimator, swapY, swapLift, flashOpacity]);

  const pan = usePanGesture({
    enabled: !disabled && itemCount > 1,
    activateAfterLongPress: 180,
    onActivate: () => {
      'worklet';
      if (activeIndexSV.get() !== -1) return;
      cancelAnimation(swapY);
      cancelAnimation(swapLift);
      swapY.set(0);
      swapLift.set(0);
      cancelAnimation(dragYSV);
      cancelAnimation(dragLiftSV);
      activeIndexSV.set(index);
      targetIndexSV.set(index);
      dragYSV.set(0);
      dragLiftSV.set(reduced ? 1 : withTiming(1, { duration: 150, easing: EASE_OUT }));
      scheduleOnRN(onDragStart, index);
    },
    onUpdate: e => {
      'worklet';
      if (activeIndexSV.get() !== index) return;
      const metrics = metricsSV.get();
      const clamped = clampDragY(e.translationY, index, metrics);
      dragYSV.set(clamped);
      const origin = metrics[index];
      if (!origin) return;
      const centerY = origin.top + origin.height / 2 + clamped;
      const nextTarget = computeTargetIndex(centerY, index, metrics);
      if (nextTarget !== targetIndexSV.get()) {
        targetIndexSV.set(nextTarget);
        scheduleOnRN(onDragTarget, index, nextTarget);
      }
    },
    onDeactivate: e => {
      'worklet';
      if (activeIndexSV.get() !== index) return;
      const from = index;
      const to = e.canceled ? from : targetIndexSV.get();
      if (e.canceled) targetIndexSV.set(from);
      const metrics = metricsSV.get();
      const destY = dropOffsetFor(from, to, metrics);
      cancelAnimation(dragLiftSV);
      dragLiftSV.set(reduced ? 0 : withTiming(0, { duration: 180, easing: EASE_OUT }));
      const settled = reduced || (Math.abs(dragYSV.get() - destY) < 0.5 && Math.abs(e.velocityY) < 10);
      if (settled) {
        dragYSV.set(destY);
        scheduleOnRN(onDragEnd, from, to);
        return;
      }
      dragYSV.set(
        withSpring(
          destY,
          { duration: 280, dampingRatio: 0.9, velocity: e.velocityY, reduceMotion: ReduceMotion.System },
          finished => {
            'worklet';
            if (finished) scheduleOnRN(onDragEnd, from, to);
          },
        ),
      );
    },
  });

  const rowStyle = useAnimatedStyle(() => {
    const active = activeIndexSV.get();
    const target = targetIndexSV.get();
    if (active === index) {
      return {
        zIndex: 20,
        transform: [
          { translateY: dragYSV.get() },
          { scale: reduced ? 1 : 1 + dragLiftSV.get() * 0.025 },
        ],
      };
    }
    if (active !== -1 && target !== -1) {
      const draggedHeight = metricsSV.get()[active]?.height ?? 0;
      let displace = 0;
      if (active < target && index > active && index <= target) displace = -draggedHeight;
      else if (active > target && index >= target && index < active) displace = draggedHeight;
      return {
        zIndex: 1,
        transform: [{ translateY: reduced ? displace : withTiming(displace, { duration: 180, easing: EASE_IN_OUT }) }],
      };
    }
    const lift = swapLift.get();
    return {
      zIndex: lift > 0.01 ? 8 : 1,
      transform: [
        { translateY: swapY.get() },
        { scale: reduced ? 1 : 1 + lift * 0.015 },
      ],
    };
  });

  const highlightStyle = useAnimatedStyle(() => {
    const dragGlow = activeIndexSV.get() === index ? dragLiftSV.get() * 0.9 : 0;
    return {
      opacity: Math.max(dragGlow, flashOpacity.get()),
    };
  });

  const handleA11yProps = {
    accessible: true,
    accessibilityRole: 'button' as const,
    accessibilityLabel: t('contact_reorder', { n: contact.slot }),
    accessibilityHint: t('contact_drag_hint'),
    accessibilityActions: [
      { name: 'increment', label: t('move_up') },
      { name: 'decrement', label: t('move_down') },
    ],
    onAccessibilityAction: (e: { nativeEvent: { actionName: string } }) => {
      if (disabled) return;
      if (e.nativeEvent.actionName === 'increment' && canUp) onMove(-1);
      if (e.nativeEvent.actionName === 'decrement' && canDown) onMove(1);
    },
  };

  if (safety) {
    return (
      <Animated.View
        style={[rowStyle, { backgroundColor: c.surface }]}
        onLayout={e => onMeasure({ top: e.nativeEvent.layout.y, height: e.nativeEvent.layout.height })}
      >
        <Animated.View
          pointerEvents="none"
          style={[
            StyleSheet.absoluteFill,
            { backgroundColor: c.accentWeak },
            highlightStyle,
          ]}
        />
        <View style={[ctStyles.row]}>
          <View style={ctStyles.rowTop}>
            <GestureDetector gesture={pan}>
              <View collapsable={false} style={ctStyles.dragHandle} {...handleA11yProps}>
                <AnimatedRankBadge rank={displaySlot} active={isBeingDragged} safety />
              </View>
            </GestureDetector>
            <Pressable
              disabled={disabled}
              onPress={onEdit}
              accessibilityRole="button"
              accessibilityLabel={t('contact_edit', { n: contact.slot })}
              className="active:opacity-75"
              style={ctStyles.mid}
            >
              <Txt weight="semibold" numberOfLines={1} style={{ color: c.title, fontSize: 14.5 }}>
                {contact.label || t('ct_slot', { n: contact.slot })}
              </Txt>
              <Txt variant="caption" muted numberOfLines={1} style={{ fontVariant: ['tabular-nums'], fontSize: 13 }}>
                {contact.number}
              </Txt>
              {family === 'eview' && (contact.call || contact.sms) ? (
                <View style={ctStyles.tags}>
                  {contact.call ? (
                    <View style={[ctStyles.tag, { backgroundColor: c.surface2 }]}>
                      <Txt variant="caption" weight="semibold" style={{ color: c.title, fontSize: 11, lineHeight: 14 }}>{t('dev_tag_call')}</Txt>
                    </View>
                  ) : null}
                  {contact.sms ? (
                    <View style={[ctStyles.tag, { backgroundColor: c.surface2 }]}>
                      <Txt variant="caption" weight="semibold" style={{ color: c.title, fontSize: 11, lineHeight: 14 }}>{t('dev_tag_sms')}</Txt>
                    </View>
                  ) : null}
                </View>
              ) : null}
            </Pressable>
            <View style={ctStyles.actions}>
              <ScaleIconButton label={t('move_up')} disabled={disabled || !canUp} bg={c.surface2} onPress={() => onMove(-1)} reduced={reduced}>
                <PhIcon name="collapse" size={14} color={c.title} />
              </ScaleIconButton>
              <ScaleIconButton label={t('move_down')} disabled={disabled || !canDown} bg={c.surface2} onPress={() => onMove(1)} reduced={reduced}>
                <PhIcon name="expand" size={14} color={c.title} />
              </ScaleIconButton>
              <ScaleIconButton label={t('del')} disabled={disabled} bg={c.sosWeak} onPress={onRemove} reduced={reduced}>
                <PhIcon name="close" size={14} color={c.sosText} />
              </ScaleIconButton>
            </View>
          </View>
          {queued || job ? <StatusLine text={queued || job?.state === 'running' ? t('setting_pending') : job?.state === 'error' ? t('setting_failed') : job?.state === 'done' && job.result === 'wait' ? t('not_confirmed') : null} tone={job?.state === 'error' ? 'warn' : 'busy'} /> : null}
        </View>
      </Animated.View>
    );
  }

  return (
    <Animated.View
      style={[rowStyle, { backgroundColor: c.surface }]}
      onLayout={e => onMeasure({ top: e.nativeEvent.layout.y, height: e.nativeEvent.layout.height })}
    >
      <Animated.View
        pointerEvents="none"
        style={[
          StyleSheet.absoluteFill,
          { backgroundColor: c.accentWeak },
          highlightStyle,
        ]}
      />
      <Row first={first} style={{ flexDirection: 'column', alignItems: 'stretch', gap: 4 }}>
        <View className="flex-row items-center gap-2.5">
          <GestureDetector gesture={pan}>
            <View collapsable={false} className="h-touch w-touch items-center justify-center" {...handleA11yProps}>
              <Icon name="drag-horizontal-variant" color={isBeingDragged ? c.accent : c.text2} />
            </View>
          </GestureDetector>
          <AnimatedRankBadge rank={displaySlot} active={isBeingDragged} safety={false} />
          <Pressable disabled={disabled} onPress={onEdit} accessibilityRole="button" accessibilityLabel={t('contact_edit', { n: contact.slot })} className="min-h-touch flex-1 justify-center"><Txt weight="semibold">{contact.label || t('ct_slot', { n: contact.slot })}</Txt><Txt variant="caption" muted>{contact.number}</Txt></Pressable>
        </View>
        {queued || job ? <StatusLine text={queued || job?.state === 'running' ? t('setting_pending') : job?.state === 'error' ? t('setting_failed') : job?.state === 'done' && job.result === 'wait' ? t('not_confirmed') : null} tone={job?.state === 'error' ? 'warn' : 'busy'} /> : null}
        <View className="flex-row flex-wrap items-center justify-end gap-1"><Button small variant="ghost" label={t('move_up')} disabled={disabled || !canUp} onPress={() => onMove(-1)} /><Button small variant="ghost" label={t('move_down')} disabled={disabled || !canDown} onPress={() => onMove(1)} /><Button small variant="ghost" label={t('del')} disabled={disabled} onPress={onRemove} /></View>
      </Row>
    </Animated.View>
  );
}

const ctStyles = StyleSheet.create({
  listWrap: { position: 'relative' },
  row: { paddingHorizontal: 14, paddingVertical: 12, gap: 6 },
  rowTop: { flexDirection: 'row', alignItems: 'center', gap: 10, flexWrap: 'wrap' },
  dragHandle: { minWidth: 44, minHeight: 44, marginLeft: -6, alignItems: 'center', justifyContent: 'center' },
  rankBox: {
    width: 32,
    height: 32,
    borderRadius: 9,
    borderCurve: 'continuous',
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  navRankCircle: {
    width: 28,
    height: 28,
    borderRadius: 14,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  mid: { flex: 1, minWidth: 140, minHeight: 44, justifyContent: 'center', gap: 2 },
  tags: { flexDirection: 'row', gap: 5, marginTop: 3, flexWrap: 'wrap' },
  tag: { paddingHorizontal: 7, paddingVertical: 2, borderRadius: 6, borderCurve: 'continuous' },
  actions: { flexDirection: 'row', alignItems: 'center', gap: 5, flexShrink: 0 },
  iconBtn: {
    width: 40,
    height: 40,
    borderRadius: 10,
    borderCurve: 'continuous',
    alignItems: 'center',
    justifyContent: 'center',
  },
  addFooter: {
    minHeight: 50,
    paddingHorizontal: 14,
    paddingVertical: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
  },
});
