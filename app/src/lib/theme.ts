// Travel-poster look (design B): white sheets over an illustrated destination,
// deep navy ink, one red accent, and a colour per kind of stop.
export const C = {
  bg: '#FFFFFF', card: '#FFFFFF', ink: '#14213D', muted: '#56607A', line: '#E6E8EF',
  soft: '#EEF0F6', accent: '#D63A4A', accentSoft: '#FFE9EA', user: '#14213D', danger: '#B3261E',
};

// One colour + soft tint per item type (kept from the old My Trip idea of colour by category).
export const CAT: Record<string, { c: string; soft: string; label: string }> = {
  sight: { c: '#2C7A2B', soft: '#E2F5E2', label: 'เที่ยว' },
  food: { c: '#A85400', soft: '#FFF0DC', label: 'กิน' },
  transport: { c: '#18767F', soft: '#E2F3F4', label: 'เดินทาง' },
  hotel: { c: '#6A3A86', soft: '#F1E5F6', label: 'ที่พัก' },
  rest: { c: '#56607A', soft: '#EEF0F6', label: 'พัก' },
};

// Fonts are loaded in app/_layout.tsx. Kanit for titles and numbers, Sarabun for text.
export const F = {
  body: 'Sarabun_400Regular', medium: 'Sarabun_600SemiBold', bold: 'Sarabun_700Bold',
  display: 'Kanit_600SemiBold', displayBold: 'Kanit_700Bold',
};
