// THE 12 PUBS OF CHRISTMAS, end to end: one host remote (/pubs) and three phones play all 12 pubs against the local
// mock backend: join, cards dealt by the remote, the pubs dealt out, each owner's rule, drinks, last orders, the wheel
// on every phone, the tally and the finish. Run: MOCK_ALLOW_SQL=1 npm run mock-server & VITE_BACKEND=mock npx vite &
// then npm run test:pubs. Screenshots land in test-results/pubs.
const pw = await import(process.env.PLAYWRIGHT || 'playwright');
const chromium = pw.chromium ?? pw.default.chromium;
import { mkdirSync } from 'node:fs';
const APP = process.env.APP_URL || 'http://localhost:5173';
const MOCK = process.env.MOCK_URL || 'http://localhost:8787';
const OUT = process.env.SHOTS || 'test-results/pubs';
mkdirSync(OUT, { recursive: true });
const sql = (q, p) => fetch(`${MOCK}/__sql`, { method: 'POST', body: JSON.stringify({ sql: q, params: p || [] }) }).then(r => r.json());
const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const browser = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : {});
  const errors = [];
  const mk = async (label) => {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true });
    const page = await ctx.newPage();
    page.on('pageerror', e => errors.push(`${label}: ${e.message}`));
    page.on('console', m => { if (m.type() === 'error' && !/favicon|Failed to load resource/.test(m.text())) errors.push(`${label} console: ${m.text()}`); });
    return page;
  };
  const shot = async (page, name) => { await page.waitForTimeout(350); await page.screenshot({ path: `${OUT}/${name}.png` }); };
  const tap = async (page, text, opt = {}) => { const b = page.getByRole('button', { name: text, ...opt }).first(); await b.waitFor({ timeout: 15000 }); await b.click(); };

  const menu = await mk('menu');
  await menu.goto(APP + '/'); await shot(menu, '00-menu');

  const host = await mk('host');
  await host.goto(APP + '/pubs');
  await host.locator('#xc-email').fill('host@party.test'); await host.locator('#xc-pw').fill('party123');
  await shot(host, '01-host-login');
  await tap(host, 'Log in');
  await tap(host, 'Start a new crawl');
  await host.locator('.xc-code').waitFor();
  const code = (await host.locator('.xc-code').innerText()).trim();
  console.log('room', code);

  const names = ['Sol', 'Beth', 'Jamie'];
  const phones = [];
  for (const n of names) {
    const p = await mk(n);
    await p.goto(`${APP}/join/${code}?pubs`);
    await p.getByPlaceholder('YOUR NAME').fill(n);
    if (n === 'Sol') await shot(p, '02-join-form');
    await p.getByRole('button', { name: /JOIN AS/ }).click();
    await p.getByText("You're in").waitFor({ timeout: 15000 });
    phones.push(p);
  }
  // the host joins on MY PHONE
  await tap(host, 'My phone');
  await host.getByPlaceholder('YOUR NAME').fill('Harry');
  await host.getByRole('button', { name: /JOIN AS/ }).click();
  await host.getByText("You're in").waitFor({ timeout: 15000 });
  await shot(host, '03-host-my-phone');
  await tap(host, 'Back to the host remote');
  await host.getByText('4 in so far').waitFor({ timeout: 15000 });
  for (const p of phones) await p.getByText('Wait for the host to start').waitFor({ timeout: 20000 });
  await shot(host, '04-host-lobby');
  await shot(phones[0], '05-phone-lobby');

  const all = [...phones];
  const page = { Sol: phones[0], Beth: phones[1], Jamie: phones[2] };
  const playPub = async (i, { drinkers, shoot }) => {
    // travel: whoever owns it gets the rule prompt
    await host.getByText(`Next: pub ${i + 1} of 12`).waitFor({ timeout: 15000 });
    const st = (await sql("select settings->'crawl' c from rooms where code=$1", [code]))[0].c;
    const owner = (await sql('select name from players where id=$1', [st.stops[i].owner]))[0]?.name;
    console.log(`pub ${i + 1} ${st.stops[i].name}: owner ${owner}`);
    if (shoot) await shot(host, `1${i}-host-travel`);
    const op = page[owner];
    if (op) {
      await op.getByText('Your pub is next').waitFor({ timeout: 15000 });
      if (shoot) await shot(op, `1${i}-rule-prompt`);
      if (i === 0) { await op.locator('#xc-own').fill('No saying the word drink'); await tap(op, 'Set my rule'); }
      else await op.locator('.xc-key.snow').first().click();
      await op.getByText('Your rule is in').waitFor({ timeout: 15000 });
      if (shoot) await shot(op, `1${i}-rule-sent`);
      await host.getByText('has set it').waitFor({ timeout: 15000 });
    } else {
      // the host owns it: set the rule on MY PHONE
      await tap(host, 'My phone');
      await host.getByText('Your pub is next').waitFor({ timeout: 15000 });
      await host.locator('.xc-key.snow').first().click();
      await host.getByText('Your rule is in').waitFor({ timeout: 15000 });
      await tap(host, 'Back to the host remote');
      await host.getByText('has set it').waitFor({ timeout: 15000 });
    }
    await tap(host, /We've arrived/);
    await host.getByText('drinks in').waitFor({ timeout: 15000 });
    await sql("update players set last_beer_at = null where room_id = (select id from rooms where code=$1)", [code]);
    for (const n of names) await page[n].getByRole('button', { name: /I've had my drink/ }).waitFor({ timeout: 15000 });
    if (shoot) await shot(page.Sol, `2${i}-phone-open`);
    for (const n of drinkers) { await tap(page[n], /I've had my drink/); await page[n].getByText('is lit').waitFor({ timeout: 15000 }); }
    await host.getByText(`${drinkers.length} of 4`).waitFor({ timeout: 15000 });
    if (shoot) { await shot(host, `2${i}-host-open`); await shot(page[drinkers[0]], `2${i}-phone-lit`); }
    await tap(host, /Last orders/);
    await host.getByText(/Who missed their drink|Everyone drank/).waitFor();
    if (shoot) await shot(host, `3${i}-host-last-orders`);
    // let the host (Harry) off: his phone is the remote in this test
    const harry = host.locator('.xc-pick', { hasText: 'Harry' });
    if (await harry.count()) await harry.click();
    if (shoot) await shot(host, `3${i}-host-last-orders-off`);
    const missers = names.filter(n => !drinkers.includes(n));
    await host.locator('.xc-end .xc-key.berry').click();
    for (const m of missers) {
      const mp = page[m];
      await mp.getByText('At the wheel').waitFor({ timeout: 20000 });
      await mp.getByRole('button', { name: 'Spin the wheel' }).waitFor({ timeout: 15000 });
      const other = page[names.find(n => n !== m)];
      await other.getByText(`Waiting for ${m} to spin`).waitFor({ timeout: 15000 });
      if (shoot) { await shot(mp, `4${i}-wheel-victim-${m}`); await shot(other, `4${i}-wheel-watch-${m}`); await shot(host, `4${i}-host-wheel-wait-${m}`); }
      await tap(mp, 'Spin the wheel');
      await mp.getByText("It's turning").waitFor({ timeout: 10000 });
      await sleep(2500);
      if (shoot) await shot(other, `4${i}-wheel-turning-${m}`);
      await mp.getByText('It landed on').waitFor({ timeout: 20000 });
      await other.getByText('It landed on').waitFor({ timeout: 20000 });
      await sleep(600);
      if (shoot) { await shot(mp, `4${i}-wheel-result-victim-${m}`); await shot(other, `4${i}-wheel-result-watch-${m}`); }
      await host.getByText('It landed on').waitFor({ timeout: 15000 });
      if (shoot) await shot(host, `4${i}-host-wheel-result-${m}`);
      await tap(host, /^Done/);
      await tap(mp, 'Back to the pub').catch(() => {});
    }
    const onward = i === 11 ? /Finish the crawl/ : /On to /;
    await host.getByRole('button', { name: onward }).waitFor({ timeout: 20000 });
    if (shoot) await shot(host, `5${i}-host-closed`);
    for (const n of names) { const b = page[n].getByRole('button', { name: 'Back to the pub' }); if (await b.count()) await b.first().click().catch(() => {}); }
    if (shoot) await shot(page.Sol, `5${i}-phone-closed`);
    await tap(host, onward);
  };

  await tap(host, /Start the crawl/);
  await playPub(0, { drinkers: ['Sol', 'Beth'], shoot: true });
  await playPub(1, { drinkers: ['Sol', 'Beth', 'Jamie'], shoot: true });
  await playPub(2, { drinkers: ['Beth'], shoot: false });
  // tally + players + rules
  await host.getByText('Next: pub 4 of 12').waitFor({ timeout: 15000 });
  await tap(host, 'Tally'); await shot(host, '60-host-tally'); await tap(host, 'Back');
  await tap(host, 'Players'); await shot(host, '61-host-players'); await tap(host, 'Back');
  await tap(host, 'Rules'); await shot(host, '62-host-route');
  await host.locator('.xc-stop').nth(5).click(); await shot(host, '63-host-edit-pub'); await tap(host, 'Cancel'); await tap(host, 'Back');
  // a phone that isn't being asked for pub 4's rule right now
  const st4 = (await sql("select settings->'crawl' c from rooms where code=$1", [code]))[0].c;
  const owner4 = (await sql('select name from players where id=$1', [st4.stops[3].owner]))[0]?.name;
  const viewer = page[names.find(n => n !== owner4)];
  await tap(viewer, 'The tally'); await shot(viewer, '64-phone-tally'); await tap(viewer, 'Back to the pub');
  await shot(viewer, '65-phone-travel');
  for (let i = 3; i < 12; i++) await playPub(i, { drinkers: i % 4 === 0 ? ['Sol', 'Beth'] : ['Sol', 'Beth', 'Jamie'], shoot: false });
  await host.getByText("That's all 12").waitFor({ timeout: 15000 });
  await shot(host, '70-host-done'); await sleep(3500); await shot(page.Sol, '71-phone-done');
  await tap(page.Sol, 'The tally'); await shot(page.Sol, '72-phone-tally-done');
  console.log('PAGE ERRORS:', errors.length ? errors : 'none');
  await browser.close();
  if (errors.length) process.exit(1);
  console.log('12 PUBS E2E PASSED');
})().catch(e => { console.error('FAILED', e); process.exit(1); });
