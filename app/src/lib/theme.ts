// Modern minimal look (round 5): white, near-black ink, one red accent, thin grey lines,
// line-art pictures and frosted-glass bars. Every screen reads its colours and fonts from here.
export const C = {
  bg: '#FFFFFF', card: '#FFFFFF', ink: '#111111', muted: '#6B6B70', line: '#EDEDEF',
  soft: '#F4F4F5', art: '#F4F1EC', accent: '#FF5A4E', accentSoft: '#FFEDEB', accentInk: '#C42D22',
  user: '#111111', danger: '#B3261E',
};

// One colour + soft tint per item type (used by the item form chips and map pins).
export const CAT: Record<string, { c: string; soft: string; label: string }> = {
  sight: { c: '#2C7A2B', soft: '#E2F5E2', label: 'เที่ยว' },
  food: { c: '#A85400', soft: '#FFF0DC', label: 'กิน' },
  transport: { c: '#18767F', soft: '#E2F3F4', label: 'เดินทาง' },
  hotel: { c: '#6A3A86', soft: '#F1E5F6', label: 'ที่พัก' },
  rest: { c: '#6B6B70', soft: '#F4F4F5', label: 'พัก' },
};

// IBM Plex Sans Thai, loaded in app/_layout.tsx.
export const F = {
  body: 'IBMPlexSansThai_400Regular', medium: 'IBMPlexSansThai_500Medium', bold: 'IBMPlexSansThai_600SemiBold',
  display: 'IBMPlexSansThai_600SemiBold', displayBold: 'IBMPlexSansThai_700Bold',
};
