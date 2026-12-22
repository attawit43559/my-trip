// Frosted-glass surface. Real Liquid Glass on iOS 26+, a soft translucent white elsewhere.
import { ReactNode } from 'react';
import { Platform, StyleProp, View, ViewStyle } from 'react-native';
import { GlassView, isLiquidGlassAvailable } from 'expo-glass-effect';

let liquid = false;
try { liquid = Platform.OS === 'ios' && isLiquidGlassAvailable(); } catch { liquid = false; }

const fallback: ViewStyle = {
  backgroundColor: 'rgba(255,255,255,0.9)', borderWidth: 1, borderColor: 'rgba(17,17,17,0.06)',
  shadowColor: '#000', shadowOpacity: 0.08, shadowRadius: 18, shadowOffset: { width: 0, height: 6 }, elevation: 6,
};

export default function Glass({ style, children, interactive }: { style?: StyleProp<ViewStyle>; children?: ReactNode; interactive?: boolean }) {
  if (liquid) return <GlassView style={style} glassEffectStyle="regular" isInteractive={interactive}>{children}</GlassView>;
  return <View style={[fallback, style]}>{children}</View>;
}
