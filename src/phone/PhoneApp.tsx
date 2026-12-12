// Player phone: anonymous Supabase sign-in (persists across refresh / phone lock),
// join with name + selfie, unlock a private role with a code, log beers, react,
// vote, and use abilities. Built for drunk one-handed use.
import { useEffect, useState } from 'react';
import { errText, getBackend } from '../lib/backend';
import { useRoom, useTicker } from '../lib/useRoom';
import { compressImage } from '../lib/util';
import { floatEmoji } from '../fx/effects';
import { PhoneHome } from './PhoneHome';
import { CrawlPhone } from '../crawl/CrawlPhone';
import { crawlOf } from '../lib/crawl';
import { Icon, Key } from './kit';

const backend = getBackend('player');
const ROOM_KEY = 'thehundred-room';
// A 12 Pubs join link (…/join/CODE?pubs): the join screens wear Christmas colours before the phone is in the room.
const PUBS_LINK = new URLSearchParams(location.search).has('pubs');

export function PhoneApp({ initialCode }: { initialCode: string | null }) {
  const [ready, setReady] = useState(false);
  const [authErr, setAuthErr] = useState('');
  const [code, setCode] = useState<string | null>(() => {
    const c = initialCode || (() => { try { return localStorage.getItem(ROOM_KEY); } catch { return null; } })();
    return c ? c.toUpperCase() : null;
  });

  useEffect(() => {
    (async () => {
      try { if (!(await backend.userId())) await backend.signInAnon(); setReady(true); }
      catch (e) { setAuthErr(errText(e)); }
    })();
  }, []);
  useEffect(() => { if (code) { try { localStorage.setItem(ROOM_KEY, code); } catch { /* ignore */ } } }, [code]);

  if (authErr) return <Waiting kicker="NO SIGNAL" title="Can't connect" line={authErr} retryNow />;
  if (!ready) return <Waiting kicker="ONE MOMENT" title="Connecting…" />;
  if (!code) return <CodeEntry onCode={c => { setCode(c); history.replaceState(null, '', `/join/${c}`); }} />;
  return <PhoneRoom code={code} onLeave={() => { try { localStorage.removeItem(ROOM_KEY); } catch { /* ignore */ } setCode(null); history.replaceState(null, '', '/join'); }} />;
}

const Mark = () => <div className="pu-logo" style={{ marginTop: 32 }}><span className="the">The</span><span className="h">HUNDRED</span></div>;

/** Connecting / can't connect: the noir logo, one line, and a RETRY key (at once on an error, after 8s otherwise). */
function Waiting({ kicker, title, line, retryNow }: { kicker: string; title: string; line?: string | null; retryNow?: boolean }) {
  const [late, setLate] = useState(false);
  useEffect(() => { const t = setTimeout(() => setLate(true), 8000); return () => clearTimeout(t); }, []);
  const retry = retryNow || late;
  return (
    <div className="pu-app pu-wait">
      <Mark />
      <div className="pu-kick pu-center pu-c-sodium" style={{ marginTop: 40 }}>{kicker}</div>
      <div className="pu-display pu-center">{title}</div>
      {line && <div className="pu-body pu-center pu-c-bone2">{line}</div>}
      {retry && !line && <div className="pu-body pu-center pu-c-bone2">This is taking too long. Check your Wi-Fi or signal, then try again.</div>}
      {retry && <div className="pu-keys"><Key lg icon="swap" onClick={() => location.reload()}>TRY AGAIN</Key></div>}
    </div>
  );
}

// Step 1 of 3: the room code (the 4 letters on the TV)
function CodeEntry({ onCode }: { onCode: (c: string) => void }) {
  const [c, setC] = useState('');
  const go = () => { if (c.length === 4) onCode(c); };
  return (
    <div className="pu-app pu-joinform">
      <div className="pu-tb"><div className="pu-step"><i className="on" /><i /><i /></div><span className="pu-grow" /><span className="pu-label">STEP 1 OF 3</span></div>
      <Mark />
      <div className="pu-h1 pu-center" style={{ marginTop: 24 }}>Join the game</div>
      <div className="pu-small pu-center">Type the 4 letters on the TV.</div>
      <div className="pu-boxes" style={{ marginTop: 12 }}>
        {Array.from({ length: 4 }, (_, i) => <div key={i} className={'pu-lbox' + (i === c.length ? ' cur' : '')}>{c[i] ?? (i === c.length ? <span className="caret" /> : '')}</div>)}
        <input className="code" aria-label="Room code" value={c} autoCapitalize="characters" autoComplete="off" autoFocus
          onChange={e => setC(e.target.value.toUpperCase().replace(/[^A-Z]/g, '').slice(0, 4))} onKeyDown={e => { if (e.key === 'Enter') go(); }} />
      </div>
      <div className="pu-small pu-center">No code? Point your camera at the QR code on the TV.</div>
      <div className="pu-keys"><Key lg disabled={c.length < 4} onClick={go}>{c.length < 4 ? <>JOIN <span className="pu-why">({4 - c.length} more letter{4 - c.length === 1 ? '' : 's'})</span></> : 'JOIN'}</Key></div>
    </div>
  );
}

function PhoneRoom({ code, onLeave }: { code: string; onLeave: () => void }) {
  const room = useRoom(backend, code, floatEmoji);
  useTicker(500);
  const { state, error } = room;
  if (!state) return error ? <Waiting kicker="NO SIGNAL" title="Can't connect" line={error} retryNow /> : <Waiting kicker={`ROOM ${code}`} title="Connecting…" />;
  if (state.error === 'no_room') return (
    <div className="pu-app pu-wait">
      <Mark />
      <div className="pu-verdict no" style={{ marginTop: 32 }}><Icon n="cross" /></div>
      <div className="pu-kick pu-center pu-c-red" style={{ marginTop: 16 }}>WRONG CODE</div>
      <div className="pu-display pu-center">No room called {code}</div>
      <div className="pu-body pu-center pu-c-bone2">Check the 4 letters on the TV.</div>
      <div className="pu-keys"><Key lg className="pu-long" onClick={onLeave}>TYPE THE CODE AGAIN</Key></div>
    </div>
  );
  const crawl = crawlOf(state);                       // a 12 Pubs room: its own screens, in Christmas colours
  const inPubs = location.pathname.toLowerCase().startsWith('/pubs');   // MY PHONE on the host's remote
  if (!state.me.joined) {
    const form = state.me.rejoin ? <RejoinWait code={code} r={state.me.rejoin} onDone={room.refresh} />
      : <JoinForm code={code} onJoined={room.refresh} onLeave={onLeave} pubs={PUBS_LINK || inPubs} />;
    return PUBS_LINK || inPubs ? <div className="xc-skin">{form}</div> : form;
  }
  if (crawl) return <CrawlPhone backend={backend} state={state} room={room} crawl={crawl} />;
  return <PhoneHome backend={backend} state={state} room={room} />;
}

// ---------- REJOIN: this phone lost its identity (a private tab closed, another browser) ----------
// Typing a name that's already playing offers "Is that you?"; YES asks the host, who approves on the TV. They come
// back as the same player: role, beers, level and caps intact. One decision per screen, big keys.
function RejoinOffer({ code, name, onAsked, onNotMe }: { code: string; name: string; onAsked: () => void; onNotMe: () => void }) {
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const ask = async () => {
    if (busy) return;
    setBusy(true); setMsg('');
    try { await backend.api('rejoin_request', { code, name }); onAsked(); }
    catch (e) { setMsg(errText(e)); setBusy(false); }
  };
  return (
    <div className="pu-app pu-wait">
      <Mark />
      <div className="pu-verdict wait" style={{ marginTop: 32 }}><Icon n="search" /></div>
      <div className="pu-kick pu-center pu-c-sodium" style={{ marginTop: 16 }}>{name.toUpperCase()} IS ALREADY PLAYING</div>
      <div className="pu-display pu-center">Is that you?</div>
      <div className="pu-body pu-center pu-c-bone2">Lost your page or changed phone? The host can let you back in. You keep your role, beers and level.</div>
      {msg && <div className="pu-body pu-center pu-c-red">{msg}</div>}
      <div className="pu-keys">
        <Key lg icon="check" disabled={busy} onClick={ask}>{busy ? 'ASKING…' : "YES, IT'S ME"}</Key>
        <Key lg variant="ghost" disabled={busy} onClick={onNotMe}>NO, I'M SOMEONE ELSE</Key>
      </div>
    </div>
  );
}

function RejoinWait({ code, r, onDone }: { code: string; r: { name: string; selfie_url: string | null; code: number }; onDone: () => void }) {
  const [busy, setBusy] = useState(false);
  const cancel = async () => {
    if (busy) return;
    setBusy(true);
    try { await backend.api('rejoin_cancel', { code }); } catch { /* the refresh shows where we are */ }
    onDone();
  };
  return (
    <div className="pu-app pu-wait">
      <Mark />
      <div className="pu-kick pu-center pu-c-sodium" style={{ marginTop: 28 }}>SHOW THE HOST THIS NUMBER</div>
      <div className="pu-matchno" aria-label={`Your number is ${r.code}`}>{r.code}</div>
      <div className="pu-display pu-center">Then wait</div>
      <div className="pu-body pu-center pu-c-bone2">The TV is asking the host to let {r.name} back in. Its number should match this one.</div>
      <div className="pu-keys"><Key lg variant="ghost" disabled={busy} onClick={cancel}>CANCEL</Key></div>
    </div>
  );
}

function JoinForm({ code, onJoined, onLeave, pubs }: { code: string; onJoined: () => void; onLeave: () => void; pubs?: boolean }) {
  const [name, setName] = useState(() => { try { return localStorage.getItem('thehundred-name') ?? ''; } catch { return ''; } });
  const [photo, setPhoto] = useState<Blob | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const [taken, setTaken] = useState<string | null>(null);   // that name is already playing: maybe it's them

  const pick = async (f?: File | null) => {
    if (!f) return;
    try { const b = await compressImage(f); setPhoto(b); setPreview(URL.createObjectURL(b)); setMsg(''); }
    catch { setMsg("Couldn't read that photo. Try another."); }
  };
  const join = async () => {
    if (!name.trim()) { setMsg('Type your name'); return; }
    if (busy) return;
    setBusy(true); setMsg('');
    try {
      let url: string | undefined;
      if (photo) url = await backend.uploadSelfie(photo);
      await backend.api('join', { code, name: name.trim(), selfie_url: url });
      try { localStorage.setItem('thehundred-name', name.trim()); } catch { /* ignore */ }
      onJoined();
    } catch (e) {
      const m = errText(e);
      if (/already has that name/i.test(m)) setTaken(name.trim()); else setMsg(m);
      setBusy(false);
    }
  };
  if (taken) return <RejoinOffer code={code} name={taken} onAsked={onJoined}
    onNotMe={() => { setTaken(null); setMsg('Someone already has that name. Add an initial so the TV can tell you apart.'); }} />;

  return (
    <div className="pu-app pu-joinform">
      <div className="pu-tb">
        <button type="button" className="pu-back" aria-label="Change room" onClick={onLeave}><Icon n="back" /></button>
        <div className="pu-step"><i className="on" /><i className="on" /><i /></div><span className="pu-grow" /><span className="pu-label">STEP 2 OF 3</span>
      </div>
      <div className="pu-h1">Who are you?</div>
      <div className="pu-small">{pubs ? "Your photo and name show on everyone's phone." : 'Your photo and name go up on the TV.'} Room <b style={{ color: 'var(--bone)' }}>{code}</b>.</div>
      <label className="pu-polar">
        {preview ? <img src={preview} alt="Your selfie" /> : <span className="ph"><Icon n="camera" /></span>}
        <span className="cap">{name.trim() || (preview ? 'you' : 'Tap for a selfie')}</span>
        <input type="file" accept="image/*" capture="user" onChange={e => pick(e.target.files?.[0])} hidden />
      </label>
      <label className="pu-key ghost" style={{ width: 'auto', alignSelf: 'center', padding: '0 24px', cursor: 'pointer' }}><Icon n="camera" />{preview ? 'New photo' : 'Upload a photo'}
        <input type="file" accept="image/*" onChange={e => pick(e.target.files?.[0])} hidden /></label>
      <div><div className="pu-label" style={{ marginBottom: 8 }}>YOUR NAME</div>
        <input className="pu-field" placeholder="YOUR NAME" value={name} maxLength={20} enterKeyHint="go" autoComplete="off"
          onFocus={e => { const el = e.currentTarget; setTimeout(() => { try { el.scrollIntoView({ block: 'center', behavior: 'smooth' }); } catch { /* ignore */ } }, 350); }}
          onChange={e => setName(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') join(); }} />
        <div className="pu-small" style={{ marginTop: 8 }}>Played earlier tonight? Type the same name to get back in.</div></div>
      {msg && <div className="pu-body pu-c-red">{msg}</div>}
      <div className="pu-keys"><Key lg disabled={busy || !name.trim()} className="pu-join" onClick={join}>{busy ? 'JOINING…' : name.trim() ? `JOIN AS ${name.trim().toUpperCase()}` : <>JOIN <span className="pu-why">(type your name)</span></>}</Key></div>
    </div>
  );
}
