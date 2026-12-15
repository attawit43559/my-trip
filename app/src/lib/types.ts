export type ChatMsg = { role: 'user' | 'assistant'; text: string; at: number };

export type ItineraryItem = {
  time: string | null;
  name: string;
  place_query: string;
  type: 'transport' | 'sight' | 'food' | 'rest' | 'hotel';
  note?: string;
  rain_alt?: string | null;
  lat?: number | null;
  lon?: number | null;
};
export type ItineraryDay = { date: string; theme: string; items: ItineraryItem[] };
export type Itinerary = {
  title: string;
  start: string;
  end: string;
  stays: { name: string; area: string; nights: string[] }[];
  days: ItineraryDay[];
};

export type Profile = { travelers: string; style: string; webSearch?: boolean };

export type Intent = {
  start: string | null;
  end: string | null;
  countries: string[];
  cities: { name: string; country: string; lat: number; lon: number }[];
};
