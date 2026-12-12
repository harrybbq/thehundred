// The 12 Pubs kit (src/styles/crawl.css, classes prefixed xc-): a Christmas look for a pub crawl run from phones.
// Same rules as the phone kit: 64px+ keys, 16px+ text, one decision per screen, a second tap within 600ms is ignored.
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import type { GameState, Landing, Player, Round } from '../lib/types';
import { initials } from '../lib/util';
import { type Crawl, type Light, firstName, lightsFor, possessive } from '../lib/crawl';

export function XKey({ children, small, onClick, variant = 'pine', size = '', disabled, className = '' }: {
  children: ReactNode; small?: ReactNode; onClick?: () => void; variant?: 'berry' | 'gold' | 'pine' | 'ghost' | 'snow';
  size?: '' | 'lg' | 'md'; disabled?: boolean; className?: string;
}) {
  const last = useRef(0);
  return (
    <button type="button" disabled={disabled} className={`xc-key ${variant} ${size} ${className}`}
      onClick={() => { const t = Date.now(); if (t - last.current < 600) return; last.current = t; onClick?.(); }}>
      <span>{children}</span>{small && <small>{small}</small>}
    </button>
  );
}

/** Two taps for anything that can't be taken back (no browser dialogs). */
export function XConfirm({ children, confirm = 'Tap again to confirm', onConfirm, variant = 'ghost', disabled }: {
  children: ReactNode; confirm?: string; onConfirm: () => void; variant?: 'berry' | 'gold' | 'pine' | 'ghost'; disabled?: boolean;
}) {
  const [armed, setArmed] = useState(false);
  useEffect(() => { if (!armed) return; const t = setTimeout(() => setArmed(false), 4000); return () => clearTimeout(t); }, [armed]);
  return <XKey variant={armed ? 'berry' : variant} disabled={disabled} onClick={() => { if (armed) { setArmed(false); onConfirm(); } else setArmed(true); }}>{armed ? confirm : children}</XKey>;
}

export function Face({ p, size = 52 }: { p: { name: string; selfie_url?: string | null } | null | undefined; size?: number }) {
  const style: CSSProperties = { width: size, height: size, fontSize: Math.round(size * 0.44) };
  if (!p) return <span className="xc-face" style={style} />;
  return p.selfie_url ? <img className="xc-face" style={style} src={p.selfie_url} alt="" draggable={false} />
    : <span className="xc-face" style={style} aria-hidden="true">{initials(p.name).slice(0, 1)}</span>;
}

/** A string of fairy lights: one bulb per pub. */
export function Lights({ lights }: { lights: Light[] }) {
  return <div className="xc-lights" role="img" aria-label={`${lights.filter(l => l === 'done').length} of ${lights.length} pubs lit`}>{lights.map((l, i) => <i key={i} className={l} />)}</div>;
}

/** A pub's name, sized so its longest word always fits the card. */
export function PubName({ name, max = 48 }: { name: string; max?: number }) {
  const longest = Math.max(...name.split(/\s+/).map(w => w.length));
  return <div className="xc-pub" style={{ ['--L' as string]: longest, ['--max' as string]: `${max}px` }}>{name}</div>;
}

/** The rule on a gift tag. */
export function Tag({ label, children, small }: { label: string; children: ReactNode; small?: boolean }) {
  return <div className={`xc-tag ${small ? 'small' : ''}`}><i aria-hidden="true" /><div className="xc-tag-l">{label}</div><div className="xc-tag-t">{children}</div></div>;
}

export const ownerLabel = (players: Player[], id: string | null | undefined) => { const n = firstName(players, id); return n ? `${possessive(n)} pub` : null; };

/** THE TALLY: every player's string of lights, one row each. */
export function Tally({ c, players, me }: { c: Crawl; players: Player[]; me?: string | null }) {
  const missed = c.stops.reduce((n, s) => n + (s.missed?.length ?? 0), 0);
  return (
    <>
      <div className="xc-card xc-tally">
        {players.map(p => (
          <div key={p.id} className={`xc-trow ${p.id === me ? 'me' : ''}`}>
            <span className="nm">{p.name}</span>
            <Lights lights={lightsFor(c, p)} />
          </div>
        ))}
        {!players.length && <div className="xc-line">Nobody has joined yet.</div>}
      </div>
      <div className="xc-legend"><span><i className="done" />had it</span><span><i className="miss" />missed</span><span><i className="wait" />still to drink</span></div>
      <div className="xc-card">
        <div className="xc-d4 xc-coral">{missed} missed drink{missed === 1 ? '' : 's'}</div>
        <div className="xc-line">Miss a pub and you face the wheel before the crew moves on.</div>
      </div>
    </>
  );
}

const WEDGES = ['#c8202f', '#f7f2e6', '#1f4a3d', '#f0c04f', '#1f4a3d'];
/** The wheel, pointer at the top. It only ever turns (transform), and stands still with reduced motion. */
export function Wheel({ n, idx, spin }: { n: number; idx: number | null; spin: boolean }) {
  const seg = 360 / Math.max(2, n);
  const r = 122, c = 130;
  const pt = (deg: number) => { const a = (deg - 90) * Math.PI / 180; return `${(c + r * Math.cos(a)).toFixed(1)} ${(c + r * Math.sin(a)).toFixed(1)}`; };
  const to = idx == null ? 0 : (spin ? 360 * 5 : 0) + 360 - (idx + 0.5) * seg;
  return (
    <div className="xc-wheel">
      <svg viewBox="0 0 260 260" className={spin ? 'spin' : ''} style={{ transform: `rotate(${to}deg)` }} role="img" aria-label="The wheel">
        {Array.from({ length: Math.max(2, n) }, (_, i) => {
          // never two neighbours the same colour, even where the last wedge meets the first
          const fill = i === n - 1 && WEDGES[i % 5] === WEDGES[0] ? WEDGES[3] : WEDGES[i % 5];
          return <path key={i} d={`M${c} ${c} L${pt(i * seg)} A${r} ${r} 0 0 1 ${pt((i + 1) * seg)} Z`} fill={fill} stroke="#06140f" strokeWidth="2" />;
        })}
        <circle cx={c} cy={c} r={r} fill="none" stroke="#f0c04f" strokeWidth="5" />
        <circle cx={c} cy={c} r="20" fill="#0e2a24" stroke="#f0c04f" strokeWidth="5" />
      </svg>
      <svg className="ptr" viewBox="0 0 40 34" aria-hidden="true"><path d="M2 2h36L20 32Z" fill="#f7f2e6" stroke="#06140f" strokeWidth="3" strokeLinejoin="round" /></svg>
    </div>
  );
}

/** What the wheel said, one line per landing (a "spin again" lands more than once). */
export const landingLines = (ls: Landing[]) => ls.map(l =>
  l.kind === 'safe' ? 'Safe' : l.kind === 'again' ? `Spin again, ×${l.mult * 2}` : l.mult > 1 ? `${l.text} ×${l.mult}` : l.text);

/** "Missed Hillhead" (the queue's reason) → "Missed their drink at Hillhead". */
export const reasonLine = (reason: string, mine: boolean) =>
  /^Missed /.test(reason) ? `Missed ${mine ? 'your' : 'their'} drink at ${reason.slice(7)}` : reason;

/** How long the wheel turns on every phone before the host's remote tells the server it has landed. */
export const SPIN_MS = 5200;

/** Is this round still playing out (something for every phone to watch)? */
export const liveRound = (s: GameState): Round | null => (s.round && ['waiting', 'spinning', 'revealed', 'saved'].includes(s.round.phase) ? s.round : null);
