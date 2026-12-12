// A player's phone in a 12 Pubs room. There's no TV, so everything the crew shares shows here: the pub and whose it
// is, the rule on arrival, your string of lights, the tally, and the wheel for anyone who missed their drink.
import { useEffect, useRef, useState } from 'react';
import { errText, type Backend } from '../lib/backend';
import type { GameState, Player } from '../lib/types';
import { type Crawl, RULES, drinksOf, firstName, hadHere, lightsFor, possessive, ruleCaption, tinyJpeg } from '../lib/crawl';
import { Face, Lights, PubName, Tag, Tally, Wheel, XKey, landingLines, liveRound, ownerLabel, reasonLine } from './kit';
import { buzz } from '../phone/kit';
import { useArrivalMusic } from './music';

type RoomHook = { refresh: () => void; now: () => number };

const sentKey = (roomId: string, stop: number) => `xc-rule-${roomId}-${stop}`;
const wasSent = (roomId: string, stop: number) => { try { return localStorage.getItem(sentKey(roomId, stop)); } catch { return null; } };

export function CrawlPhone({ backend, state: s, room, crawl: c }: { backend: Backend; state: GameState; room: RoomHook; crawl: Crawl }) {
  const me = s.players.find(p => p.id === s.me.player_id) ?? null;
  const [view, setView] = useState<'home' | 'tally'>('home');
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const [seen, setSeen] = useState<string | null>(null);        // the wheel round this phone has tapped away
  const [ruleSent, setRuleSent] = useState<string | null>(() => wasSent(s.room.id, c.at));
  useEffect(() => { setRuleSent(wasSent(s.room.id, c.at)); }, [s.room.id, c.at]);
  useArrivalMusic(c);                                           // WE'VE ARRIVED: every phone blasts the theme
  useEffect(() => { if (!msg) return; const t = setTimeout(() => setMsg(''), 6000); return () => clearTimeout(t); }, [msg]);

  const act = async (action: string, args: Record<string, unknown> = {}) => {
    const r = await backend.api(action, { room_id: s.room.id, ...args });
    room.refresh();
    return r;
  };

  // The host's remote deals every phone a plain card (the server only counts drinks from a phone with one): take it.
  const code = me && !me.has_role ? c.codes[me.id] : undefined;
  const redeeming = useRef<string | null>(null);
  const [again, setAgain] = useState(0);
  useEffect(() => {
    if (!code || redeeming.current === code) return;
    redeeming.current = code;
    let t: ReturnType<typeof setTimeout> | undefined;
    act('redeem', { code }).catch(() => { redeeming.current = null; t = setTimeout(() => setAgain(n => n + 1), 4000); });   // no signal: try again
    return () => clearTimeout(t);
  }, [code, again]);   // eslint-disable-line react-hooks/exhaustive-deps

  if (!me) return <div className="xc"><div className="xc-d2">One moment</div><div className="xc-line">Finding you in the room.</div></div>;

  const stop = c.stops[c.at];
  const next = c.stops[c.at + 1];
  const round = liveRound(s);
  const owner = stop ? ownerLabel(s.players, stop.owner) : null;
  const ownerName = stop ? firstName(s.players, stop.owner) : null;
  const lights = lightsFor(c, me);
  const drinks = drinksOf(c, me);
  const pubsSoFar = c.phase === 'lobby' ? 0 : c.phase === 'travel' ? c.at : Math.min(c.stops.length, c.at + 1);

  // ---------- the wheel: the same screen on every phone ----------
  if (round && round.id !== seen) return <WheelScreen key={round.id} s={s} me={me} now={room.now} msg={msg}
    onSpin={() => { buzz(80); act('spin', { round_id: round.id }).catch(e => setMsg(errText(e))); }} onBack={() => setSeen(round.id)} />;

  // ---------- your pub is next: set the rule ----------
  if (c.phase === 'travel' && stop && stop.owner === me.id && !ruleSent && !stop.rule) {   // not if the host has typed one
    const send = async (rule: string) => {
      if (busy) return;
      setBusy(true); setMsg('');
      try {
        const url = await backend.uploadEvidence(await tinyJpeg());
        await act('submit_evidence', { image_url: url, caption: ruleCaption(c.at, rule) });
        try { localStorage.setItem(sentKey(s.room.id, c.at), rule); } catch { /* ignore */ }
        setRuleSent(rule);
      } catch (e) { setMsg(errText(e)); }
      finally { setBusy(false); }
    };
    return <RulePrompt name={me.name} pub={stop.name} at={c.at} busy={busy} msg={msg} onSend={send} />;
  }

  if (view === 'tally') return (
    <div className="xc">
      <div><div className="xc-label">{c.phase === 'lobby' ? 'Before the first pub' : c.phase === 'done' ? 'All 12 pubs done' : `Pub ${c.at + 1} of 12, ${stop.name}`}</div><div className="xc-d1">The tally</div></div>
      <Tally c={c} players={s.players} me={me.id} />
      <div className="xc-end"><XKey onClick={() => setView('home')}>Back to the pub</XKey></div>
    </div>
  );

  const had = c.phase === 'open' && hadHere(c, me);
  const missedNames = c.stops.filter(st => st.missed?.includes(me.id)).map(st => st.name);
  const mine = c.stops.map((st, i) => ({ st, i })).filter(x => x.st.owner === me.id);
  const upcoming = mine.find(x => x.i > c.at || (x.i === c.at && c.phase === 'travel'));
  const lit = s.players.reduce((n, p) => n + drinksOf(c, p), 0);

  return (
    <div className="xc">
      <div className="xc-bar">
        <Face p={me} />
        <div className="who"><div className="xc-d3">{me.name}</div><div className="xc-label">{c.phase === 'lobby' ? 'On the crawl' : `${drinks} drink${drinks === 1 ? '' : 's'} of ${pubsSoFar}`}</div></div>
        <span className="xc-chip">{s.room.code}</span>
      </div>

      {c.phase === 'lobby' && (
        <div className="xc-card now">
          <div className="xc-label">The 12 Pubs of Christmas</div>
          <div className="xc-d2">You're in</div>
          <div className="xc-line">{me.has_role ? 'Wait for the host to start the crawl. Then each pub gets an owner, and the owner sets its rule.' : 'Getting your card from the host…'}</div>
        </div>
      )}
      {c.phase === 'lobby' && <div className="xc-card"><div className="xc-label">{s.players.length} in so far</div><div className="xc-people">{s.players.map(p => <span key={p.id} className={p.has_role ? 'in' : ''}>{p.name}</span>)}</div></div>}

      {c.phase !== 'lobby' && c.phase !== 'done' && stop && (
        <div className="xc-card now">
          <div className="xc-label">{c.phase === 'travel' ? `Next: pub ${c.at + 1} of 12` : `Pub ${c.at + 1} of 12`}{owner ? `, ${owner}` : ''}</div>
          <PubName name={stop.name} />
          <div className="xc-line">
            {c.phase === 'travel' ? 'On the way. The rule shows when the crew arrives.'
              : c.phase === 'closed' ? (next ? `Last orders are done. Next stop: ${next.name}.` : 'Last orders are done. That was the last pub.')
              : next ? `Next stop: ${next.name}` : 'The last pub'}
          </div>
        </div>
      )}
      {(c.phase === 'open' || c.phase === 'closed') && stop?.rule && <Tag label={ownerName ? `${possessive(ownerName)} rule` : 'Rule of this pub'}>{stop.rule}</Tag>}

      {c.phase === 'done' && (
        <div className="xc-card now">
          <div className="xc-label">The 12 Pubs of Christmas</div>
          <div className="xc-d2">That's all 12</div>
          <div className="xc-line">The crew lit {lit} of {s.players.length * c.stops.length} lights.</div>
        </div>
      )}

      {c.phase !== 'lobby' && (
        <div className="xc-card">
          <div className="xc-row" style={{ alignItems: 'baseline' }}><span className="xc-label">Your lights</span><span className="xc-line" style={{ textAlign: 'right' }}>{drinks} of {pubsSoFar} pub{pubsSoFar === 1 ? '' : 's'}</span></div>
          <Lights lights={lights} />
          {(missedNames.length > 0 || (c.phase === 'open' && !had)) && (
            <div className="xc-line">{missedNames.length ? `You missed ${missedNames.join(', ')}. ` : ''}{c.phase === 'open' && !had ? 'Not had this one yet.' : ''}</div>
          )}
        </div>
      )}

      {c.phase === 'open' && stop && (had
        ? <div className="xc-lit" role="status"><b>{stop.name} is lit</b><span>Your drink here is in</span></div>
        : <XKey variant="berry" size="lg" disabled={busy || !me.has_role} small={me.has_role ? `Lights up ${stop.name} on your string` : 'Getting your card from the host…'}
            onClick={() => { setBusy(true); buzz(30); act('log_beer').catch(e => setMsg(errText(e))).finally(() => setBusy(false)); }}>I've had my drink</XKey>)}
      {msg && <div className="xc-err" role="alert">{msg}</div>}

      {c.phase !== 'lobby' && c.phase !== 'done' && upcoming && (
        <div className="xc-card">
          <div className="xc-label">Your pub is {upcoming.st.name}, pub {upcoming.i + 1}</div>
          <div className="xc-line">{upcoming.i === c.at && ruleSent ? `Your rule is in: "${ruleSent}". Everyone sees it when the crew arrives.` : 'You set its rule on the way there.'}</div>
        </div>
      )}

      <div className="xc-end"><XKey onClick={() => setView('tally')}>The tally</XKey></div>
    </div>
  );
}

function RulePrompt({ name, pub, at, busy, msg, onSend }: { name: string; pub: string; at: number; busy: boolean; msg: string; onSend: (rule: string) => void }) {
  const [own, setOwn] = useState('');
  const ideas = [0, 1, 2].map(k => RULES[(at * 3 + k) % RULES.length]);
  return (
    <div className="xc">
      <div className="xc-label">Your pub is next, {name}</div>
      <PubName name={pub} />
      <div style={{ fontSize: 19 }}>Set the rule everyone has to follow there.</div>
      {ideas.map(r => <XKey key={r} variant="snow" disabled={busy} onClick={() => onSend(r)}>{r}</XKey>)}
      <div className="xc-card">
        <label className="xc-label" htmlFor="xc-own">Or write your own</label>
        <input id="xc-own" className="xc-input" value={own} maxLength={60} placeholder="Type a rule" autoComplete="off" enterKeyHint="done"
          onChange={e => setOwn(e.target.value)} onKeyDown={e => { if (e.key === 'Enter' && own.trim()) onSend(own); }} />
      </div>
      <div className="xc-line">Everyone sees it when the crew arrives. Not set by then? The app picks one.</div>
      {msg && <div className="xc-err" role="alert">{msg}</div>}
      <div className="xc-end"><XKey variant="berry" size="lg" disabled={busy || !own.trim()} onClick={() => onSend(own)}>{busy ? 'Sending…' : 'Set my rule'}</XKey></div>
    </div>
  );
}

/** Someone missed their drink: every phone watches the wheel. The one at the wheel spins it on their own phone. */
export function WheelScreen({ s, me, now, msg, onSpin, onBack }: { s: GameState; me: Player | null; now: () => number; msg?: string; onSpin: () => void; onBack: () => void }) {
  const round = liveRound(s)!;
  const victim = s.players.find(p => p.id === round.victim_id) ?? null;
  const mine = !!me && victim?.id === me.id;
  // start the turn only when this phone watched the spin begin; a phone that opens later shows the wheel where it stopped
  const first = useRef(round.phase);
  const [spun, setSpun] = useState(false);
  useEffect(() => { if (round.phase === 'spinning') { const t = setTimeout(() => setSpun(true), 30); return () => clearTimeout(t); } }, [round.phase, round.spin_seq]);
  const wait = Math.max(0, Math.ceil((Date.parse(round.spin_at) - now()) / 1000));
  const idx = round.landings[0]?.idx ?? null;
  const n = (round.wheel ?? s.room.wheel ?? []).length || s.room.segments.length;
  const watching = first.current === 'waiting' || first.current === 'spinning';
  const lines = landingLines(round.landings);
  return (
    <div className="xc">
      <div className="xc-label">At the wheel</div>
      <div className="xc-bar">
        <Face p={victim} size={68} />
        <div className="who"><div className="xc-d1" style={{ fontSize: 40 }}>{mine ? 'You' : victim?.name ?? 'Everyone'}</div><div className="xc-line">{reasonLine(round.reason, mine)}</div></div>
      </div>
      <Wheel n={n} idx={round.phase === 'waiting' || (watching && !spun) ? null : idx} spin={watching && spun && round.phase !== 'waiting'} />
      {round.phase === 'waiting' && (mine
        ? <div style={{ fontSize: 19 }}>You missed your drink, so you spin. Everyone is watching on their phone.</div>
        : <div className="xc-line">Waiting for {victim?.name ?? 'them'} to spin.</div>)}
      {round.phase === 'spinning' && <div className="xc-line">It's turning…</div>}
      {round.phase === 'revealed' && <Tag label="It landed on">{lines.map((l, i) => <div key={i}>{l}</div>)}</Tag>}
      {round.phase === 'revealed' && <div style={{ fontSize: 19 }}>{mine ? 'Do it now. Everyone is watching.' : `${victim?.name ?? 'They'} ${victim ? 'does' : 'do'} it now. Go and watch.`}</div>}
      {round.phase === 'saved' && <Tag label="It landed on">Saved</Tag>}
      {msg && <div className="xc-err" role="alert">{msg}</div>}
      <div className="xc-end">
        {round.phase === 'waiting' && mine && <XKey variant="berry" size="lg" disabled={wait > 0} onClick={onSpin}>{wait > 0 ? `Spin in ${wait}` : 'Spin the wheel'}</XKey>}
        {(round.phase === 'revealed' || round.phase === 'saved') && <XKey onClick={onBack}>Back to the pub</XKey>}
      </div>
    </div>
  );
}
