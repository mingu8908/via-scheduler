import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  FlatList,
  StyleSheet,
  View,
  type LayoutChangeEvent,
  type ListRenderItemInfo,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from 'react-native';

import { IOS } from '../../lib/colors';
import { addDays, differenceInCalendarDays, isSameDay, startOfWeek, toDateKey, weekdayLabels } from '../../lib/dates';
import { useI18n } from '../../providers/LanguageProvider';
import { DayCell } from './DayCell';

const WEEKS_BEFORE = 260; // 약 5년 전
const WEEKS_AFTER = 260; // 약 5년 후

interface Props {
  selectedDate: Date;
  onSelectDate: (date: Date) => void;
  dotColorsByKey: Map<string, string[]>;
}

/** 좌우로 넘기는 주간 날짜 스트립 (한 페이지 = 1주) */
export function WeekStrip({ selectedDate, onSelectDate, dotColorsByKey }: Props) {
  const { lang } = useI18n();
  const listRef = useRef<FlatList<number>>(null);
  const [width, setWidth] = useState(0);

  // 기준 주: 컴포넌트 최초 렌더 시점의 이번 주
  const anchorWeek = useMemo(() => startOfWeek(new Date()), []);
  const weekOffsets = useMemo(
    () => Array.from({ length: WEEKS_BEFORE + WEEKS_AFTER + 1 }, (_, i) => i - WEEKS_BEFORE),
    [],
  );

  const selectedIndex =
    Math.round(differenceInCalendarDays(startOfWeek(selectedDate), anchorWeek) / 7) + WEEKS_BEFORE;
  const clampedIndex = Math.min(Math.max(selectedIndex, 0), weekOffsets.length - 1);
  const today = new Date();

  // 선택 날짜가 바뀌면 해당 주로 스크롤
  const currentIndexRef = useRef(clampedIndex);
  useEffect(() => {
    if (!width) return;
    if (currentIndexRef.current !== clampedIndex) {
      currentIndexRef.current = clampedIndex;
      listRef.current?.scrollToIndex({ index: clampedIndex, animated: true });
    }
  }, [clampedIndex, width]);

  const onLayout = (e: LayoutChangeEvent) => {
    const w = e.nativeEvent.layout.width;
    if (w && w !== width) setWidth(w);
  };

  const onMomentumScrollEnd = useCallback(
    (e: NativeSyntheticEvent<NativeScrollEvent>) => {
      if (!width) return;
      const index = Math.round(e.nativeEvent.contentOffset.x / width);
      if (index === currentIndexRef.current) return;
      const diffWeeks = index - currentIndexRef.current;
      currentIndexRef.current = index;
      // 같은 요일을 유지하며 주 이동
      onSelectDate(addDays(selectedDate, diffWeeks * 7));
    },
    [width, selectedDate, onSelectDate],
  );

  const renderItem = useCallback(
    ({ item: offset }: ListRenderItemInfo<number>) => {
      const weekStart = addDays(anchorWeek, offset * 7);
      return (
        <View style={[styles.week, { width }]}>
          {Array.from({ length: 7 }, (_, i) => {
            const d = addDays(weekStart, i);
            return (
              <DayCell
                key={toDateKey(d)}
                date={d}
                weekdayLabel={weekdayLabels()[i]}
                selected={isSameDay(d, selectedDate)}
                isToday={isSameDay(d, today)}
                dotColors={dotColorsByKey.get(toDateKey(d))}
                onPress={onSelectDate}
              />
            );
          })}
        </View>
      );
    },
    // today 는 렌더마다 새로 만들어지지만 날짜 비교만 하므로 의존성에서 제외
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [anchorWeek, width, selectedDate, dotColorsByKey, onSelectDate, lang],
  );

  return (
    <View style={styles.container} onLayout={onLayout}>
      {width > 0 && (
        <FlatList
          ref={listRef}
          data={weekOffsets}
          keyExtractor={(offset) => String(offset)}
          renderItem={renderItem}
          horizontal
          pagingEnabled
          showsHorizontalScrollIndicator={false}
          initialScrollIndex={clampedIndex}
          getItemLayout={(_, index) => ({ length: width, offset: width * index, index })}
          onMomentumScrollEnd={onMomentumScrollEnd}
          extraData={{ selectedDate, dotColorsByKey, lang }}
          windowSize={3}
          initialNumToRender={1}
          maxToRenderPerBatch={3}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    height: 72,
    backgroundColor: IOS.background,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: IOS.separator,
  },
  week: { flexDirection: 'row', paddingHorizontal: 8 },
});
