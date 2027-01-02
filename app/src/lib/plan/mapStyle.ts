// Light grey Google map style for Android (iOS uses Apple's "muted" map type instead).
export const MUTED_STYLE = [
  { elementType: 'geometry', stylers: [{ color: '#F2F1ED' }] },
  { elementType: 'labels.icon', stylers: [{ visibility: 'off' }] },
  { elementType: 'labels.text.fill', stylers: [{ color: '#8A8A90' }] },
  { elementType: 'labels.text.stroke', stylers: [{ color: '#F7F6F3' }] },
  { featureType: 'poi', stylers: [{ visibility: 'off' }] },
  { featureType: 'transit', stylers: [{ visibility: 'off' }] },
  { featureType: 'road', elementType: 'geometry', stylers: [{ color: '#FFFFFF' }] },
  { featureType: 'road', elementType: 'labels', stylers: [{ visibility: 'off' }] },
  { featureType: 'administrative', elementType: 'geometry.stroke', stylers: [{ color: '#D9D7D1' }] },
  { featureType: 'water', elementType: 'geometry', stylers: [{ color: '#E1E8EB' }] },
  { featureType: 'water', elementType: 'labels', stylers: [{ visibility: 'off' }] },
];
