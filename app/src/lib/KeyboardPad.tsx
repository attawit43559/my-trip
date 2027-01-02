// Full-screen container that keeps its content above the iPhone keyboard, using the keyboard's own height.
// React Native's KeyboardAvoidingView works it out from screen positions, and by design does nothing when the
// iPhone has "Prefer Cross-Fade Transitions" on; the text box then stays hidden behind the keyboard.
import { useEffect, useState } from 'react';
import { Dimensions, Keyboard, KeyboardEvent, LayoutAnimation, Platform, StyleProp, View, ViewStyle } from 'react-native';

const heightOf = (e: KeyboardEvent) => {
  const { height, screenY } = e.endCoordinates;
  if (height > 0) return height;
  // Some settings report no height: use the position, then a typical keyboard with the suggestion bar.
  const screen = Dimensions.get('window').height;
  return screenY > 0 && screenY < screen ? screen - screenY : Math.round(screen * 0.42);
};

export function useKeyboard(): number {
  const [h, setH] = useState(0);
  useEffect(() => {
    const ios = Platform.OS === 'ios';
    const set = (v: number, animate: boolean) => {
      if (ios && animate) LayoutAnimation.configureNext({ duration: 250, update: { duration: 250, type: 'keyboard' } });
      setH(v);
    };
    // "will" moves together with the keyboard; "did" corrects the height if it changed (language switch, suggestions).
    const subs = ios
      ? [
        Keyboard.addListener('keyboardWillShow', e => set(heightOf(e), true)),
        Keyboard.addListener('keyboardDidShow', e => set(heightOf(e), false)),
        Keyboard.addListener('keyboardWillHide', () => set(0, true)),
        Keyboard.addListener('keyboardDidHide', () => set(0, false)),
      ]
      : [Keyboard.addListener('keyboardDidShow', e => set(heightOf(e), false)), Keyboard.addListener('keyboardDidHide', () => set(0, false))];
    return () => subs.forEach(x => x.remove());
  }, []);
  return h;
}

/** Android resizes the window itself, so only iOS needs the space. */
export default function KeyboardPad({ height, style, children }: { height: number; style?: StyleProp<ViewStyle>; children: React.ReactNode }) {
  return <View style={[style, Platform.OS === 'ios' && height > 0 && { paddingBottom: height }]}>{children}</View>;
}
