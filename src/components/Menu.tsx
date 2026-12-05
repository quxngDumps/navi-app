// Native OS menu (Android PopupMenu, iOS UIMenu) around any element. For short lists of choices; destructive confirms stay as dialogs.
import { MenuView, type NativeActionEvent } from '@react-native-menu/menu';
import type { ReactElement } from 'react';
import { View } from 'react-native';

import { useTheme } from '@/theme';

export type MenuAction = {
  key: string;
  label: string;
  onSelect: () => void;
  destructive?: boolean;
  disabled?: boolean;
};

/** The trigger is one element without its own onPress; the menu opens when it is tapped. */
export function Menu({ actions, label, children }: { actions: MenuAction[]; label: string; children: ReactElement }) {
  const { isDark } = useTheme();
  const onPressAction = ({ nativeEvent }: NativeActionEvent) => actions.find(a => a.key === nativeEvent.event)?.onSelect();
  return (
    <MenuView
      themeVariant={isDark ? 'dark' : 'light'}
      onPressAction={onPressAction}
      actions={actions.map(a => ({ id: a.key, title: a.label, attributes: { destructive: a.destructive, disabled: a.disabled } }))}
    >
      <View accessible accessibilityRole="button" accessibilityLabel={label}>
        {children}
      </View>
    </MenuView>
  );
}
