import { createRoot } from 'react-dom/client';
import './styles/base.css';
import './styles/tv.css';
import './styles/board.css';
import './styles/trial.css';
import './styles/locker.css';
import './styles/phone.css';
import './styles/cards.css';
import './styles/machine.css';
import './styles/phoneui.css';
import './styles/bookie.css';
import './styles/crawl.css';
import { TvApp } from './tv/TvApp';
import { PubsHost } from './crawl/PubsHost';
import { PhoneApp } from './phone/PhoneApp';
import { CardsPage } from './cards/CardsPage';
import { Logo } from './components/ui';

// Tiny path router:  /tv → host screen · /join[/CODE] → phone · /pubs → 12 Pubs host remote · /cards/CODE → print · / → landing
function App() {
  const parts = location.pathname.split('/').filter(Boolean);
  const [first, second] = [parts[0]?.toLowerCase(), parts[1]];
  document.body.dataset.view = first || 'home';
  if (first === 'tv' || first === 'host') return <TvApp />;
  if (first === 'cards' && second) return <CardsPage code={second.toUpperCase()} />;
  if (first === 'join') return <PhoneApp initialCode={second ?? null} />;
  if (first === 'pubs') return <PubsHost />;             // THE 12 PUBS OF CHRISTMAS: the host's remote (no TV)
  return (
    <div className="phone center landing">
      <Logo className="big" />
      <p className="muted">100 beers. One deadline. Someone is lying.</p>
      <a className="p-btn big" href="/join">JOIN A GAME</a>
      <a className="p-btn ghost" href="/tv">HOST / TV SCREEN</a>
      <div className="xc-promo">
        <div className="l">Glasgow subway, no TV needed</div>
        <div className="t">The 12 pubs of Christmas</div>
        <p>A rule at every pub, a drink tally and the wheel. You run it from this phone.</p>
        <a href="/pubs">Host the 12 pubs</a>
      </div>
    </div>
  );
}

createRoot(document.getElementById('root')!).render(<App />);
