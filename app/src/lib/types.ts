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
  fixed?: boolean; // the user's own: a ticket, a booking, or a part of a plan made before
};
export type ItineraryDay = { date: string; theme: string; items: ItineraryItem[] };
/** note and price come from the AI as a rough guide; the app links to live prices. */
export type Stay = { name: string; area: string; nights: string[]; note?: string; price?: string };
export type Itinerary = {
  title: string;
  start: string;
  end: string;
  stays: Stay[];
  days: ItineraryDay[];
  saved?: boolean; // came from a trip the user keeps: its rooms cover exactly the nights they say
  overnight?: string[]; // nights spent on a plane: no room needed
};

export type Profile = { travelers: string; style: string; webSearch?: boolean };

/** What is known about the trip so far, as short Thai text for the slot bar (null = not said yet). */
export type Brief = { who: string | null; when: string | null; where: string | null; budget: string | null; places: string | null };

export type Intent = {
  brief: Brief;
  /** exact = dates given or chosen; month = only a month/season; none = no time given, or asks when to go */
  when: 'exact' | 'month' | 'none';
  /** the user named or picked one city, island or region, not just a country */
  narrow: boolean;
  /** trip length the user asked for, if any */
  days: number | null;
  start: string | null;
  end: string | null;
  countries: string[];
  cities: { name: string; country: string; lat: number; lon: number }[];
};
