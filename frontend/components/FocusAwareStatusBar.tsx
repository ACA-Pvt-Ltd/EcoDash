import React, { createContext, useContext, useEffect, useState } from 'react';
import { StatusBar, type StatusBarProps } from 'react-native';
import * as Navigation from '@react-navigation/native';

// Tab screens stay mounted after their first visit, and React Native lets the most
// recently mounted <StatusBar> win, so a green screen's "light" icons leaked onto
// white screens (white on white). This one only applies while its screen is focused.
// Outside a navigator (e.g. in tests) it simply always applies.
const NavigationContext: React.Context<any> =
  (Navigation as any).NavigationContext ?? createContext(undefined);

export default function FocusAwareStatusBar(props: StatusBarProps) {
  const navigation = useContext(NavigationContext);
  const [focused, setFocused] = useState<boolean>(() => navigation?.isFocused?.() ?? true);

  useEffect(() => {
    if (!navigation?.addListener) return;
    setFocused(navigation.isFocused());
    const offFocus = navigation.addListener('focus', () => setFocused(true));
    const offBlur = navigation.addListener('blur', () => setFocused(false));
    return () => {
      offFocus();
      offBlur();
    };
  }, [navigation]);

  return focused ? <StatusBar {...props} /> : null;
}
