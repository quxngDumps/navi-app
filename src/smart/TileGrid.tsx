// The settings grid: General / More / Advanced sections of icon tiles in Smart-Locator's order. The server settings and the
// Bluetooth settings share it. A dimmed tile is one this route cannot do; what it says when tapped is up to the caller.
import { View, useWindowDimensions } from 'react-native';
import { TouchableRipple } from 'react-native-paper';
import { useTranslation } from 'react-i18next';

import { T } from '@/smart/kit';
import { SHAPE, useM3 } from '@/smart/m3';
import { SmartIcon } from '@/smart/SmartIcon';
import type { Section, Tile } from '@/smart/tiles';

const SECTIONS: { key: Section; title: string }[] = [
  { key: 'general', title: 'sm_general' },
  { key: 'more', title: 'sm_more' },
  { key: 'advanced', title: 'sm_advanced' },
];

export type TileGridProps = {
  /** The tiles of one section; empty sections are left out. */
  tilesIn: (section: Section) => Tile[];
  /** What a dimmed tile says when tapped, or null for a tile that opens. */
  dimmedNote: (tile: Tile) => string | null;
  onOpen: (tile: Tile) => void;
};

export function TileGrid({ tilesIn, dimmedNote, onOpen }: TileGridProps) {
  const { t } = useTranslation();
  const { c } = useM3();
  const { fontScale } = useWindowDimensions();
  // Four across; fewer when the text is enlarged so the labels stay whole.
  const columns = fontScale > 1.5 ? 2 : fontScale > 1.15 ? 3 : 4;
  return (
    <>
      {SECTIONS.filter(s => tilesIn(s.key).length).map(s => (
        <View key={s.key} style={{ gap: 8 }}>
          <T variant="titleMedium" accessibilityRole="header" style={{ paddingHorizontal: 2 }}>{t(s.title)}</T>
          <View
            style={{
              backgroundColor: c.surfaceContainerLow,
              borderRadius: SHAPE.lg,
              paddingVertical: 10,
              paddingHorizontal: 6,
              flexDirection: 'row',
              flexWrap: 'wrap',
              rowGap: 6,
            }}
          >
            {tilesIn(s.key).map(tile => {
              const note = dimmedNote(tile);
              const label = t(`sm_tile_${tile.key}`);
              const fg = note ? c.onSurfaceVariant : c.title;
              return (
                <View key={tile.key} style={{ width: `${100 / columns}%`, paddingHorizontal: 2 }}>
                  <TouchableRipple
                    borderless
                    onPress={() => onOpen(tile)}
                    accessibilityRole="button"
                    accessibilityLabel={note ? `${label}, ${note}` : label}
                    style={{
                      borderRadius: SHAPE.md,
                      paddingVertical: 8,
                      paddingHorizontal: 3,
                      alignItems: 'center',
                      opacity: note ? 0.45 : 1,
                    }}
                  >
                    <View style={{ alignItems: 'center', gap: 6, width: '100%' }}>
                      <View
                        style={{
                          width: 44,
                          height: 44,
                          borderRadius: 22,
                          alignItems: 'center',
                          justifyContent: 'center',
                          backgroundColor: note ? c.surfaceContainer : c.secondaryContainer,
                        }}
                      >
                        <SmartIcon name={tile.icon} size={22} color={fg} />
                      </View>
                      <T
                        variant="labelMedium"
                        color={fg}
                        numberOfLines={2}
                        style={{ textAlign: 'center', fontSize: 11.5, lineHeight: 15 }}
                      >
                        {label}
                      </T>
                    </View>
                  </TouchableRipple>
                </View>
              );
            })}
          </View>
        </View>
      ))}
    </>
  );
}
