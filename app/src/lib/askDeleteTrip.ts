// One confirm step before a trip is deleted, used from home (long-press) and the trip's "more" tab.
import { Alert, Platform } from 'react-native';
import { deleteTrip, Trip } from './trips';

export function askDeleteTrip(t: Trip, after?: () => void) {
  const go = async () => { await deleteTrip(t.id); after?.(); };
  const msg = 'ทริปนี้จะหายจากทุกเครื่องที่ใช้บัญชีนี้ และเพื่อนที่อยู่ในทริปด้วย';
  if (Platform.OS === 'web') { if (window.confirm(`ลบ "${t.name}"?\n${msg}`)) go(); return; }
  Alert.alert(`ลบ "${t.name}"?`, msg, [{ text: 'ยกเลิก', style: 'cancel' }, { text: 'ลบทริป', style: 'destructive', onPress: go }]);
}
