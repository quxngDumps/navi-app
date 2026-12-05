import { FlashList, type FlashListProps, type ListRenderItem } from '@shopify/flash-list';
import { useCallback, useEffect, useLayoutEffect, useRef, type ReactNode } from 'react';
import { View } from 'react-native';

import { useTheme } from '@/theme';

import { DemoBanner } from './DemoBanner';
import { ScreenViewport } from './ScreenViewport';

const VIEWABILITY = { itemVisiblePercentThreshold: 50, minimumViewTime: 500 };

/** A screen whose rows are recycled by FlashList, rather than nested in a ScrollView. */
export function ListScreen<T>({ data, renderItem, keyExtractor, getItemType, title, header, empty, refreshing, onRefresh, onViewed, active = true, noBottomInset = true, hideDemoBanner = false }: {
  data: readonly T[];
  renderItem: ListRenderItem<T>;
  keyExtractor: (item: T) => string;
  getItemType?: (item: T, index: number) => string | number | undefined;
  title: ReactNode;
  header?: ReactNode;
  empty: ReactNode;
  refreshing: boolean;
  onRefresh: () => void;
  onViewed?: (items: T[]) => void;
  active?: boolean;
  noBottomInset?: boolean;
  hideDemoBanner?: boolean;
}) {
  const { c } = useTheme();
  const visible = useRef<T[]>([]);
  const latest = useRef({ active, onViewed });
  useLayoutEffect(() => { latest.current = { active, onViewed }; }, [active, onViewed]);
  const onViewableItemsChanged = useCallback<NonNullable<FlashListProps<T>['onViewableItemsChanged']>>(({ viewableItems }) => {
    visible.current = viewableItems.filter(v => v.isViewable).map(v => v.item);
    if (latest.current.active) latest.current.onViewed?.(visible.current);
  }, []);
  useEffect(() => {
    const keys = new Set(data.map(keyExtractor));
    if (active) onViewed?.(visible.current.filter(item => keys.has(keyExtractor(item))));
  }, [active, data, keyExtractor, onViewed]);
  return (
    <ScreenViewport backgroundColor={c.bg} noBottomInset={noBottomInset}>
      <View style={{ width: '100%', maxWidth: 760, alignSelf: 'center', paddingHorizontal: 20, paddingTop: 8, paddingBottom: 12 }}>{title}</View>
      <View style={{ flex: 1, width: '100%', maxWidth: 760, alignSelf: 'center' }}>
        <FlashList
          style={{ flex: 1, backgroundColor: c.bg }}
          contentContainerStyle={{ paddingHorizontal: 20, paddingTop: 4, paddingBottom: 24 }}
          contentInsetAdjustmentBehavior="never"
          automaticallyAdjustContentInsets={false}
          automaticallyAdjustsScrollIndicatorInsets={false}
          data={data}
          renderItem={renderItem}
          keyExtractor={keyExtractor}
          getItemType={getItemType}
          ListHeaderComponent={<View style={{ gap: 14, paddingBottom: 16 }}>{hideDemoBanner ? null : <DemoBanner />}{header}</View>}
          ListEmptyComponent={<View>{empty}</View>}
          refreshing={refreshing}
          onRefresh={onRefresh}
          keyboardShouldPersistTaps="handled"
          viewabilityConfig={VIEWABILITY}
          onViewableItemsChanged={onViewableItemsChanged}
        />
      </View>
    </ScreenViewport>
  );
}
