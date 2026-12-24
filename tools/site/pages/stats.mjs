// The live stats page (/stats/, English): the world totals, read live from the game's own public API in the visitor's browser
// (site-src/stats/stats.mjs) and drawn there, so the page is current every time it loads. These are the same world counts the game
// shows players (server/src/worldstats.js, GET /v1/stats and /v1/stats/history); they carry no identifier. Built for everyone.
import fs from 'node:fs';
import path from 'node:path';
import { html, raw } from '../lib/html.mjs';
import { layout } from '../lib/layout.mjs';
import { playLink } from '../lib/play.mjs';

export const order = 40;

const STYLE = `<style>
.stats-page .stats-h1 { font-size: clamp(1.9rem, 6vw, 3.3rem); line-height: 1.06; margin: 0 0 .45em; text-wrap: balance; }
.stats-page .stats-hero-num { color: var(--gold); font-variant-numeric: tabular-nums; }
.stats-page .stats-today { color: var(--hero-soft); margin: .2em 0 1.2em; }
.stats-page .stats-today b { color: var(--hero-text); font-variant-numeric: tabular-nums; }
.stats-tiles { display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: clamp(12px, 2vw, 18px); }
.stats-tile { background: var(--surface); border: 1px solid var(--line); border-radius: var(--radius-s); padding: clamp(14px, 2vw, 20px); min-width: 0; }
.stats-tile .num { display: block; font-size: clamp(1.6rem, 4vw, 2.2rem); font-weight: 700; line-height: 1; font-variant-numeric: tabular-nums; color: var(--text); overflow-wrap: anywhere; }
.stats-tile .lab { display: block; margin-top: 7px; font-size: .78rem; letter-spacing: .05em; text-transform: uppercase; color: var(--text-soft); }
.stats-tile .sub { display: block; margin-top: 3px; font-size: .82rem; color: var(--text-soft); }
.stats-sub { color: var(--text-soft); margin: -.3em 0 1.2em; }
.stats-grid3 { display: grid; grid-template-columns: repeat(auto-fit, minmax(250px, 1fr)); gap: clamp(14px, 2vw, 20px); }
.stats-card { background: var(--surface); border: 1px solid var(--line); border-radius: var(--radius); padding: clamp(16px, 2vw, 24px); min-width: 0; box-shadow: var(--shadow); }
.stats-card h3 { margin: 0 0 .5em; font-size: 1.05rem; }
.stats-chart { position: relative; width: 100%; min-height: 210px; color: var(--text-soft); font-size: .9rem; }
.stats-chart--hero { min-height: 300px; }
.stats-svg { display: block; width: 100%; height: auto; overflow: visible; }
.stats-chart .mark-line { fill: none; stroke-width: 2.4; stroke-linejoin: round; stroke-linecap: round; }
.stats-chart .mark-area { stroke: none; opacity: .13; }
.stats-chart .grid line { stroke: var(--line); }
.stats-chart .tick { fill: var(--text-soft); font-size: 11px; }
.stats-chart .last { fill: var(--text); font-size: 12px; font-weight: 700; font-variant-numeric: tabular-nums; }
.stats-chart .hover { stroke: var(--text-soft); stroke-dasharray: 3 3; }
.stats-tip { position: absolute; transform: translate(-50%, -122%); background: var(--surface); color: var(--text); border: 1px solid var(--line); border-radius: 10px; padding: 6px 10px; font-size: .8rem; pointer-events: none; white-space: nowrap; box-shadow: var(--shadow); z-index: 3; font-variant-numeric: tabular-nums; }
.stats-tip b { font-weight: 700; }
.stats-tip span { display: block; color: var(--text-soft); }
.stats-note { font-size: .92rem; }
.stats-updated { color: var(--text-soft); }
.stats-page.is-error .stats-chart { min-height: 0; }
</style>`;

export async function pages(ctx) {
  const { config, root } = ctx;
  const lang = 'en';
  const playKey = 'stats';
  const play = playLink(playKey, 'stats-cta');
  const canonicalPath = '/stats/';
  const description =
    'Live world totals for Short Final: how many real-flight landings players have made across every airport, how many have played, and how it is growing — updated as people play.';

  const body = html`
  ${raw(STYLE)}
  <section class="section section--hero stats-hero">
    <div class="wrap">
      <p class="eyebrow">Live · world totals</p>
      <h1 class="stats-h1">Players have landed<br><span class="stats-hero-num" data-stat="landed">—</span> planes</h1>
      <p class="lead">Real flights, real airports — flown by <b data-stat="players">—</b> people across <b data-stat="games">—</b> games. These are live world totals, counted as everyone plays.</p>
      <p class="stats-today"><b data-stat="todayLanded">—</b> landed so far today, across <b data-stat="todayGames">—</b> games.</p>
      <div class="btn-row">
        <a class="btn" href="${play}" data-event="play_store_click" data-ev-page="${playKey}" data-ev-position="stats-cta">Get the game</a>
        <a class="btn btn--ghost" href="${config.demoPath}" data-event="demo_start">Play in your browser</a>
      </div>
    </div>
  </section>

  <section class="section">
    <div class="wrap">
      <div class="stats-tiles">
        <div class="stats-tile"><span class="num" data-stat="landed">—</span><span class="lab">Planes landed</span><span class="sub">All time</span></div>
        <div class="stats-tile"><span class="num" data-stat="players">—</span><span class="lab">Players</span><span class="sub">Have played online</span></div>
        <div class="stats-tile"><span class="num" data-stat="games">—</span><span class="lab">Games played</span><span class="sub">Finished games</span></div>
        <div class="stats-tile"><span class="num" data-stat="perGame">—</span><span class="lab">Landings / game</span><span class="sub">Average</span></div>
        <div class="stats-tile"><span class="num" data-stat="best">—</span><span class="lab">Best game</span><span class="sub"><span data-stat="bestWhere">—</span></span></div>
      </div>
    </div>
  </section>

  <section class="section section--band">
    <div class="wrap">
      <h2>Planes landed over time</h2>
      <p class="stats-sub">Every landing players have made, all time.</p>
      <div class="stats-chart stats-chart--hero" id="stats-cum" role="img" aria-label="Cumulative planes landed over time">Loading…</div>
    </div>
  </section>

  <section class="section">
    <div class="wrap">
      <div class="stats-grid3">
        <div class="stats-card">
          <h3>Landings per day</h3>
          <div class="stats-chart" id="stats-perday" role="img" aria-label="Planes landed per day">Loading…</div>
        </div>
        <div class="stats-card">
          <h3>Active players per day</h3>
          <div class="stats-chart" id="stats-active" role="img" aria-label="Active players per day">Loading…</div>
        </div>
        <div class="stats-card">
          <h3>Players over time</h3>
          <div class="stats-chart" id="stats-players" role="img" aria-label="Players over time">Loading…</div>
        </div>
      </div>
    </div>
  </section>

  <section class="section section--tight">
    <div class="wrap">
      <p class="note stats-note">Live world totals from the game's own counters — the same numbers the app shows players. They count online games and carry no personal data. <span class="stats-updated" data-updated hidden></span></p>
    </div>
  </section>

  <script type="module" src="/assets/site/stats/stats.mjs"></script>`;

  const jsonLd = [
    {
      '@context': 'https://schema.org',
      '@type': 'WebPage',
      '@id': `${config.domain}${canonicalPath}`,
      url: `${config.domain}${canonicalPath}`,
      name: 'Live stats',
      description,
      inLanguage: 'en',
      isPartOf: { '@type': 'WebSite', name: config.siteName, url: `${config.domain}/` },
    },
  ];

  const page = layout(ctx, {
    lang,
    path: canonicalPath,
    title: 'Live stats | Short Final',
    description,
    section: 'stats',
    playKey,
    bodyClass: 'stats-page',
    jsonLd,
    body,
  });

  const script = fs.readFileSync(path.join(root, 'site-src', 'stats', 'stats.mjs'), 'utf8');
  return [
    { path: canonicalPath, html: page, lastmod: config.contentDate, section: 'stats' },
    { path: '/assets/site/stats/stats.mjs', content: script },
  ];
}
