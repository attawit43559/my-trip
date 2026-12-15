import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { C } from '../lib/theme';

export default function RootLayout() {
  return (
    <>
      <StatusBar style="dark" />
      <Stack screenOptions={{ headerStyle: { backgroundColor: C.bg }, headerShadowVisible: false, headerTintColor: C.ink, contentStyle: { backgroundColor: C.bg } }}>
        <Stack.Screen name="index" options={{ title: 'ไอเดียทริป' }} />
        <Stack.Screen name="settings" options={{ title: 'ตั้งค่า' }} />
        <Stack.Screen name="plan/index" options={{ title: 'แผนรายวัน' }} />
      </Stack>
    </>
  );
}
