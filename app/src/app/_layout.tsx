import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useFonts } from 'expo-font';
import { IBMPlexSansThai_400Regular, IBMPlexSansThai_500Medium, IBMPlexSansThai_600SemiBold, IBMPlexSansThai_700Bold } from '@expo-google-fonts/ibm-plex-sans-thai';
import { C, F } from '../lib/theme';
import { startSync } from '../lib/sync';

startSync();

export default function RootLayout() {
  const [loaded, error] = useFonts({ IBMPlexSansThai_400Regular, IBMPlexSansThai_500Medium, IBMPlexSansThai_600SemiBold, IBMPlexSansThai_700Bold });
  if (!loaded && !error) return null;
  return (
    <>
      <StatusBar style="dark" />
      <Stack screenOptions={{
        headerStyle: { backgroundColor: C.bg }, headerShadowVisible: false, headerTintColor: C.ink,
        headerTitleStyle: { fontFamily: F.display, fontSize: 18 }, headerBackButtonDisplayMode: 'minimal',
        contentStyle: { backgroundColor: C.bg },
      }}>
        <Stack.Screen name="index" options={{ title: 'ทริปของฉัน', headerShown: false }} />
        <Stack.Screen name="ideas" options={{ title: 'วางทริปกับ AI', headerShown: false }} />
        <Stack.Screen name="settings" options={{ title: 'ตั้งค่า' }} />
        <Stack.Screen name="ai-key" options={{ title: 'ตั้งค่า AI' }} />
        <Stack.Screen name="plan/index" options={{ title: 'แผนจาก AI' }} />
        <Stack.Screen name="trip/[id]" options={{ title: 'ทริป', headerShown: false }} />
        <Stack.Screen name="create" options={{ headerShown: false, presentation: 'modal' }} />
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
