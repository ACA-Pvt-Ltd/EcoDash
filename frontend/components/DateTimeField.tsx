import React, { useState } from 'react';
import { Platform, StyleProp, StyleSheet, Text, TouchableOpacity, View, ViewStyle } from 'react-native';
import DateTimePicker, { DateTimePickerAndroid } from '@react-native-community/datetimepicker';

type Props = {
  value: Date | null;
  onChange: (date: Date) => void;
  minimumDate?: Date;
  style?: StyleProp<ViewStyle>;
  testID?: string;
  /** What the button shows: each screen keeps its own icon and date format. */
  children: React.ReactNode;
};

/**
 * A button that lets the user pick a date and a time.
 *
 * Android has no combined date-and-time dialog: `mode="datetime"` falls back to a
 * date-only dialog and crashes when the picker unmounts (the library calls
 * `dismiss` on a "datetime" picker that doesn't exist). So on Android we open
 * the date dialog, then the time dialog, through the imperative API, and merge
 * the two. iOS keeps the inline spinner, with a Done button to close it.
 */
export default function DateTimeField({ value, onChange, minimumDate, style, testID, children }: Props) {
  const [showIos, setShowIos] = useState(false);

  const openAndroid = () => {
    DateTimePickerAndroid.open({
      value: value ?? new Date(),
      mode: 'date',
      minimumDate,
      onChange: (dateEvent, pickedDate) => {
        if (dateEvent.type !== 'set' || !pickedDate) return;
        DateTimePickerAndroid.open({
          value: pickedDate,
          mode: 'time',
          onChange: (timeEvent, pickedTime) => {
            if (timeEvent.type !== 'set' || !pickedTime) return;
            const merged = new Date(pickedDate);
            merged.setHours(pickedTime.getHours(), pickedTime.getMinutes(), 0, 0);
            onChange(minimumDate && merged < minimumDate ? new Date(minimumDate) : merged);
          },
        });
      },
    });
  };

  return (
    <View>
      <TouchableOpacity
        style={style}
        testID={testID}
        onPress={() => (Platform.OS === 'android' ? openAndroid() : setShowIos((s) => !s))}
      >
        {children}
      </TouchableOpacity>

      {Platform.OS !== 'android' && showIos && (
        <View>
          <DateTimePicker
            value={value ?? new Date()}
            mode="datetime"
            display="spinner"
            minimumDate={minimumDate}
            onChange={(event, selected) => {
              if (event.type === 'set' && selected) onChange(selected);
            }}
          />
          <TouchableOpacity style={styles.done} onPress={() => setShowIos(false)}>
            <Text style={styles.doneText}>Done</Text>
          </TouchableOpacity>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  done: { alignSelf: 'flex-end', paddingVertical: 8, paddingHorizontal: 12 },
  doneText: { fontSize: 16, fontWeight: '600', color: '#2ECC71' },
});
