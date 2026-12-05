// Daily steps as bars with a dashed typical line. Touch and drag to read a day. Days without a report stay as gaps, not zeros.
import { Canvas, DashPathEffect, Line, RoundedRect, vec } from '@shopify/react-native-skia';
import { useState } from 'react';
import { type LayoutChangeEvent, type GestureResponderEvent, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { Txt } from '@/components/ui';
import { useTheme } from '@/theme';

const HEIGHT = 120;
const GAP = 4;
const MAX_BAR = 22;

/** `labels` are ISO day keys (YYYY-MM-DD), `typical` is a descriptive median with no target or judgement. */
export function StepsChart({ values, labels, typical, format }: {
  values: (number | null)[];
  labels: string[];
  typical: number | null;
  format: (n: number) => string;
}) {
  const { c } = useTheme();
  const { t } = useTranslation();
  const [width, setWidth] = useState(0);
  const [picked, setPicked] = useState<number | null>(null);

  const max = Math.max(typical ?? 0, ...values.filter((v): v is number => v !== null), 1);
  const slot = width > 0 ? width / values.length : 0;
  const barWidth = Math.min(MAX_BAR, Math.max(2, slot - GAP));

  const onLayout = (e: LayoutChangeEvent) => setWidth(e.nativeEvent.layout.width);
  const pick = (e: GestureResponderEvent) => {
    if (!slot) return;
    setPicked(Math.max(0, Math.min(values.length - 1, Math.floor(e.nativeEvent.locationX / slot))));
  };

  const summary = `${t('steps_chart', { n: values.length })}. ${labels.map((day, i) => `${day}: ${values[i] ?? t('home_not_reported')}`).join('; ')}. ${typical === null ? t('steps_typical_missing') : t('steps_typical', { n: typical })}`;
  const pickedDay = picked === null ? undefined : labels[picked];
  const pickedValue = picked === null ? null : values[picked] ?? null;
  const readout = pickedDay === undefined ? null : `${pickedDay.slice(8)}/${pickedDay.slice(5, 7)}: ${pickedValue === null ? t('home_not_reported') : format(pickedValue)}`;
  const typicalY = typical === null ? null : HEIGHT - Math.min(HEIGHT - 1, (typical / max) * HEIGHT);

  return (
    <View accessible accessibilityLabel={summary}>
      {/* A fixed-height line so the chart does not jump when a day is picked. */}
      <Txt variant="caption" weight="semibold" className="h-5 text-title">{readout ?? ' '}</Txt>
      <View
        testID="steps-chart-area"
        onLayout={onLayout}
        onStartShouldSetResponder={() => true}
        onResponderGrant={pick}
        onResponderMove={pick}
        onResponderRelease={() => setPicked(null)}
        onResponderTerminate={() => setPicked(null)}
        style={{ height: HEIGHT }}
      >
        {width > 0 ? (
          <Canvas style={{ width, height: HEIGHT }} pointerEvents="none">
            {typicalY !== null ? (
              <Line p1={vec(0, typicalY)} p2={vec(width, typicalY)} color={c.text2} style="stroke" strokeWidth={1}>
                <DashPathEffect intervals={[4, 4]} />
              </Line>
            ) : null}
            {values.map((v, i) => {
              if (v === null) return null;
              const h = Math.max(2, (v / max) * HEIGHT);
              return (
                <RoundedRect
                  key={labels[i]}
                  x={i * slot + (slot - barWidth) / 2}
                  y={HEIGHT - h}
                  width={barWidth}
                  height={h}
                  r={4}
                  color={picked === null || picked === i ? c.link : c.border}
                />
              );
            })}
          </Canvas>
        ) : null}
      </View>
      {values.length <= 7 ? (
        <View className="flex-row">
          {labels.map(day => <Txt key={day} variant="caption" muted className="flex-1 text-center">{day.slice(8)}</Txt>)}
        </View>
      ) : null}
    </View>
  );
}
