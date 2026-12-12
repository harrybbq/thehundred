// THE 12 PUBS OF CHRISTMAS: a pub-crawl mode with no TV, no roles and no winner. It lives entirely in
// room.settings.crawl (the host's remote is the only writer), so it needs nothing new on the server:
//  - a "drink" at a pub is an ordinary logged beer; a pub's stamp = a beer logged since WE'VE ARRIVED (`base`);
//  - every player is dealt a plain Drinker spare code by the host's remote (`codes`), which their phone redeems
//    by itself: the server only lets a phone with a card log beers;
//  - a pub's owner sends their rule as an evidence caption ("R<stop>|<rule>"); evidence only reaches the host,
//    so the rule stays hidden until the remote writes it into `stops` on arrival.
import type { GameState, Player } from './types';

export interface CrawlStop {
  name: string;
  owner: string | null;        // player id: whose pub it is (they set its rule)
  rule: string | null;         // shown from WE'VE ARRIVED
  had?: string[];              // closed pubs: who had their drink
  missed?: string[];           // closed pubs: who missed it (and faced the wheel)
}
export type CrawlPhase = 'lobby' | 'travel' | 'open' | 'closed' | 'done';
export interface Crawl {
  v: 1;
  stops: CrawlStop[];
  at: number;                  // the pub the crew is at, or heading to
  phase: CrawlPhase;           // lobby → (travel → open → closed) × 12 → done
  base: Record<string, number>;      // each player's beer count at WE'VE ARRIVED
  codes: Record<string, string>;     // player id → the spare Drinker code their phone redeems
  owed?: string[];                   // missed this pub and not yet in the wheel's queue (the remote adds them, and retries)
}

/** The Glasgow Subway inner circle from Buchanan Street, skipping St George's Cross, Kinning Park and West Street. */
export const ROUTE = ['Buchanan Street', 'Cowcaddens', 'Kelvinbridge', 'Hillhead', 'Kelvinhall', 'Partick',
  'Govan', 'Ibrox', 'Cessnock', 'Shields Road', 'Bridge Street', 'St Enoch'];

/** Fallback rules, and the suggestions on the "set the rule" screen. */
export const RULES = ['Left hand only', 'No first names', 'No pointing', 'No phones on the table', 'No saying "drink"',
  'Pinkies out', 'No swearing', 'Toast before every sip', 'No saying "Christmas"', 'Call everyone Santa',
  'Talk like a posh butler', 'No saying "pub"'];

export const newCrawl = (): Crawl => ({
  v: 1, stops: ROUTE.map(name => ({ name, owner: null, rule: null })), at: 0, phase: 'lobby', base: {}, codes: {},
});

export const crawlOf = (s: GameState | null | undefined): Crawl | null => {
  const c = s?.room?.settings?.crawl;
  return c && c.v === 1 && Array.isArray(c.stops) ? c : null;
};

/** Deal the pubs: everyone gets one before anyone gets a second; with more players than pubs, some get none. */
export function dealOwners(stops: CrawlStop[], players: Player[], rnd: () => number = Math.random): CrawlStop[] {
  const shuffle = <T,>(a: T[]) => { const b = [...a]; for (let i = b.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [b[i], b[j]] = [b[j], b[i]]; } return b; };
  if (!players.length) return stops;
  let pool: string[] = [];
  while (pool.length < stops.length) pool = pool.concat(shuffle(players.map(p => p.id)));
  const order = shuffle(stops.map((_, i) => i));
  const out = stops.map(s => ({ ...s }));
  order.forEach((stop, k) => { out[stop].owner = pool[k]; });
  return out;
}

/** Has this player had their drink at the pub that's open now? */
export const hadHere = (c: Crawl, p: Player) => p.beers > (c.base[p.id] ?? 0);

export type Light = 'done' | 'miss' | 'now' | 'wait' | 'later';
/** One player's string of lights, one per pub. */
export function lightsFor(c: Crawl, p: Player): Light[] {
  return c.stops.map((st, i) => {
    if (st.had?.includes(p.id)) return 'done';
    if (st.missed?.includes(p.id)) return 'miss';
    if (i === c.at && c.phase === 'open') return hadHere(c, p) ? 'done' : 'wait';
    if (i === c.at && c.phase === 'travel') return 'now';
    return 'later';
  });
}

export const drinksOf = (c: Crawl, p: Player) => lightsFor(c, p).filter(l => l === 'done').length;
export const firstName = (players: Player[], id: string | null | undefined) => players.find(p => p.id === id)?.name ?? null;
export const possessive = (name: string) => (/s$/i.test(name) ? `${name}'` : `${name}'s`);

/** The caption a pub's owner files so the host's remote can pick their rule up (evidence only reaches the host). */
export const ruleCaption = (stop: number, rule: string) => `R${stop}|${rule.replace(/\s+/g, ' ').trim().slice(0, 60)}`;
export const parseRuleCaption = (caption: string): { stop: number; rule: string } | null => {
  const m = /^R(\d{1,2})\|(.{1,60})$/.exec(caption ?? '');
  return m ? { stop: Number(m[1]), rule: m[2].trim() } : null;
};

/** A 1×1 JPEG: the "photo" that carries a rule (the server only takes evidence with an uploaded image). */
export function tinyJpeg(): Promise<Blob> {
  return new Promise((res, rej) => {
    const cv = document.createElement('canvas'); cv.width = 1; cv.height = 1;
    cv.getContext('2d')?.fillRect(0, 0, 1, 1);
    cv.toBlob(b => (b ? res(b) : rej(new Error('No photo'))), 'image/jpeg', 0.5);
  });
}
