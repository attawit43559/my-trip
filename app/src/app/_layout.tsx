import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { C } from '../lib/theme';
import { startSync } from '../lib/sync';

startSync();

export default function RootLayout() {
  return (
    <>
      <StatusBar style="dark" />
      <Stack screenOptions={{ headerStyle: { backgroundColor: C.bg }, headerShadowVisible: false, headerTintColor: C.ink, contentStyle: { backgroundColor: C.bg } }}>
        <Stack.Screen name="index" options={{ title: 'ทริปของฉัน' }} />
        <Stack.Screen name="ideas" options={{ title: 'ไอเดียทริป' }} />
        <Stack.Screen name="settings" options={{ title: 'ตั้งค่า' }} />
        <Stack.Screen name="plan/index" options={{ title: 'แผนจาก AI' }} />
        <Stack.Screen name="trip/[id]" options={{ title: 'ทริป' }} />
        <Stack.Screen name="trip/new" options={{ title: 'สร้างทริป' }} />
        <Stack.Screen name="trip/edit" options={{ title: 'แก้ไขทริป' }} />
        <Stack.Screen name="trip/item" options={{ title: 'รายการ' }} />
        <Stack.Screen name="trip/expense" options={{ title: 'ค่าใช้จ่าย' }} />
        <Stack.Screen name="account" options={{ title: 'บัญชี' }} />
        <Stack.Screen name="join" options={{ title: 'เข้าร่วมทริป' }} />
      </Stack>
    </>
  );
}
