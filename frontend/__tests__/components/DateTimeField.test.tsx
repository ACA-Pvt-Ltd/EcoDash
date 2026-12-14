import React from 'react';
import { Platform, Text } from 'react-native';
import { render, screen, fireEvent } from '@testing-library/react-native';
import { DateTimePickerAndroid } from '@react-native-community/datetimepicker';
import DateTimeField from '@/components/DateTimeField';

// Android has no combined date-and-time dialog; `mode="datetime"` used to crash the
// app on Android ("Cannot read property 'dismiss' of undefined"). The field opens a
// date dialog, then a time dialog, and merges them.

const open = DateTimePickerAndroid.open as jest.Mock;
const originalOS = Platform.OS;

const setOS = (os: string) => Object.defineProperty(Platform, 'OS', { value: os, configurable: true });

const set = (date: Date) => [{ type: 'set', nativeEvent: { timestamp: date.getTime() } }, date];
const dismissed = [{ type: 'dismissed', nativeEvent: {} }, undefined];

function renderField(props: Partial<React.ComponentProps<typeof DateTimeField>> = {}) {
  const onChange = jest.fn();
  render(
    <DateTimeField value={new Date(2026, 11, 20, 9, 0)} onChange={onChange} testID="field" {...props}>
      <Text>pick</Text>
    </DateTimeField>
  );
  fireEvent.press(screen.getByTestId('field'));
  return onChange;
}

beforeEach(() => {
  open.mockReset();
  setOS('android');
});
afterAll(() => setOS(originalOS));

it('opens the date dialog, then the time dialog, and returns both combined', () => {
  const onChange = renderField();

  expect(open).toHaveBeenCalledTimes(1);
  expect(open.mock.calls[0][0].mode).toBe('date');
  open.mock.calls[0][0].onChange(...set(new Date(2026, 11, 24, 9, 0)));

  expect(open).toHaveBeenCalledTimes(2);
  expect(open.mock.calls[1][0].mode).toBe('time');
  open.mock.calls[1][0].onChange(...set(new Date(2000, 0, 1, 15, 45)));

  expect(onChange).toHaveBeenCalledWith(new Date(2026, 11, 24, 15, 45, 0, 0));
});

it('never uses the iOS-only datetime mode on Android', () => {
  renderField();
  open.mock.calls[0][0].onChange(...set(new Date(2026, 11, 24)));
  expect(open.mock.calls.map((c) => c[0].mode)).toEqual(['date', 'time']);
});

it('leaves the value unchanged when the date dialog is cancelled', () => {
  const onChange = renderField();
  open.mock.calls[0][0].onChange(...dismissed);
  expect(open).toHaveBeenCalledTimes(1);
  expect(onChange).not.toHaveBeenCalled();
});

it('leaves the value unchanged when the time dialog is cancelled', () => {
  const onChange = renderField();
  open.mock.calls[0][0].onChange(...set(new Date(2026, 11, 24)));
  open.mock.calls[1][0].onChange(...dismissed);
  expect(onChange).not.toHaveBeenCalled();
});

it('passes minimumDate to the date dialog and never returns an earlier time', () => {
  const min = new Date(2026, 11, 24, 14, 0);
  const onChange = renderField({ minimumDate: min });

  expect(open.mock.calls[0][0].minimumDate).toBe(min);
  open.mock.calls[0][0].onChange(...set(new Date(2026, 11, 24)));
  open.mock.calls[1][0].onChange(...set(new Date(2000, 0, 1, 8, 30)));

  expect(onChange).toHaveBeenCalledWith(min);
});

it('starts from today when there is no value yet', () => {
  renderField({ value: null });
  expect(open.mock.calls[0][0].value).toBeInstanceOf(Date);
});

it('on iOS shows the inline spinner instead of the Android dialogs', () => {
  setOS('ios');
  renderField();
  expect(open).not.toHaveBeenCalled();
  expect(screen.getByText('Done')).toBeTruthy();
});
