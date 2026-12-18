// Exchange rates (to THB) and bill-splitting maths for trip expenses.
import { useEffect, useState } from 'react';
import { loadJSON, saveJSON } from './storage';
import { Expense } from './trips';

export const CURRENCIES: [string, string][] = [['THB', 'บาท'], ['JPY', 'เยน'], ['KRW', 'วอน'], ['CNY', 'หยวน'], ['TWD', 'ดอลลาร์ไต้หวัน'], ['USD', 'ดอลลาร์'], ['EUR', 'ยูโร'], ['GBP', 'ปอนด์'], ['CHF', 'ฟรังก์'], ['SGD', 'ดอลลาร์สิงคโปร์'], ['HKD', 'ดอลลาร์ฮ่องกง'], ['VND', 'ดอง'], ['MYR', 'ริงกิต']];
export const curName = (c: string) => CURRENCIES.find(x => x[0] === c)?.[1] ?? c;

type Rates = { at: number; thbPer: Record<string, number> };
const KEY = 'fx:thb';

/** THB value of one unit of each currency, refreshed at most every 6 hours, cached for offline use. */
export function useRates() {
  const [rates, setRates] = useState<Rates | null>(null);
  useEffect(() => {
    let live = true;
    loadJSON<Rates | null>(KEY, null).then(async cached => {
      if (cached && live) setRates(cached);
      if (cached && Date.now() - cached.at < 6 * 3600e3) return;
      try {
        const r = await fetch('https://open.er-api.com/v6/latest/THB').then(r => r.json());
        const thbPer: Record<string, number> = { THB: 1 };
        for (const [c, v] of Object.entries(r.rates ?? {})) if (typeof v === 'number' && v > 0) thbPer[c] = 1 / v;
        const next = { at: Date.now(), thbPer };
        await saveJSON(KEY, next);
        if (live) setRates(next);
      } catch { /* offline: keep cached */ }
    });
    return () => { live = false; };
  }, []);
  return rates;
}

export const toTHB = (e: Pick<Expense, 'amount' | 'cur'>, rates: Rates | null) =>
  e.cur === 'THB' ? e.amount : rates?.thbPer[e.cur] ? e.amount * rates.thbPer[e.cur] : null;

export function fmt(n: number, cur = 'THB') {
  const digits = ['JPY', 'KRW', 'VND'].includes(cur) || Math.abs(n) >= 1000 ? 0 : 2;
  return `${n.toLocaleString('th-TH', { minimumFractionDigits: 0, maximumFractionDigits: digits })} ${curName(cur)}`;
}

/** Totals per person in THB and the fewest transfers that settle the bill. */
export function settle(expenses: Expense[], people: string[], rates: Rates | null) {
  const paid: Record<string, number> = {}, share: Record<string, number> = {};
  people.forEach(p => { paid[p] = 0; share[p] = 0; });
  let total = 0; const missing = new Set<string>();
  for (const e of expenses) {
    const v = toTHB(e, rates);
    if (v === null) { missing.add(e.cur); continue; }
    const who = (e.split?.length ? e.split : people).filter(p => p in share);
    if (!who.length) continue;
    total += v;
    paid[e.by] = (paid[e.by] ?? 0) + v;
    who.forEach(p => { share[p] += v / who.length; });
  }
  const bal = people.map(p => ({ p, b: (paid[p] ?? 0) - share[p] }));
  const pay = bal.filter(x => x.b < -0.5).sort((a, b) => a.b - b.b), get = bal.filter(x => x.b > 0.5).sort((a, b) => b.b - a.b);
  const moves: { from: string; to: string; amount: number }[] = [];
  let i = 0, j = 0;
  while (i < pay.length && j < get.length) {
    const amt = Math.min(-pay[i].b, get[j].b);
    moves.push({ from: pay[i].p, to: get[j].p, amount: amt });
    pay[i].b += amt; get[j].b -= amt;
    if (pay[i].b > -0.5) i++;
    if (get[j].b < 0.5) j++;
  }
  return { total, paid, share, moves, missing: [...missing] };
}
