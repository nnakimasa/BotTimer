import React, { useEffect, useRef } from 'react';
import {
  AccessibilityActionEvent,
  NativeScrollEvent,
  NativeSyntheticEvent,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';

const ITEM_HEIGHT = 44;
const VISIBLE_ITEMS = 5; // 中央＋上下2つずつ
const VERTICAL_PADDING = ITEM_HEIGHT * Math.floor(VISIBLE_ITEMS / 2);

interface ColumnProps {
  values: number[];
  selected: number;
  onChange: (v: number) => void;
  unitLabel: string;
  accessibilityLabel?: string;
}

function WheelColumn({ values, selected, onChange, unitLabel, accessibilityLabel }: ColumnProps) {
  const scrollRef = useRef<ScrollView | null>(null);
  const lastValueRef = useRef(selected);
  const readyRef = useRef(false); // 初めの位置に動かし終わるまで、値を変えない

  // 外部から value が変わったらスクロール位置を同期
  useEffect(() => {
    if (lastValueRef.current === selected) return;
    lastValueRef.current = selected;
    const index = values.indexOf(selected);
    if (index >= 0 && scrollRef.current) {
      scrollRef.current.scrollTo({ y: index * ITEM_HEIGHT, animated: false });
    }
  }, [selected, values]);

  // 初期スクロール位置をセット
  useEffect(() => {
    const index = values.indexOf(selected);
    if (index >= 0 && scrollRef.current) {
      requestAnimationFrame(() => {
        scrollRef.current?.scrollTo({ y: index * ITEM_HEIGHT, animated: false });
        requestAnimationFrame(() => { readyRef.current = true; });
      });
    }
    // 初回のみ
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // 動いている間も値を合わせる。止まるのを待つと、すぐ「決定」を押したときに、見えている数字とずれる
  const onScroll = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    if (!readyRef.current) return;
    const y = e.nativeEvent.contentOffset.y;
    const index = Math.max(0, Math.min(values.length - 1, Math.round(y / ITEM_HEIGHT)));
    const v = values[index];
    if (v !== lastValueRef.current) {
      lastValueRef.current = v;
      onChange(v);
    }
  };

  // 読み上げを使う人は、上下のスワイプで1つずつ変える
  const onAccessibilityAction = (e: AccessibilityActionEvent) => {
    const step = e.nativeEvent.actionName === 'increment' ? 1 : -1;
    onChange(values[(values.indexOf(selected) + step + values.length) % values.length]);
  };

  return (
    <View style={styles.columnWrap}>
      <ScrollView
        ref={scrollRef}
        showsVerticalScrollIndicator={false}
        snapToInterval={ITEM_HEIGHT}
        decelerationRate="fast"
        onScroll={onScroll}
        onMomentumScrollEnd={onScroll}
        scrollEventThrottle={16}
        contentContainerStyle={{ paddingVertical: VERTICAL_PADDING }}
        accessibilityLabel={accessibilityLabel}
        accessible
        accessibilityRole="adjustable"
        accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
        onAccessibilityAction={onAccessibilityAction}
        accessibilityValue={{ text: `${selected}${unitLabel}` }}
      >
        {values.map(v => (
          <View key={v} style={styles.item}>
            <Text style={[styles.itemText, v === selected && styles.itemTextSelected]}>
              {v.toString().padStart(2, '0')}
            </Text>
          </View>
        ))}
      </ScrollView>
      <View style={styles.unitLabelOverlay} pointerEvents="none">
        <Text style={styles.unitLabel}>{unitLabel}</Text>
      </View>
    </View>
  );
}

interface Props {
  totalSeconds: number;
  onChange: (update: (totalSeconds: number) => number) => void;
  showHours?: boolean;
}

export default function DurationPicker({ totalSeconds, onChange, showHours = true }: Props) {
  const h = Math.floor(totalSeconds / 3600);
  const m = Math.floor((totalSeconds % 3600) / 60);
  const s = totalSeconds % 60;

  // 2つの列を続けて動かしても、片方が古い値に戻らないように、今の値から計算する
  const setH = (v: number) => onChange(t => v * 3600 + (t % 3600));
  const setM = (v: number) => onChange(t => Math.floor(t / 3600) * 3600 + v * 60 + (t % 60));
  const setS = (v: number) => onChange(t => t - (t % 60) + v);

  const hours = Array.from({ length: 24 }, (_, i) => i);
  const minutes = Array.from({ length: 60 }, (_, i) => i);
  const seconds = Array.from({ length: 60 }, (_, i) => i);

  return (
    <View style={styles.container}>
      {/* 中央の選択行ハイライト */}
      <View style={styles.selectionIndicator} pointerEvents="none" />

      <View style={styles.columns}>
        {showHours && (
          <WheelColumn
            values={hours}
            selected={h}
            onChange={setH}
            unitLabel="時"
            accessibilityLabel="時間"
          />
        )}
        <WheelColumn
          values={minutes}
          selected={m}
          onChange={setM}
          unitLabel="分"
          accessibilityLabel="分"
        />
        <WheelColumn
          values={seconds}
          selected={s}
          onChange={setS}
          unitLabel="秒"
          accessibilityLabel="秒"
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    height: ITEM_HEIGHT * VISIBLE_ITEMS,
    position: 'relative',
  },
  columns: {
    flexDirection: 'row',
    flex: 1,
  },
  columnWrap: {
    flex: 1,
    position: 'relative',
  },
  item: {
    height: ITEM_HEIGHT,
    alignItems: 'center',
    justifyContent: 'center',
  },
  itemText: {
    fontSize: 24,
    color: '#a0a0a0',
    fontVariant: ['tabular-nums'],
  },
  itemTextSelected: {
    color: '#fff',
    fontWeight: '600',
  },
  unitLabelOverlay: {
    position: 'absolute',
    top: VERTICAL_PADDING,
    bottom: VERTICAL_PADDING,
    right: 6,
    justifyContent: 'center',
    alignItems: 'center',
  },
  unitLabel: {
    color: '#a0a0a0',
    fontSize: 12,
  },
  selectionIndicator: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: VERTICAL_PADDING,
    height: ITEM_HEIGHT,
    borderTopWidth: 1,
    borderBottomWidth: 1,
    borderColor: '#333',
    backgroundColor: 'rgba(38, 168, 96, 0.08)',
  },
});
