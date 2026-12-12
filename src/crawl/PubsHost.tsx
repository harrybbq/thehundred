// /pubs: the host's remote for THE 12 PUBS OF CHRISTMAS. One phone runs the crawl (no TV): it starts the room, deals
// the pubs, opens and closes each one, and sends anyone who missed their drink to the wheel. It is also the only
// writer of room.settings.crawl, and it does the small jobs the TV does at a party (see the effects below).
// MY PHONE shows the host's own player screen in the same page, so the remote's jobs keep running.
import { useEffect, useRef, useState } from 'react';
import { errText, getBackend } from '../lib/backend';
import { useRoom, useTicker } from '../lib/useRoom';
import type { Evidence, GameState, Player } from '../lib/types';
import { type Crawl, RULES, crawlOf, dealOwners, drinksOf, firstName, hadHere, newCrawl, parseRuleCaption, possessive } from '../lib/crawl';
import { Face, Lights, PubName, SPIN_MS, Tag, Tally, XConfirm, XKey, landingLines, liveRound, ownerLabel, reasonLine } from './kit';
import { PhoneApp } from '../phone/PhoneApp';
import { QR } from '../components/ui';
import { useArrivalMusic } from './music';

const backend = getBackend('host');
const ROOM_KEY = 'thehundred-pubs-room';
const saved = () => { try { return localStorage.getItem(ROOM_KEY); } catch { return null; } };

export function PubsHost() {
  const [phase, setPhase] = useState<'loading' | 'login' | 'ready'>('loading');
  const [code, setCodeState] = useState<string | null>(() => (new URLSearchParams(location.search).get('room') ?? saved())?.toUpperCase() ?? null);
  const setCode = (c: string | null) => {
    setCodeState(c);
    try { if (c) localStorage.setItem(ROOM_KEY, c); else localStorage.removeItem(ROOM_KEY); } catch { /* ignore */ }
  };
  useEffect(() => {
    (async () => {
      try { const uid = await backend.userId(); setPhase(uid && !(await backend.isAnonymous()) ? 'ready' : 'login'); }
      catch { setPhase('login'); }
    })();
  }, []);
  if (phase === 'loading') return <div className="xc"><div className="xc-d2">One moment</div></div>;
  if (phase === 'login') return <Login onDone={() => setPhase('ready')} />;
  if (!code) return <Start onRoom={setCode} onSignOut={async () => { await backend.signOut(); setPhase('login'); }} />;
  return <Remote code={code} onLeave={() => setCode(null)} />;
}

function Login({ onDone }: { onDone: () => void }) {
  const [email, setEmail] = useState('');
  const [pw, setPw] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const go = async (signup: boolean) => {
    if (busy) return;
    setBusy(true); setMsg('');
    try { await (signup ? backend.signUpHost(email.trim(), pw) : backend.signInHost(email.trim(), pw)); onDone(); }
    catch (e) { setMsg(errText(e)); }
    finally { setBusy(false); }
  };
  return (
    <form className="xc" onSubmit={e => { e.preventDefault(); go(false); }}>
      <div className="xc-label">The 12 Pubs of Christmas</div>
      <div className="xc-d1">Host login</div>
      <div className="xc-line">Only the host logs in. Everyone else joins with the room code.</div>
      <label className="xc-label" htmlFor="xc-email">Email</label>
      <input id="xc-email" className="xc-input" type="email" value={email} onChange={e => setEmail(e.target.value)} autoComplete="username" required />
      <label className="xc-label" htmlFor="xc-pw">Password</label>
      <input id="xc-pw" className="xc-input" type="password" value={pw} onChange={e => setPw(e.target.value)} autoComplete="current-password" required minLength={6} />
      {msg && <div className="xc-err" role="alert">{msg}</div>}
      <div className="xc-end">
        <button type="submit" className="xc-key berry lg" disabled={busy}><span>Log in</span></button>
        <XKey variant="ghost" disabled={busy || !email || pw.length < 6} onClick={() => go(true)}>Create a host account</XKey>
        <a className="xc-key ghost" href="/" style={{ textDecoration: 'none' }}><span>Back to the main menu</span></a>
      </div>
    </form>
  );
}

function Start({ onRoom, onSignOut }: { onRoom: (code: string) => void; onSignOut: () => void }) {
  const [old, setOld] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const create = async () => {
    if (busy) return;
    setBusy(true); setMsg('');
    try {
      // no deadline and no target in this mode: the room just has to stay open all day (drinks stop at the deadline)
      const r = await backend.api<{ room_id: string; code: string }>('create_room',
        { deadline_at: new Date(Date.now() + 36 * 3600e3).toISOString(), target: 9999, settings: { crawl: newCrawl() } });
      onRoom(r.code);
    } catch (e) { setMsg(errText(e)); setBusy(false); }
  };
  return (
    <div className="xc">
      <div className="xc-label">Glasgow subway, 12 stops</div>
      <div className="xc-d1">The 12 pubs of Christmas</div>
      <div className="xc-line">You run it from this phone. Everyone else joins with a room code, sets the rule at their own pub, and lights a bulb for every drink.</div>
      {msg && <div className="xc-err" role="alert">{msg}</div>}
      <div className="xc-end">
        <XKey variant="berry" size="lg" disabled={busy} onClick={create}>{busy ? 'Opening the room…' : 'Start a new crawl'}</XKey>
        <div className="xc-card">
          <label className="xc-label" htmlFor="xc-old">Already running one? Type its room code</label>
          <div className="xc-row">
            <input id="xc-old" className="xc-input" value={old} maxLength={4} autoCapitalize="characters" autoComplete="off" placeholder="ABCD"
              onChange={e => setOld(e.target.value.toUpperCase().replace(/[^A-Z]/g, '').slice(0, 4))} />
            <XKey variant="gold" disabled={old.length < 4} onClick={() => onRoom(old)}>Open it</XKey>
          </div>
        </div>
        <XKey variant="ghost" onClick={onSignOut}>Sign out</XKey>
      </div>
    </div>
  );
}

type View = 'main' | 'orders' | 'tally' | 'players' | 'rules';

function Remote({ code, onLeave }: { code: string; onLeave: () => void }) {
  const room = useRoom(backend, code);
  useTicker(500);
  const { state: s, error } = room;
  const [crawl, setCrawl] = useState<Crawl | null>(null);     // the remote's copy: it is the only writer
  const [view, setView] = useState<View>('main');
  const [mine, setMine] = useState(false);                    // MY PHONE: the host's own player screen
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const [stuck, setStuck] = useState(false);                  // calling the next one up failed: wait for the host's tap
  const [tick, setTick] = useState(0);                        // nudges a job to try again after a failed call
  const crawlRef = useRef<Crawl | null>(null);
  const saving = useRef<Promise<unknown>>(Promise.resolve());
  const pending = useRef(0);                                  // saves queued or in flight
  const lastSave = useRef(0);
  const retry = (ms = 4000) => { setTimeout(() => setTick(t => t + 1), ms); };

  const serverCrawl = crawlOf(s);
  useArrivalMusic(crawl);
  // The remote's copy leads. It takes the server's copy at the start, and again whenever it has been quiet for a
  // while and the two differ (the host opened the room on another phone).
  useEffect(() => {
    if (!serverCrawl) return;
    const first = !crawlRef.current;
    if (!first && (pending.current > 0 || Date.now() - lastSave.current < 6000)) return;
    if (first || JSON.stringify(serverCrawl) !== JSON.stringify(crawlRef.current)) { crawlRef.current = serverCrawl; setCrawl(serverCrawl); }
  }, [serverCrawl]);
  useEffect(() => { if (!msg) return; const t = setTimeout(() => setMsg(''), 7000); return () => clearTimeout(t); }, [msg]);

  const roomId = s?.room?.id;
  const api = <T,>(action: string, args: Record<string, unknown> = {}) => backend.api<T>(action, { room_id: roomId, ...args });
  /** Change the crawl and save it. Saves run one after another, each on top of the last one the server took: if the
   *  server doesn't take it (no signal), nothing changes here either and the caller hears about it. */
  const save = (mut: (c: Crawl) => Crawl, extra: Record<string, unknown> = {}) => {
    const run = async () => {
      try {
        if (!crawlRef.current) return;
        const next = mut(crawlRef.current);
        await api('update_settings', { settings: { crawl: next }, ...extra });
        crawlRef.current = next; setCrawl(next); lastSave.current = Date.now();
        room.refresh();
      } finally { pending.current--; }
    };
    pending.current++;
    const p = saving.current.then(run, run);
    saving.current = p.catch(() => undefined);
    return p;
  };
  const guard = async (fn: () => Promise<unknown>) => {
    if (busy) return;
    setBusy(true); setMsg('');
    try { await fn(); } catch (e) { setMsg(errText(e)); } finally { setBusy(false); room.refresh(); }
  };

  // ---- job 1: deal every new phone a plain card, so the server counts its drinks ----
  const dealing = useRef(false);
  const need = s && crawl ? s.players.filter(p => !p.has_role && !crawl.codes[p.id]).map(p => p.id).join(',') : '';
  useEffect(() => {
    if (!need || dealing.current) return;
    dealing.current = true;
    const ids = need.split(',').slice(0, 5);
    api<{ codes: string[] }>('spare_codes', { n: ids.length })
      .then(r => save(c => ({ ...c, codes: { ...c.codes, ...Object.fromEntries(ids.map((id, i) => [id, r.codes[i]]).filter(x => x[1])) } })))
      .then(() => retry(50), e => { setMsg(errText(e)); retry(); })      // more may be waiting; a failed deal tries again
      .finally(() => { dealing.current = false; });
  }, [need, tick]);   // eslint-disable-line react-hooks/exhaustive-deps

  // ---- job 2: the wheel has turned on every phone: tell the server it has landed ----
  const round = s ? liveRound(s) : null;
  const spinKey = crawl && round?.phase === 'spinning' ? `${round.id}:${round.spin_seq}` : '';   // only in a 12 Pubs room: a party room has a TV for this
  useEffect(() => {
    if (!spinKey) return;
    const seq = Number(spinKey.split(':')[1]);
    const t = setTimeout(() => { api('round_revealed', { spin_seq: seq }).then(() => room.refresh()).catch(() => undefined); }, SPIN_MS);
    return () => clearTimeout(t);
  }, [spinKey]);   // eslint-disable-line react-hooks/exhaustive-deps

  // ---- job 3: once a pub is closed, whoever is waiting is called to the wheel one after another ----
  const queued = s?.queue.length ?? 0;
  const calling = !!crawl && (crawl.phase === 'closed' || crawl.phase === 'done') && !round && queued > 0 && !stuck;
  const callBusy = useRef(false);
  useEffect(() => {
    if (!calling) return;
    const t = setTimeout(() => {
      if (callBusy.current) return;
      callBusy.current = true;
      api('call_next').then(() => room.refresh()).catch(e => { setStuck(true); setMsg(errText(e)); }).finally(() => { callBusy.current = false; });
    }, 900);
    return () => clearTimeout(t);
  }, [calling, queued]);   // eslint-disable-line react-hooks/exhaustive-deps

  // ---- job 4: everyone who missed this pub goes in the wheel's queue, one at a time, retried until they're all in ----
  const owed = crawl?.owed ?? [];
  const owing = useRef(false);
  useEffect(() => {
    if (!crawl || !s || !owed.length || owing.current) return;
    owing.current = true;
    const id = owed[0];
    const reason = `Missed ${crawl.stops[crawl.at]?.name ?? 'a pub'}`;
    const there = s.queue.some(q => q.player_id === id && q.reason === reason) || (round?.victim_id === id && round.reason === reason)
      || !s.players.some(p => p.id === id);                              // already queued, at the wheel now, or gone
    (there ? Promise.resolve() : api('queue_add', { player_id: id, reason }))
      .then(() => save(k => ({ ...k, owed: (k.owed ?? []).filter(x => x !== id) })))
      .then(() => retry(50), e => { setMsg(errText(e)); retry(); })
      .finally(() => { owing.current = false; });
  }, [owed.join(','), tick]);   // eslint-disable-line react-hooks/exhaustive-deps

  if (!s) return <div className="xc"><div className="xc-d2">{error ? "Can't connect" : 'One moment'}</div>{error && <div className="xc-err">{error}</div>}<div className="xc-end"><XKey variant="ghost" onClick={onLeave}>Leave this room</XKey></div></div>;
  if (s.error === 'no_room' || !s.me.is_host) return (
    <div className="xc"><div className="xc-d2">Not your room</div><div className="xc-line">Room {code} is gone, or it belongs to another host.</div>
      <div className="xc-end"><XKey variant="berry" size="lg" onClick={onLeave}>Start again</XKey></div></div>
  );
  if (!crawl) return (
    <div className="xc"><div className="xc-d2">Not a 12 Pubs room</div><div className="xc-line">Room {code} is a party room. Run it from the TV screen.</div>
      <div className="xc-end"><XKey variant="berry" size="lg" onClick={onLeave}>Start a new crawl</XKey></div></div>
  );

  const c = crawl;
  const players = s.players;
  const stop = c.stops[c.at];
  const next = c.stops[c.at + 1];
  const owner = stop ? ownerLabel(players, stop.owner) : null;
  const ownerName = stop ? firstName(players, stop.owner) : null;
  const ruleFor = (stopIdx: number, ev: Evidence[]) => [...ev].reverse().map(e => (e.hidden ? null : parseRuleCaption(e.caption))).find(r => r && r.stop === stopIdx)?.rule ?? null;
  const sentRule = ruleFor(c.at, s.evidence);
  const hideRules = (stopIdx: number) => Promise.all(s.evidence.filter(e => !e.hidden && parseRuleCaption(e.caption)?.stop === stopIdx)
    .map(e => api('hide_evidence', { evidence_id: e.id }).catch(() => undefined)));

  // ---------- the host's moves ----------
  const startCrawl = () => guard(() => save(k => ({ ...k, stops: dealOwners(k.stops, players), at: 0, phase: 'travel' }),
    { status: 'live', deadline_at: new Date(Date.now() + 36 * 3600e3).toISOString() }));   // drinks stop at the deadline: keep it a day and a half away
  const arrive = () => guard(async () => {
    const rule = stop.rule ?? sentRule ?? RULES[c.at % RULES.length];   // the host's own (typed in Rules) wins over the owner's
    await save(k => ({ ...k, phase: 'open', base: Object.fromEntries(players.map(p => [p.id, p.beers])),
      stops: k.stops.map((st, i) => (i === k.at ? { ...st, rule } : st)) }));
    await hideRules(c.at);
  });
  const lastOrders = (letOff: string[]) => guard(async () => {
    const had = players.filter(p => hadHere(c, p) || letOff.includes(p.id)).map(p => p.id);
    const missed = players.filter(p => !had.includes(p.id)).map(p => p.id);
    await save(k => ({ ...k, phase: 'closed', owed: missed, stops: k.stops.map((st, i) => (i === k.at ? { ...st, had, missed } : st)) }));
    setView('main');
    setStuck(false);
  });
  const onward = () => guard(() => save(k => (k.at + 1 >= k.stops.length ? { ...k, phase: 'done', owed: [] } : { ...k, at: k.at + 1, phase: 'travel', owed: [] })));

  const top = (
    <div className="xc-bar">
      <span className="xc-chip host">Host</span>
      <div className="who xc-line">Room {s.room.code}</div>
      <button type="button" className="xc-chip" style={{ minHeight: 64 }} onClick={() => setMine(true)}>My phone</button>
    </div>
  );
  const nav = <div className="xc-row"><XKey onClick={() => setView('tally')}>Tally</XKey><XKey onClick={() => setView('players')}>Players</XKey><XKey onClick={() => setView('rules')}>Rules</XKey></div>;
  const back = <div className="xc-end"><XKey onClick={() => setView('main')}>Back</XKey></div>;
  const err = msg && <div className="xc-err" role="alert">{msg}</div>;

  let body: JSX.Element;
  if (view === 'tally') body = (
    <div className="xc">
      <div><div className="xc-label">{c.phase === 'lobby' ? 'Before the first pub' : c.phase === 'done' ? 'All 12 pubs done' : `Pub ${c.at + 1} of 12, ${stop.name}`}</div><div className="xc-d1">The tally</div></div>
      <Tally c={c} players={players} />
      {back}
    </div>
  );
  else if (view === 'players') body = <PlayersView players={players} c={c} busy={busy} err={err} back={back}
    onKick={id => guard(() => api('kick', { player_id: id }))}
    onRejoin={(p, ok) => guard(() => api('decide_rejoin', { player_id: p.id, approve: ok, code: String(p.rejoin_code ?? '') }))} />;
  else if (view === 'rules') body = <RulesView c={c} players={players} busy={busy} err={err} back={back}
    onSave={(i, rule, own) => guard(async () => {
      await save(k => ({ ...k, stops: k.stops.map((st, j) => (j === i ? { ...st, rule: rule || null, owner: own || null } : st)) }));
      if (rule) await hideRules(i);                          // the host's rule replaces whatever the owner sent
    })} />;
  else if (view === 'orders' && c.phase === 'open') body = <LastOrders c={c} players={players} busy={busy} err={err} next={next?.name ?? null}
    onBack={() => setView('main')} onConfirm={lastOrders} />;
  else if (c.phase === 'lobby') {
    const url = `${location.origin}/join/${s.room.code}?pubs`;
    body = (
      <div className="xc">
        {top}
        <div className="xc-card now">
          <div className="xc-label">Everyone joins with this code</div>
          <div className="xc-code">{s.room.code}</div>
          <QR text={url} className="xc-qr" />
          <div className="xc-line" style={{ textAlign: 'center', overflowWrap: 'anywhere' }}>{`${location.host}/join`}</div>
        </div>
        <div className="xc-card">
          <div className="xc-label">{players.length} in so far</div>
          <div className="xc-people">{players.map(p => <span key={p.id} className={p.has_role ? 'in' : ''}>{p.name}</span>)}</div>
          <div className="xc-line">Join yourself with MY PHONE. Starting deals the 12 pubs out among whoever is in.</div>
        </div>
        {err}
        <div className="xc-end">
          <XKey variant="berry" size="lg" disabled={busy || players.length < 2} small={players.length < 2 ? 'Needs at least 2 players' : `${players.length} players, 12 pubs`} onClick={startCrawl}>Start the crawl</XKey>
          <XConfirm onConfirm={onLeave} confirm="Tap again to leave">Leave this room</XConfirm>
        </div>
      </div>
    );
  } else if (c.phase === 'done') {
    const lit = players.reduce((n, p) => n + drinksOf(c, p), 0);
    body = (
      <div className="xc">
        {top}
        <div className="xc-card now"><div className="xc-label">The 12 Pubs of Christmas</div><div className="xc-d2">That's all 12</div>
          <div className="xc-line">The crew lit {lit} of {players.length * c.stops.length} lights.</div></div>
        <WheelPanel s={s} busy={busy} stuck={stuck} now={room.now} api={api} guard={guard} retry={() => setStuck(false)} />
        {err}
        <div className="xc-end">{nav}<XConfirm onConfirm={onLeave} confirm="Tap again to leave">Leave this room</XConfirm></div>
      </div>
    );
  } else {
    const drank = players.filter(p => hadHere(c, p));
    const todo = players.filter(p => !hadHere(c, p));
    const missedAll = c.stops.reduce((n, st) => n + (st.missed?.length ?? 0), 0);
    // busy while anyone is owed to the wheel, queued or at it; and for a moment after a save, until the queue shows here
    const wheelBusy = !!round || queued > 0 || owed.length > 0 || Date.now() - lastSave.current < 3000;
    body = (
      <div className="xc">
        {top}
        <div className="xc-card now">
          <div className="xc-label">{c.phase === 'travel' ? `Next: pub ${c.at + 1} of 12` : `Pub ${c.at + 1} of 12`}{owner ? `, ${owner}` : ''}</div>
          <PubName name={stop.name} />
          <Lights lights={c.stops.map((_, i) => (i < c.at || (i === c.at && c.phase === 'closed') ? 'done' : i === c.at ? 'now' : 'later'))} />
          <div className="xc-line">{c.phase === 'closed' ? 'Last orders are done.' : next ? `Next stop: ${next.name}` : 'The last pub'}</div>
        </div>

        {c.phase === 'travel' && (
          <div className="xc-card">
            <div className="xc-label">The rule</div>
            <div className="xc-line">{stop.rule ? 'You set one in Rules. Everyone sees it when you arrive.'
              : sentRule ? `${ownerName ?? 'The owner'} has set it. Everyone sees it when you arrive.`
              : ownerName ? `${ownerName} is being asked for it now. If they don't set one, the app picks.` : 'Nobody owns this pub, so the app picks one.'}</div>
          </div>
        )}
        {(c.phase === 'open' || c.phase === 'closed') && stop.rule && <Tag label={ownerName ? `${possessive(ownerName)} rule` : 'Rule of this pub'}>{stop.rule}</Tag>}
        {c.phase === 'open' && (
          <div className="xc-card">
            <div className="xc-row" style={{ alignItems: 'baseline' }}>
              <span><span className="xc-d3 xc-gold">{drank.length} of {players.length}</span> drinks in</span>
              <span className="xc-coral" style={{ flex: 'none', fontSize: 16 }}>{missedAll} missed</span>
            </div>
            <div className="xc-line">{todo.length ? `Still to drink: ${todo.map(p => p.name).join(', ')}` : 'Everyone has had their drink.'}</div>
          </div>
        )}
        {c.phase === 'closed' && <WheelPanel s={s} busy={busy} stuck={stuck} now={room.now} api={api} guard={guard} retry={() => setStuck(false)} />}
        {err}

        <div className="xc-end">
          {c.phase === 'travel' && <XKey variant="berry" size="lg" disabled={busy} small={`at ${stop.name}`} onClick={arrive}>We've arrived</XKey>}
          {c.phase === 'open' && <XKey variant="berry" size="lg" disabled={busy} small="who missed their drink?" onClick={() => setView('orders')}>Last orders</XKey>}
          {c.phase === 'closed' && !wheelBusy && <XKey variant="berry" size="lg" disabled={busy} onClick={onward}>{next ? `On to ${next.name}` : 'Finish the crawl'}</XKey>}
          {nav}
        </div>
      </div>
    );
  }

  return (
    <>
      <div className={mine ? 'xc-hide' : ''}>{body}</div>
      {mine && (
        <div className="xc-under-bar xc-skin">
          <PhoneApp initialCode={s.room.code} />
          <div className="xc-hostbar"><button type="button" className="xc-key" onClick={() => setMine(false)}>Back to the host remote</button></div>
        </div>
      )}
    </>
  );
}

/** The wheel, from the host's side: call the next one up, spin for a dead phone, and move on when it's done. */
function WheelPanel({ s, busy, stuck, now, api, guard, retry }: {
  s: GameState; busy: boolean; stuck: boolean; now: () => number;
  api: <T,>(action: string, args?: Record<string, unknown>) => Promise<T>; guard: (fn: () => Promise<unknown>) => Promise<void>; retry: () => void;
}) {
  const round = liveRound(s);
  const queued = s.queue.length;
  if (!round && !queued) return null;
  if (!round) return (
    <div className="xc-card">
      <div className="xc-label">The wheel</div>
      <div className="xc-line">{queued} waiting: {s.queue.map(q => firstName(s.players, q.player_id) ?? '?').join(', ')}</div>
      {stuck ? <XKey variant="gold" size="md" disabled={busy} small="try calling them again" onClick={retry}>Next up</XKey>
        : <div className="xc-line">Calling {firstName(s.players, s.queue[0]?.player_id) ?? 'the next one'} to the wheel…</div>}
    </div>
  );
  const victim = s.players.find(p => p.id === round.victim_id) ?? null;
  const wait = Math.max(0, Math.ceil((Date.parse(round.spin_at) - now()) / 1000));
  return (
    <div className="xc-card">
      <div className="xc-label">At the wheel{queued ? `, ${queued} more waiting` : ''}</div>
      <div className="xc-bar"><Face p={victim} /><div className="who"><div className="xc-d3">{victim?.name ?? 'Everyone'}</div><div className="xc-line">{reasonLine(round.reason, false)}</div></div></div>
      {round.phase === 'waiting' && <div className="xc-line">They spin on their own phone. Phone dead? Spin for them.</div>}
      {round.phase === 'spinning' && <div className="xc-line">It's turning on every phone…</div>}
      {round.phase === 'revealed' && <Tag small label="It landed on">{landingLines(round.landings).map((l, i) => <div key={i}>{l}</div>)}</Tag>}
      {round.phase === 'waiting' && <div className="xc-row">
        <XKey variant="gold" disabled={busy || wait > 0} onClick={() => guard(() => api('spin', { round_id: round.id }))}>{wait > 0 ? `Spin in ${wait}` : 'Spin for them'}</XKey>
        <XConfirm disabled={busy} confirm="Tap again" onConfirm={() => guard(() => api('cancel_round'))}>Let them off</XConfirm>
      </div>}
      {round.phase === 'revealed' && <XKey variant="gold" size="md" disabled={busy} small={queued ? 'then the next one is called' : 'that was the last one'}
        onClick={() => guard(() => api('accept', { force: true }))}>Done</XKey>}
      {round.phase === 'saved' && <XKey variant="gold" size="md" disabled={busy} onClick={() => guard(() => api('finish_saved'))}>Done</XKey>}
    </div>
  );
}

/** LAST ORDERS: whoever's light is still dark missed their drink. The host can let someone off (a dead phone). */
function LastOrders({ c, players, busy, err, next, onBack, onConfirm }: {
  c: Crawl; players: Player[]; busy: boolean; err: React.ReactNode; next: string | null; onBack: () => void; onConfirm: (letOff: string[]) => void;
}) {
  const [off, setOff] = useState<string[]>([]);
  const stop = c.stops[c.at];
  const dark = players.filter(p => !hadHere(c, p));
  const facing = dark.filter(p => !off.includes(p.id));
  return (
    <div className="xc">
      <div className="xc-label">Last orders at {stop.name}</div>
      <div className="xc-d2">{dark.length ? 'Who missed their drink?' : 'Everyone drank'}</div>
      <div className="xc-line">{dark.length ? `Their light for ${stop.name} is still dark. Tap anyone who did drink to let them off.` : `All ${players.length} lights are lit for ${stop.name}. Nobody faces the wheel.`}</div>
      <div className="xc-grid2">
        {dark.map(p => {
          const on = !off.includes(p.id);
          return (
            <button key={p.id} type="button" aria-pressed={on} className={`xc-pick ${on ? 'on' : 'ok'}`}
              onClick={() => setOff(o => (o.includes(p.id) ? o.filter(x => x !== p.id) : [...o, p.id]))}>
              <Face p={p} size={40} /><span className="nm">{p.name}<small>{on ? 'to the wheel' : 'let off'}</small></span>
            </button>
          );
        })}
      </div>
      {dark.length > 0 && <div className="xc-card"><div className="xc-line">They face the wheel one at a time before the crew moves on.</div></div>}
      {err}
      <div className="xc-end">
        <XKey variant="berry" size="lg" disabled={busy} onClick={() => onConfirm(off)}>{facing.length ? `${facing.length} to the wheel` : next ? 'Close this pub' : 'Close the last pub'}</XKey>
        <XKey variant="ghost" disabled={busy} onClick={onBack}>Not yet, keep drinking</XKey>
      </div>
    </div>
  );
}

function PlayersView({ players, c, busy, err, back, onKick, onRejoin }: {
  players: Player[]; c: Crawl; busy: boolean; err: React.ReactNode; back: React.ReactNode; onKick: (id: string) => void; onRejoin: (p: Player, ok: boolean) => void;
}) {
  const asking = players.filter(p => p.rejoin_requested);
  return (
    <div className="xc">
      <div><div className="xc-label">{players.length} on the crawl</div><div className="xc-d1">Players</div></div>
      {asking.map(p => (
        <div key={p.id} className="xc-card now">
          <div className="xc-label">Back in the game?</div>
          <div style={{ fontSize: 19 }}>A phone wants to come back as {p.name}. It should show the number {p.rejoin_code}.</div>
          <div className="xc-row"><XKey variant="gold" disabled={busy} onClick={() => onRejoin(p, true)}>It matches</XKey><XKey variant="ghost" disabled={busy} onClick={() => onRejoin(p, false)}>Not them</XKey></div>
        </div>
      ))}
      <div className="xc-card">
        {players.map(p => (
          <div key={p.id} className="xc-prow">
            <Face p={p} size={44} />
            <div className="tx"><div>{p.name}</div><small>{drinksOf(c, p)} drink{drinksOf(c, p) === 1 ? '' : 's'}{p.has_role ? '' : ', no card yet'}</small></div>
            <XConfirm disabled={busy} confirm="Remove?" onConfirm={() => onKick(p.id)}>Remove</XConfirm>
          </div>
        ))}
        {!players.length && <div className="xc-line">Nobody has joined yet.</div>}
      </div>
      {err}
      {back}
    </div>
  );
}

/** The route: whose pub each one is, and its rule. The host can change either (a rule stays hidden until arrival). */
function RulesView({ c, players, busy, err, back, onSave }: {
  c: Crawl; players: Player[]; busy: boolean; err: React.ReactNode; back: React.ReactNode; onSave: (i: number, rule: string, owner: string) => void;
}) {
  const [edit, setEdit] = useState<number | null>(null);
  const [rule, setRule] = useState('');
  const [own, setOwn] = useState('');
  if (edit != null) {
    const st = c.stops[edit];
    return (
      <div className="xc">
        <div className="xc-label">Pub {edit + 1} of 12</div>
        <PubName name={st.name} />
        <label className="xc-label" htmlFor="xc-owner">Whose pub</label>
        <select id="xc-owner" className="xc-input" value={own} onChange={e => setOwn(e.target.value)}>
          <option value="">Nobody (the app picks the rule)</option>
          {players.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
        </select>
        <label className="xc-label" htmlFor="xc-rule">The rule</label>
        <input id="xc-rule" className="xc-input" value={rule} maxLength={60} placeholder="Leave empty to let the owner set it" autoComplete="off" onChange={e => setRule(e.target.value)} />
        <div className="xc-line">A rule you type here replaces whatever the owner sent.</div>
        {err}
        <div className="xc-end">
          <XKey variant="berry" size="lg" disabled={busy} onClick={() => { onSave(edit, rule.trim(), own); setEdit(null); }}>Save</XKey>
          <XKey variant="ghost" onClick={() => setEdit(null)}>Cancel</XKey>
        </div>
      </div>
    );
  }
  return (
    <div className="xc">
      <div><div className="xc-label">Tap a pub to change it</div><div className="xc-d1">The route</div></div>
      {c.stops.map((st, i) => {
        const shown = i < c.at || (i === c.at && c.phase !== 'travel' && c.phase !== 'lobby');
        return (
          <button key={i} type="button" className={`xc-stop ${i === c.at && c.phase !== 'lobby' && c.phase !== 'done' ? 'now' : ''}`}
            onClick={() => { setRule(st.rule ?? ''); setOwn(st.owner ?? ''); setEdit(i); }}>
            <b>{i + 1}</b>
            <span className="tx">{st.name}<small>{ownerLabel(players, st.owner) ?? 'No owner yet'}{st.rule ? `: ${shown ? st.rule : 'rule set'}` : ''}</small></span>
          </button>
        );
      })}
      {err}
      {back}
    </div>
  );
}
