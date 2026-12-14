// The board's own address is pvcpc-org.github.io (12-13); the old pvcpc.github.io copy is gone, with no forward (PVCPC).
// LSC4 "Your fleet" for the progress map: Sign in with GitHub, then your own lsc4-fleet board, full screen, the way the
// fleet portal (portal/index.html) draws it: Team progress, You, Batch timeline, Agents, Workers (its workers.html, folds),
// Pull requests, Usage and limits, Activity and Closest misses. Add it to a page with one tag, at the end of <body>:
//   <script src="fleet-panel.js"></script>          (fleet-panel.css and walls/ sit next to it)
// It opens from a Fleet tab it adds to the map's top bar. The board draws inside its own shadow root, so the map's themes
// and its styles never reach each other; the tab takes the map's own look for its tabs.
// Team progress, the You card and your feed events come from the map's own feed.json, worked out for the signed-in login
// the way the portal's server.py (parse_feed) does. The rest is your PC's portal state, which report.py sends to the
// lsc4-signin Worker; its /status answers only with the signed-in person's own board.
// Its buttons post a command from a fixed list to the Worker's mailbox; that person's PC picks it up, runs it through its
// own portal's API and posts the answer back. Settings has all the PC's own settings page has: the setup check, the XDK
// folder and game image (shown only as found or not found), repos, port and PR limit, every agent's card with its keys,
// Test and Dry-run claim, and Add an agent. A key typed here is locked to that PC (RSA-OAEP, the public key its board
// carries) before it leaves the page: the Worker only ever holds the locked copy, and no key is ever shown again. This
// browser pins that public key the first time it sees it, and locks nothing to a different one until it is trusted.
// Signed out, the Fleet tab opens a preview: the team's progress from the map's public feed and how to join, and
// nothing from the Worker.
// While the board is open the PC posts every 15 s and the board reads every 15 s; for a minute after a button press,
// every 3 s. Closed, the PC asks every 30 s and posts only what changed (report.py).
// Markup, styles and drawing code are the fleet portal's (index.html, style.css, app.js), used with its author's OK.
// All text from outside goes through esc().
(() => {
'use strict';
// the map's own address: the board signs in and keeps a sign-in only there (every page on one origin can read what another
// keeps, and pvcpc.github.io is shared by every Pages site of that account), or on the local preview. One setting, like
// the Worker's ORIGINS and MAP and the PC app's map_url.
const HOME = 'https://pvcpc-org.github.io', PREVIEW = 'http://127.0.0.1:8790', HOMES = [HOME, PREVIEW];
// Two switches (12-13): true shows "coming soon" in its place. SOON_SIGNIN: no GitHub sign-in, so the Fleet tab is the
// signed-out preview only and no sign-in is read or kept. SOON_DL: no download link; whoever already runs the PC app from
// its GitHub repo can still sign in and pair it.
const SOON_SIGNIN = false, SOON_DL = true;
// the sign-in Worker; the local preview has its own, with its own key, so neither takes the other's sign-ins
const API = location.origin === PREVIEW ? 'https://lsc4-signin-preview.billy-60b.workers.dev' : 'https://lsc4-signin.billy-60b.workers.dev';
const HERE = document.currentScript.src;
const CSS = new URL('fleet-panel.css', HERE).href, WALLS = new URL('walls/', HERE).href;
const KEY = 'lsc4-session';
const POLL = 15;   // seconds between reads while the board is open (its PC posts every 15 s then); 3 while a command is out

// ---- session: /callback sends people back with #lsc4-session=<token>&n=<the one-time value this page kept when it sent
//      them to sign in>. The token is taken only with that value, so a link can't sign this browser in as someone else,
//      and it never replaces another account's sign-in without asking. It comes out of the address bar either way. ----
const hash = location.hash, back = /^#lsc4-session=([\w.-]+)(?:&n=([\w-]+))?$/.exec(hash), homed = !SOON_SIGNIN && HOMES.includes(location.origin);
const claims = t => {   // only to show the login and drop an expired token; the Worker checks the signature
  try { const o = JSON.parse(atob(t.split('.')[0].replace(/-/g, '+').replace(/_/g, '/'))); return o.exp * 1000 > Date.now() && Number.isInteger(o.uid) ? o : null; } catch { return null; }
};
let token = homed ? localStorage.getItem(KEY) : null, me = token && claims(token), last = null, timer = 0, tick = 0;
if (!me && homed) localStorage.removeItem(KEY);
if (!me) token = null;
if (back) history.replaceState(null, '', location.pathname + location.search);
if (back && homed) {
  const n = localStorage.getItem('lsc4-signin-n'), o = back[2] && back[2] === n && claims(back[1]);
  localStorage.removeItem('lsc4-signin-n');   // one use
  if (o && (!me || me.uid === o.uid || confirm(`Sign this browser in to the map as ${o.login} instead of ${me.login}?`))) {
    localStorage.setItem(KEY, back[1]); token = back[1]; me = o;
  }
}
let FEED = null, feedAt = 0, feedErr = null;

// ---- helpers, as in the portal (app.js) ----
// the two repos' tools/ run on your PC; the team can change them, so your PC holds the fleet until you OK a change there.
// So do matches.csv rows with other compiler flags than /O1, /O2 or /O2 /GR: match.py puts them on cl's command line.
const toolsNote = tools => {
  const T = tools && typeof tools === 'object' ? tools : {}, th = ['cpp', 'rust'].filter(w => T[w] && typeof T[w] === 'object');
  return th.length ? 'Your PC has stopped claiming and compiling: ' + th.map(w => {
    const tc = Array.isArray(T[w].commits) ? T[w].commits : [], odd = Math.max(0, Math.floor(Number(T[w].odd_n) || 0)),
      never = Math.max(0, Math.floor(Number(T[w].never_n) || 0));
    return `the ${w === 'cpp' ? 'C++' : 'Rust'} repo's ${T[w].flags_only === true ? 'matches.csv' : 'tools/ folder'} ${T[w].since ? "changed since you OK'd it" : "isn't OK'd on your PC yet"}` + (tc.length ? ` (${tc.length >= 5 ? '5 or more commits' : tc.length +
      (tc.length === 1 ? ' commit' : ' commits')}, newest ${String(tc[0]?.[0] || '')} on ${String(tc[0]?.[1] || '')}, "${String(tc[0]?.[2] || '')}")` : '') +
      (odd ? ` (${odd} matches.csv row${odd > 1 ? 's' : ''} with compiler flags other than /O1, /O2 or /O2 /GR, which your PC's compiler would run with)` : '') +
      (never ? ` (${never} matches.csv row${never > 1 ? 's' : ''} no OK can pass: the team has to fix ${never > 1 ? 'them' : 'it'})` : '');
  }).join('; ') + ". The fleet runs those tools on your PC: look at the change, then OK it on your PC's own settings page (the map can't)." : '';
};   // end toolsNote
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const num = n => (+n || 0).toLocaleString();   // anything not a number draws as 0
const ms = t => t == null ? NaN : typeof t === 'number' ? (t > 1e12 ? t : t * 1000) : Date.parse(t);
const ago = t => {
  const s = Math.max(0, (Date.now() - ms(t)) / 1000);
  if (!isFinite(s)) return '?';
  return s < 60 ? Math.round(s) + ' s ago' : s < 3600 ? Math.round(s / 60) + ' min ago' : s < 86400 ? (s / 3600).toFixed(1) + ' h ago' : Math.round(s / 86400) + ' d ago';
};
const until = t => {
  const s = (ms(t) - Date.now()) / 1000;
  if (!isFinite(s)) return '?';
  if (s <= 0) return 'now';
  const d = Math.floor(s / 86400), h = Math.floor(s % 86400 / 3600), m = Math.floor(s % 3600 / 60);
  return d ? `${d}d ${h}h` : h ? `${h}h ${m}m` : `${m}m`;
};
const kb = b => (b = +b || 0) >= 1048576 ? (b / 1048576).toFixed(2) + ' MB' : b >= 1024 ? (b / 1024).toFixed(1) + ' KB' : b + ' B';
const tok = n => (n = +n || 0) >= 1e9 ? (n / 1e9).toFixed(2) + 'B' : n >= 1e6 ? (n / 1e6).toFixed(1) + 'M' : n >= 1e3 ? (n / 1e3).toFixed(1) + 'k' : String(n);
const own = (o, k) => Object.hasOwn(o, k) ? o[k] : undefined;   // a lookup by a name from outside: never Object's own
const link = (u, host = 'https://github.com/') => typeof u === 'string' && u.startsWith(host) ? esc(u) : '#';   // a link from outside goes only there
const billLink = u => link(u, 'https://dev.meta.ai/');   // a provider's billing page: only the one provider that has one
const band = r => r >= 0.85 ? 'hi' : r >= 0.6 ? 'mid' : 'lo';
const pct = r => Math.round(r * 100) + '%';
const days = t => (Date.now() - ms(t)) / 86400000;
const EVERY = { me: 300, agents: 5, fleet: 3, feed: 60, prs: 60, usage: 60, mycpp: 1800, near: 600, sizes: 300 };
const REPO = { cpp: 'C++', rust: 'Rust' };
// the portal's provider logos (portal/*.svg), by file name, as data: URLs
const LOGOS = { "claude-code.svg": "data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9IjAgMCAyNCAyNCI+DQogIDx0aXRsZT5DbGF1ZGUgQ29kZTwvdGl0bGU+DQogIDxwYXRoIGNsaXAtcnVsZT0iZXZlbm9kZCINCiAgICAgICAgZD0iTTIwLjk5OCAxMC45NDlIMjR2My4xMDJoLTN2My4wMjhoLTEuNDg3VjIwSDE4di0yLjkyMWgtMS40ODdWMjBIMTV2LTIuOTIxSDlWMjBINy40ODh2LTIuOTIxSDZWMjBINC40ODd2LTIuOTIxSDNWMTQuMDVIMFYxMC45NWgzVjVoMTcuOTk4djUuOTQ5ek02IDEwLjk0OWgxLjQ4OFY4LjEwMkg2djIuODQ3em0xMC41MSAwSDE4VjguMTAyaC0xLjQ5djIuODQ3eiINCiAgICAgICAgZmlsbD0iI0Q5Nzc1NyINCiAgICAgICAgZmlsbC1ydWxlPSJldmVub2RkIiAvPg0KPC9zdmc+", "openai.svg": "data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9IjE4MC41IDE4MC41IDM1NC42NzQgMzU0LjY3NCI+PHBhdGggZD0iTTUwOC43NDkgMzE3LjM5OWM4LjAyOC0zMC4wODUuMjQyLTYzLjUxNS0yMy4zNi04Ny4xMTctMjMuNjAxLTIzLjYwMS01Ny4wMjktMzEuMzg3LTg3LjExNi0yMy4zNTktMjIuMDQyLTIxLjk5NS01NC44ODMtMzEuOTY3LTg3LjEyNS0yMy4zMjctMzIuMjQyIDguNjM4LTU1LjY5OCAzMy42OTYtNjMuNzg4IDYzLjc2NS0zMC4wNjkgOC4wOS01NS4xMjcgMzEuNTQ5LTYzLjc2NSA2My43ODgtOC42MzggMzIuMjQyIDEuMzMyIDY1LjA4MyAyMy4zMjkgODcuMTI1LTguMDI4IDMwLjA4NS0uMjQxIDYzLjUxNSAyMy4zNiA4Ny4xMTcgMjMuNjAxIDIzLjYwMSA1Ny4wMjkgMzEuMzg4IDg3LjExNyAyMy4zNTkgMjIuMDQxIDIxLjk5NSA1NC44ODUgMzEuOTY3IDg3LjEyNCAyMy4zMjkgMzIuMjQyLTguNjM4IDU1LjY5OC0zMy42OTUgNjMuNzg4LTYzLjc2NCAzMC4wNy04LjA5MSA1NS4xMjctMzEuNTQ5IDYzLjc2NS02My43ODlzLTEuMzMxLTY1LjA4My0yMy4zMjktODcuMTI0em0tMzcuODUtNzIuNjIzYzE1Ljk5MyAxNS45OTQgMjIuNTg5IDM3LjgyNSAxOS43ODggNTguNjM2bC03NS4xMS00My4zNjZhMTAuMjMgMTAuMjMgMCAwIDAtMTAuMjMyIDBsLTg3Ljk0NCA1MC43NzR2LTMzLjI5NGE2LjU5IDYuNTkgMCAwIDEgMy4yNzUtNS42ODlsNjYuOTY4LTM4LjY2M2MyNi41MzQtMTQuODIxIDYwLjcwMi0xMC45NTEgODMuMjU3IDExLjYwMnptLTExMy4wNjIgNjYuMzY4IDQwLjQzOCAyMy4zNDd2NDYuNjk0bC00MC40MzggMjMuMzQ3LTQwLjQzOS0yMy4zNDd2LTQ2LjY5NHptLTkzLjA2MS00MS40NTFjLjQzMS0zMC4zODggMjAuODY4LTU4LjA0NCA1MS42NzctNjYuMyAyMS44NDctNS44NTMgNDQuMDUyLS42NDkgNjAuNjc0IDEyLjE4bC03NS4xMTMgNDMuMzY0YTEwLjIzIDEwLjIzIDAgMCAwLTUuMTE2IDguODYxdjEwMS41NDhsLTI4LjgzMy0xNi42NDdhNi41OSA2LjU5IDAgMCAxLTMuMjg5LTUuNjgydi03Ny4zMjZ6bS02MS4zODUgNDYuNzYxYzUuODUzLTIxLjg0NiAyMS40NjMtMzguNDc2IDQwLjg4NS00Ni40NTV2ODYuNzMxYzAgMy42NTQgMS45NSA3LjAzMyA1LjExNiA4Ljg2MWw4Ny45NDUgNTAuNzc0LTI4LjgzNCAxNi42NDhhNi41OSA2LjU5IDAgMCAxLTYuNTY0LjAwN2wtNjYuOTY4LTM4LjY2M2MtMjYuMTAzLTE1LjU2OC0zOS44MzMtNDcuMDk2LTMxLjU4LTc3LjkwM00yNDQuNzc1IDQ3MC45Yy0xNS45OTQtMTUuOTk0LTIyLjU4OS0zNy44MjUtMTkuNzg5LTU4LjYzNmw3NS4xMSA0My4zNjZhMTAuMjQgMTAuMjQgMCAwIDAgMTAuMjMyIDBsODcuOTQ1LTUwLjc3NHYzMy4yOTNhNi41OSA2LjU5IDAgMCAxLTMuMjc2IDUuNjlsLTY2Ljk2OCAzOC42NjNjLTI2LjUzNCAxNC44Mi02MC43MDIgMTAuOTUtODMuMjU3LTExLjYwMnptMjA2LjEyMi0yNC45MThjLS40MzEgMzAuMzg5LTIwLjg2OCA1OC4wNDUtNTEuNjc3IDY2LjMwMS0yMS44NDcgNS44NTMtNDQuMDUyLjY0OS02MC42NzMtMTIuMTgxbDc1LjExMi00My4zNjRhMTAuMjMgMTAuMjMgMCAwIDAgNS4xMTYtOC44NjFWMzQ2LjMyOWwyOC44MzQgMTYuNjQ4YTYuNTkgNi41OSAwIDAgMSAzLjI4OCA1LjY4MnY3Ny4zMjZ6bTYxLjM4NS00Ni43NjFjLTUuODUzIDIxLjg0Ny0yMS40NjMgMzguNDc2LTQwLjg4NSA0Ni40NTV2LTg2LjczYTEwLjIzIDEwLjIzIDAgMCAwLTUuMTE2LTguODYxbC04Ny45NDUtNTAuNzc0IDI4LjgzNC0xNi42NDhhNi41OSA2LjU5IDAgMCAxIDYuNTY0LS4wMDhsNjYuOTY4IDM4LjY2M2MyNi4xMDMgMTUuNTY5IDM5LjgzNCA0Ny4wOTcgMzEuNTggNzcuOTAzIi8+PC9zdmc+", "meta.svg": "data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSIyNTYiIGhlaWdodD0iMTcxIiBwcmVzZXJ2ZUFzcGVjdFJhdGlvPSJ4TWlkWU1pZCIgdmlld0JveD0iMCAwIDI1NiAxNzEiPjxkZWZzPjxsaW5lYXJHcmFkaWVudCBpZD0iYSIgeDE9IjEzLjg3OCUiIHgyPSI4OS4xNDQlIiB5MT0iNTUuOTM0JSIgeTI9IjU4LjY5NCUiPjxzdG9wIG9mZnNldD0iMCUiIHN0b3AtY29sb3I9IiMwMDY0RTEiLz48c3RvcCBvZmZzZXQ9IjQwJSIgc3RvcC1jb2xvcj0iIzAwNjRFMSIvPjxzdG9wIG9mZnNldD0iODMlIiBzdG9wLWNvbG9yPSIjMDA3M0VFIi8+PHN0b3Agb2Zmc2V0PSIxMDAlIiBzdG9wLWNvbG9yPSIjMDA4MkZCIi8+PC9saW5lYXJHcmFkaWVudD48bGluZWFyR3JhZGllbnQgaWQ9ImIiIHgxPSI1NC4zMTUlIiB4Mj0iNTQuMzE1JSIgeTE9IjgyLjc4MiUiIHkyPSIzOS4zMDclIj48c3RvcCBvZmZzZXQ9IjAlIiBzdG9wLWNvbG9yPSIjMDA4MkZCIi8+PHN0b3Agb2Zmc2V0PSIxMDAlIiBzdG9wLWNvbG9yPSIjMDA2NEUwIi8+PC9saW5lYXJHcmFkaWVudD48L2RlZnM+PHBhdGggZmlsbD0iIzAwODFGQiIgZD0iTTI3LjY1MSAxMTIuMTM2YzAgOS43NzUgMi4xNDYgMTcuMjggNC45NSAyMS44MiAzLjY3NyA1Ljk0NyA5LjE2IDguNDY2IDE0Ljc1MSA4LjQ2NiA3LjIxMSAwIDEzLjgwOC0xLjc5IDI2LjUyLTE5LjM3MiAxMC4xODUtMTQuMDkyIDIyLjE4Ni0zMy44NzQgMzAuMjYtNDYuMjc1bDEzLjY3NS0yMS4wMWM5LjQ5OS0xNC41OTEgMjAuNDkzLTMwLjgxMSAzMy4xLTQxLjgwNkMxNjEuMTk2IDQuOTg1IDE3Mi4yOTggMCAxODMuNDcgMGMxOC43NTggMCAzNi42MjUgMTAuODcgNTAuMyAzMS4yNTdDMjQ4LjczNSA1My41ODQgMjU2IDgxLjcwNyAyNTYgMTEwLjcyOWMwIDE3LjI1My0zLjQgMjkuOTMtOS4xODcgMzkuOTQ2LTUuNTkxIDkuNjg2LTE2LjQ4OCAxOS4zNjMtMzQuODE4IDE5LjM2M3YtMjcuNjE2YzE1LjY5NSAwIDE5LjYxMi0xNC40MjIgMTkuNjEyLTMwLjkyNyAwLTIzLjUyLTUuNDg0LTQ5LjYyMy0xNy41NjQtNjguMjczLTguNTc0LTEzLjIzLTE5LjY4NC0yMS4zMTMtMzEuOTA3LTIxLjMxMy0xMy4yMiAwLTIzLjg1OSA5Ljk3LTM1LjgxNSAyNy43NS02LjM1NiA5LjQ0NS0xMi44ODIgMjAuOTU2LTIwLjIwOCAzMy45NDRsLTguMDY2IDE0LjI4OWMtMTYuMjAzIDI4LjcyOC0yMC4zMDcgMzUuMjcxLTI4LjQwOCA0Ni4wNy0xNC4yIDE4LjkxLTI2LjMyNCAyNi4wNzYtNDIuMjg3IDI2LjA3Ni0xOC45MzUgMC0zMC45MS04LjItMzguMzI1LTIwLjU1NkMyLjk3MyAxMzkuNDEzIDAgMTI2LjIwMiAwIDExMS4xNDhsMjcuNjUxLjk4OFoiLz48cGF0aCBmaWxsPSJ1cmwoI2EpIiBkPSJNMjEuODAyIDMzLjIwNkMzNC40OCAxMy42NjYgNTIuNzc0IDAgNzMuNzU3IDAgODUuOTEgMCA5Ny45OSAzLjU5NyAxMTAuNjA1IDEzLjg5N2MxMy43OTggMTEuMjYxIDI4LjUwNSAyOS44MDUgNDYuODUzIDYwLjM2OGw2LjU4IDEwLjk2N2MxNS44ODEgMjYuNDU5IDI0LjkxNyA0MC4wNyAzMC4yMDUgNDYuNDkgNi44MDIgOC4yNDMgMTEuNTY1IDEwLjcgMTcuNzUyIDEwLjcgMTUuNjk1IDAgMTkuNjEyLTE0LjQyMiAxOS42MTItMzAuOTI3bDI0LjM5My0uNzY2YzAgMTcuMjUzLTMuNCAyOS45My05LjE4NyAzOS45NDYtNS41OTEgOS42ODYtMTYuNDg4IDE5LjM2My0zNC44MTggMTkuMzYzLTExLjM5NSAwLTIxLjQ5LTIuNDc1LTMyLjY1NC0xMy4wMDctOC41ODItOC4wODMtMTguNjE1LTIyLjQ0My0yNi4zMzQtMzUuMzUybC0yMi45Ni0zOC4zNTJDMTE4LjUyOCA2NC4wOCAxMDcuOTYgNDkuNzMgMTAxLjg0NSA0My4yM2MtNi41NzgtNi45ODgtMTUuMDM2LTE1LjQyOC0yOC41MzItMTUuNDI4LTEwLjkyMyAwLTIwLjIgNy42NjYtMjcuOTYzIDE5LjM5TDIxLjgwMiAzMy4yMDZaIi8+PHBhdGggZmlsbD0idXJsKCNiKSIgZD0iTTczLjMxMiAyNy44MDJjLTEwLjkyMyAwLTIwLjIgNy42NjYtMjcuOTYzIDE5LjM5LTEwLjk3NiAxNi41NjgtMTcuNjk4IDQxLjI0NS0xNy42OTggNjQuOTQ0IDAgOS43NzUgMi4xNDYgMTcuMjggNC45NSAyMS44Mkw5LjAyNyAxNDkuNDgyQzIuOTczIDEzOS40MTMgMCAxMjYuMjAyIDAgMTExLjE0OCAwIDgzLjc3MiA3LjUxNCA1NS4yNCAyMS44MDIgMzMuMjA2IDM0LjQ4IDEzLjY2NiA1Mi43NzQgMCA3My43NTcgMGwtLjQ0NSAyNy44MDJaIi8+PC9zdmc+", "amazon-badge.svg": "data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9IjAgMCAxMDI0IDEwMjQiPg0KICAgPGNpcmNsZSBjeD0iNTEyIiBjeT0iNTEyIiByPSI1MTIiIHN0eWxlPSJmaWxsOiNmOTAiLz4NCiAgIDxwYXRoIGQ9Ik0yNTYuOSA2NDAuNWMxLjUtMi41IDQtMi42IDcuNC0uNSA3Ny42IDQ1IDE2Mi4xIDY3LjYgMjUzLjMgNjcuNiA2MC45IDAgMTIxLTExLjQgMTgwLjMtMzRsNi43LTNjMi45LTEuMyA1LTIuMSA2LjMtMi44IDQuOC0xLjkgOC4zLTEgMTEuMiAyLjggMi42IDMuNyAxLjkgNy4yLTIuNiAxMC4yLTUuNSA0LjEtMTIuOCA4LjgtMjEuNSAxNC0yNi41IDE1LjktNTYuMyAyOC4xLTg5LjMgMzYuOC0zMi43IDguNy02NSAxMy05Ni40IDEzLTQ4LjMgMC05NC4xLTguNS0xMzcuMy0yNS4zLTQzLjEtMTYuOS04MS41LTQwLjgtMTE1LjktNzEuNS0yLjEtMS42LTMuMi0zLjItMy4yLTQuNyAwLTEgLjQtMS45IDEuMS0yLjhsLS4xLjJ6bTE0MC4yLTEzMi43YzAtMjEuNCA1LjMtMzkuOCAxNS45LTU1IDEwLjYtMTUuMiAyNS0yNi43IDQzLjUtMzQuNSAxNy03LjEgMzcuNS0xMi4zIDYyLjEtMTUuNCA4LjMtMSAyMi0yLjIgNDEtMy43di03LjljMC0xOS44LTIuMi0zMy4zLTYuNC00MC02LjQtOS4yLTE2LjYtMTMuOS0zMC43LTEzLjloLTMuOWMtMTAuMiAxLTE5LjEgNC4yLTI2LjYgOS44LTcuNSA1LjgtMTIuMyAxMy40LTE0LjQgMjMuNC0xLjMgNi40LTQuNCA5LjktOS4zIDEwLjlsLTUzLjgtNi43Yy01LjMtMS4zLTcuOS0zLjgtNy45LTguMyAwLTEgLjEtMS45LjUtMy4yIDUuMy0yNy41IDE4LjItNDggMzguOC02MS41IDIwLjgtMTMuMSA0NC44LTIwLjggNzIuNC0yMi40aDExLjVjMzUuMiAwIDYzLjEgOS4zIDgzIDI3LjUgMi45IDMuMiA1LjggNi40IDguNiAxMC4yIDIuNiAzLjUgNC44IDYuNyA2IDkuNiAxLjYgMi45IDMuMiA3IDQuMiAxMi4yIDEuMyA1LjQgMi4yIDkgMi45IDEwLjkuNiAyLjIgMS4zIDYuNCAxLjYgMTMuMS4yIDYuNy40IDEwLjUuNCAxMS44djExMi43YzAgOCAxLjMgMTUuNCAzLjUgMjIuMSAyLjIgNi43IDQuNSAxMS41IDYuNyAxNC40bDEwLjkgMTQuNGMxLjkgMi45IDIuOSA1LjUgMi45IDcuNyAwIDIuNi0xLjMgNC44LTMuOCA2LjctMjUuNiAyMi40LTM5LjcgMzQuNi00MS45IDM2LjUtMy41IDIuOS04IDMuMi0xMy40IDEtNC4yLTMuNS04LTcuMS0xMS4yLTEwLjZsLTYuNi03LjRjLTEuMy0xLjYtMy41LTQuNS02LjgtOWwtNi40LTkuM2MtMTcuMyAxOC45LTM0LjIgMzAuNy01MS4yIDM1LjUtMTAuNSAzLjItMjMuMyA0LjgtMzkuMSA0LjgtMjMuNyAwLTQzLjUtNy4zLTU4LjktMjIuMS0xNS40LTE0LjctMjMtMzUuNS0yMy02Mi43bC0xLjEtMS42em04MC05LjRjMCAxMi4xIDMgMjEuOCA5LjEgMjkuMSA2LjEgNy4zIDE0LjQgMTAuOSAyNC43IDEwLjkgMSAwIDIuMy0uMSA0LjItLjQgMS45LS4zIDIuOS0uNSAzLjUtLjUgMTMuMS0zLjQgMjMtMTEuOCAzMC40LTI1LjEgMy41LTYgNi4xLTEyLjQgNy43LTE5LjQgMS45LTYuOCAyLjYtMTIuNiAyLjktMTcuMS4zLTQuMi4zLTExLjUuMy0yMS40VjQ0M2MtMTcuOSAwLTMxLjcgMS4zLTQxIDMuOC0yNy4yIDcuNy00MSAyNS00MSA1MS45bC0uNy0uNHYuMXptMTk1LjYgMTUwYy42LTEuMyAxLjYtMi4zIDIuOC0zLjYgNy43LTUuMiAxNS4yLTguOCAyMi40LTEwLjcgMTEuNy0yLjggMjMuMy00LjcgMzQuNC01LjEgMy0uMyA2IDAgOC44LjYgMTMuOSAxLjMgMjIuNCAzLjYgMjUgNyAxLjMgMS45IDEuOSA0LjkgMS45IDguM3YzLjJjMCAxMC45LTMgMjMuNy04LjkgMzguNHMtMTQuMiAyNi42LTI0LjcgMzUuOWMtMS42IDEuMy0zIDEuOS00LjIgMS45LS42IDAtMS4zIDAtMS45LS4zLTEuOS0uOS0yLjMtMi42LTEuNC01LjEgMTEuNS0yNi45IDE3LjItNDUuNyAxNy4yLTU2LjMgMC0zLjItLjYtNS44LTEuOS03LjMtMy4xLTMuNS0xMS43LTUuNS0yNi4xLTUuNS01LjIgMC0xMS40LjMtMTguNiAxLTcuNyAxLTE0LjkgMS45LTIxLjMgMi45LTEuOSAwLTMuMi0uMy0zLjgtLjktLjYtLjYtLjgtMS0uNC0xLjYgMC0uNC4xLS42LjQtMS4zdi0xLjNsLjMtLjJ6IiBzdHlsZT0iZmlsbDojZmZmIi8+DQo8L3N2Zz4NCg==" };
const LOGO = { Codex: 'openai.svg', Claude: 'claude-code.svg' };
const logo = (n, src) => (src = own(LOGOS, src || own(LOGO, n) || own(LOGO, String(n).split(' ')[0]))) ? `<span class="logo"><img src="${esc(src)}" alt=""></span>`
  : `<span class="logo letter">${esc(String(n || '?')[0].toUpperCase())}</span>`;
const GH = '<svg viewBox="0 0 16 16" aria-hidden="true"><path fill="currentColor" d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.013 8.013 0 0016 8c0-4.42-3.58-8-8-8z"/></svg>';
const GHI = 'data:image/svg+xml,' + encodeURIComponent(GH.replace('<svg', '<svg xmlns="http://www.w3.org/2000/svg"').replace('currentColor', '#808080'));
const avatar = size => `https://github.com/${encodeURIComponent(me.login)}.png?size=${size}`;

// ---- feed.json -> team and personal numbers, read the way the portal's server.py (parse_feed) reads them ----
const GROUPS = ['Proven', 'Flat, proof owed', 'Tested, not proven', 'Written, no test yet', 'Mentioned, not written', 'Still to decompile'];
function parseFeed(f, ME) {
  const ch = f.charts || {}, dd = ch.days || [];
  if (!dd.length) return null;
  const d = dd[dd.length - 1], g = d.slice(1, 7), b = d.slice(7, 13), sum = a => a.reduce((x, y) => x + y, 0);
  const n = sum(g) || 1, B = sum(b) || 1, pc = (x, t) => t ? Math.round(10000 * x / t) / 100 : 0;
  const [cppN, cppB] = d.length > 14 ? [d[13], d[14]] : [0, 0];
  const team = { day: d[0], functions: sum(g), bytes: sum(b), groups: g.map((x, i) => [GROUPS[i], x, b[i]]),
    rust: [sum(g.slice(0, 4)), pc(sum(g.slice(0, 4)), n), pc(sum(b.slice(0, 4)), B)], proven: [g[0], pc(g[0], n), pc(b[0], B)],
    cpp: [cppN, pc(cppN, n), pc(cppB, B), cppB] };
  const newest = k => ((ch[k] || []).at(-1) || [])[1] || {}, lb = newest('lb'), cpp = newest('cpp'), lo = ME.toLowerCase();
  const of = o => Object.entries(o).filter(([who]) => who.toLowerCase() === lo).map(([, v]) => v);   // a name may be spelt two ways
  const rust = of(lb).reduce((a, v) => [a[0] + v[0], a[1] + v[1]], [0, 0]), mine = of(cpp).reduce((a, v) => a + v, 0);
  const me = { rust_bytes: rust[0], proven_bytes: rust[1], cpp_fns: mine, cpp_share: pc(mine, cppN),
    cpp_rank: mine ? 1 + Object.values(cpp).filter(v => v > mine).length : null, cpp_people: Object.keys(cpp).length, prs14: of(ch.pp || {})[0] || [] };
  const events = f.events || [], gates = {};
  for (const e of [...events].reverse()) if (e.k === 'gate') gates[String(e.n)] = [e.t, e.x];   // newest first in the feed: the newest gate line per PR wins
  return { generated_at: f.generated_at, sum: f.sum, team, me, mine: events.filter(e => String(e.who || '').toLowerCase() === lo).slice(0, 40), gates };
}
// the site's live branch through GitHub's file server (minutes fresh, no API limit to share with the map), else the copy beside the page
const site = location.hostname.match(/^([^.]+)\.github\.io$/), siteRepo = location.pathname.split('/')[1];
const FEEDS = [`https://raw.githubusercontent.com/${site && siteRepo ? site[1] + '/' + siteRepo : 'PVCPC/lsc4-lb-5280d8db0d'}/live/feed.json`, 'feed.json'];
async function readFeed() {
  for (const u of FEEDS) {
    try {
      const r = await fetch(u, { cache: 'no-cache' });
      if (!r.ok) continue;
      const f = await r.json();
      if (!FEED || !(f.generated_at < FEED.generated_at)) FEED = f;   // an older feed is never drawn over a newer one
      feedAt = Date.now(); feedErr = null;
      return;
    } catch { /* the next source */ }
  }
  feedErr = 'could not read feed.json';
}

// ---- the board: the portal's page (index.html); its buttons send commands to your PC ----
const DL = SOON_DL ? '<a class="dl" aria-disabled="true">Download coming soon</a>'
  : '<a class="dl" href="https://github.com/MaliceDevelops/lsc4-fleet/archive/refs/heads/main.zip">Download the PC app</a>';
const DL_NOTE = SOON_DL ? (SOON_SIGNIN ? 'The PC app and sign-in open here soon.' : 'The download opens here soon. Already running lsc4-fleet from its GitHub repo? Turn on <b>Show my board on the LSC4 map</b> on its settings page, then sign in here and pair it.')
  : 'The download is private for now: if GitHub shows 404, sign in to GitHub, or ask Malice for access.';
const SIGNIN = SOON_SIGNIN ? `disabled title="Sign-in opens here soon">${GH}Sign in coming soon`   // (the rest of a sign-in button)
  : `title="Sign in with your GitHub account to see your own board">${GH}Sign in with GitHub`;
const BOARD =`<div id="bg" aria-hidden="true"></div>
<header class="top">
  <div class="wrap top-in">
    <div class="brand"><span class="dot" id="pulse"></span> LSC4 <b>agent portal</b></div>
    <span class="seg"><span class="seg-st" id="fleet-st"></span>
      <button data-cmd="start" class="go" title="Starts every agent that is on: it claims rows on GitHub in your name">Start<span class="long"> fleet</span></button>
      <button data-cmd="drain" title="Each agent finishes the batches in hand, claims no more, then stops">Finish<span class="long"> batches</span></button>
      <button data-cmd="stop" class="halt" title="Stops every agent now; rows in progress go back in its queue">Stop<span class="long"> fleet</span></button></span>
    <div class="top-r">
      <span class="muted" id="clock"></span>
      <button id="btn-set" title="All your PC's settings: setup check, your files, agents and their keys, add an agent">Settings</button>
      <details class="menu" id="menu"><summary aria-label="More"><img class="av" id="av" alt=""><span class="av gh" id="av-gh" hidden>${GH}</span><span class="chev">▾</span></summary>
        <div class="menu-list" id="menu-list"><button class="signin" hidden ${SIGNIN}</button>
          <p class="muted small" id="menu-who"></p>
          <button id="btn-notify" title="Show a notification on this device when one of your PRs merges or closes, or a row is given up, while this page is open">Notifications</button>
          <button data-cmd="alerts" id="btn-alerts" title="Raises a test merged and a test closed alert on your PC: a toast there, then a notification here if Notifications is on">Test alerts</button>
          <button id="btn-wall" title="Next wallpaper" hidden>Next wallpaper</button>
          <button id="out" class="quiet" title="Sign out of the map on this browser">Sign out</button></div></details>
    </div>
  </div>
</header>
<main class="wrap">
  <div id="cmds" class="cmds" hidden aria-live="polite"></div>
  <p id="wake" class="muted small" aria-live="polite"></p>
  <div id="pin" class="warn" hidden></div>
  <p id="toolsnote" class="waitok small" hidden></p>
  <section id="set-sec" hidden>
    <section class="two">
      <div class="card">
        <div class="sec-h"><h2>Setup check</h2><span class="tag" id="check-sum"></span></div>
        <p class="muted small">Everything has to pass before the fleet can match. Fix the first red line, and check again.</p>
        <div id="check" class="checks"></div>
        <div class="btns"><button data-job="check" title="Your PC checks Python, git, gh, its clones, the XDK, the game image and every agent">Check setup</button>
          <button data-job="setup" title="Clones the two repos the fleet works in into state/ on your PC (once, about a minute)">Set up repos</button></div>
      </div>
      <div class="card">
        <div class="sec-h"><h2>You and your files</h2><span class="muted small" id="set-st"></span></div>
        <div class="fields" id="files"></div>
        <details class="more"><summary>Repos, port and PR limit</summary><form class="fields" id="repos"></form></details>
        <div class="cstat" data-cstat="files"></div>
      </div>
    </section>
    <div class="sec-h"><h2>Agents</h2><span class="age">a key typed here is locked to your PC before it leaves this page: only your PC can open it, and it is never shown again</span></div>
    <div class="agent-grid" id="set-agents"></div>
  </section>
  <div id="warn" class="warn" hidden></div>

  <section class="hero">
    <div class="card team">
      <div class="sec-h"><h1>Team progress</h1><span class="age" data-at="feed"></span></div>
      <p class="muted sub" id="team-sub"></p>
      <div id="team-bars"></div>
      <div class="bar-row"><div class="bar-top"><b>Rust, by state</b></div>
        <div class="stack" id="team-stack" aria-label="Every function by its Rust state, the map's colours"></div>
        <div class="legend" id="team-legend"></div></div>
      <div id="team-cpp"></div>
    </div>
    <div class="card me" id="me-card">
      <div class="sec-h"><h2 id="me-name">You</h2><span class="age" data-at="mycpp"></span></div>
      <div id="me"></div>
    </div>
    <div class="card join" id="join" hidden>
      <div class="sec-h"><h2>What this is</h2></div>
      <p>Signed in, this tab is your own board for <b>lsc4-fleet</b>, a small program on your PC that hands map work to the AI you
        already use (Claude, Codex, or a local model). It shows your agents, their batches, your pull requests and usage, and its
        buttons and settings run on your PC. Only you see it.</p>
      <h3>How to join</h3>
      <ol class="steps"><li>Download the PC app and unzip it anywhere. It needs Python 3.12 or newer (python.org).</li>
        <li>Double-click <span class="mono">start.cmd</span>. It sets itself up and opens its own settings page on your PC.</li>
        <li>Sign in with GitHub here, press <b>Pair a PC</b>, and type the code it shows on your PC's settings page.</li></ol>
      <div class="btns">${DL}
        <button type="button" class="signin" ${SIGNIN}</button></div>
      <p class="muted small">${DL_NOTE}</p>
    </div>
  </section>

  <section id="nothing" hidden><div class="card"><h2>Nothing from your PC yet</h2><p class="muted">The PC app sends the rest of this board
    here while it runs, and takes its settings and buttons from here. Only you can see it, signed in as <b id="nothing-who"></b>.</p>
    <div class="get">${DL}
      <p>A small program that runs on your PC and hands map work to the AI you already use (Claude, Codex, or a local model).</p>
      <ol class="steps">
        <li>Unzip it anywhere. It needs Python 3.12 or newer (python.org).</li>
        <li>Double-click <span class="mono">start.cmd</span>. A black window sets it up (a minute or two the first time); if GitHub's
          <span class="mono">gh</span> isn't signed in yet, it signs you in there. Then it closes by itself, the app keeps running with no window,
          and your browser opens the app's own settings page.</li>
        <li>Press <b>Pair a PC</b> here and type the code on that page. Within a minute this board fills in, and <b>Settings</b> here shows the Setup check.
          <div class="pair"><button type="button" data-pair>Pair a PC</button><span class="paircode"></span></div></li>
        <li>In Settings: your XDK folder and game image, <b>Set up repos</b>, then add the AI you use. Fix any red line in the Setup check.</li>
        <li>Press <b>Start fleet</b>.</li>
      </ol>
      <p class="muted small">The PC app's own page, <span class="mono">http://127.0.0.1:8787/settings.html</span>, does the same on that PC.</p>
      <p class="muted small">${DL_NOTE}</p></div></div></section>

  <section id="sizes-sec" hidden>
    <div class="card">
      <div class="sec-h"><h2>By size</h2><span class="age" data-at="sizes"></span></div>
      <p class="muted small sub">Every function with code, grouped by size. Matched means on C++ main. Each row left is counted once, by who
        holds it: open to you (free to claim now), yours now (running, queued or claimed by you), network (not handed out yet),
        another manager's hand-out, someone else's claim, or other (in an open pull request, SDK-supplied or not here yet).
        Read from the team's issues at most every 15 minutes. Muse takes rows up to 256 bytes, smallest first (the dashed
        line); its numbers count each row's latest try.</p>
      <div class="sizes-wrap" id="sizes"></div>
    </div>
  </section>

  <section id="fleet-sec" hidden>
    <div class="card">
      <div class="sec-h"><h2>Batch timeline</h2><span class="age" data-at="fleet"></span></div>
      <div id="fleet"></div>
      <div class="legend"><span style="--c:var(--cash)">exact</span><span style="--c:var(--wasted)">missed</span><span style="--c:var(--amber)">running</span><span style="--c:rgba(255,255,255,.18)">waiting</span></div>
    </div>
  </section>

  <div class="fleet-agents" id="fb-agents" hidden></div>
  <section class="pc-sec">
    <div class="sec-h"><h2>Agents</h2><span class="age" data-at="agents"></span></div>
    <div class="agents" id="agents"></div>
  </section>

  <section class="pc-sec">
    <details class="card w-fold" id="w-fold" open>
      <summary class="sec-h"><h2>Workers</h2><span class="age" id="w-age"></span></summary>
      <p class="muted" id="w-none" hidden></p>
      <div id="w-all">
        <div class="kpis" id="w-kpis" aria-label="Current batches in numbers"></div>
        <h3>How the models answer <span class="muted small" id="w-span"></span></h3>
        <div id="w-prov"></div>
        <div class="w-bar">
          <div class="w-tabs" id="w-states" role="group" aria-label="Show rows that are"></div>
          <select id="w-agent" aria-label="Agent"><option value="">All agents</option></select>
          <input id="w-find" type="search" placeholder="Find an address" aria-label="Find an address" autocomplete="off">
        </div>
        <div class="w-wrap"><table class="sizes w-rows"><thead><tr id="w-head"></tr></thead><tbody id="w-body"></tbody></table></div>
        <p class="muted small" id="w-count"></p>
        <p class="muted small">Each agent's current batch, from the fleet's own logs on your PC. Click a row for details, a column to sort by it.</p>
      </div>
    </details>
  </section>

  <section class="two pc-sec">
    <div class="card">
      <div class="sec-h"><h2>Pull requests</h2><span class="age" data-at="prs"></span></div>
      <div id="slots"></div>
      <h3>Claimed issues</h3>
      <div id="claims"></div>
      <h3>Past pull requests</h3>
      <div id="past"></div>
    </div>
    <div class="card">
      <div class="sec-h"><h2>Usage and limits</h2><span class="age" data-at="usage"></span></div>
      <div id="usage"></div>
    </div>
  </section>

  <section class="two" id="act-sec">
    <div class="card">
      <div class="sec-h"><h2>Activity</h2></div>
      <div id="activity"></div>
    </div>
    <div class="card pc-sec">
      <div class="sec-h"><h2>Closest misses</h2><span class="age" data-at="near"></span></div>
      <p class="muted small">Rows a harness worker got to 85% or more that are still unmatched on main.</p>
      <div id="near"></div>
    </div>
  </section>

  <footer class="muted small" id="foot"></footer>
  <p class="muted small credit">lsc4-fleet is made by <a href="https://github.com/MaliceDevelops" target="_blank" rel="noopener noreferrer">MaliceDevelops</a>
    and <a href="https://github.com/vexel-ac" target="_blank" rel="noopener noreferrer">vexel-ac</a>.</p>
</main>
<div id="tip"></div>`;

const host = document.createElement('div');
host.style.visibility = 'hidden';   // until its stylesheet is in
const root = host.attachShadow({ mode: 'open' });
root.innerHTML = `<link rel="stylesheet" href="${esc(CSS)}">
  <div class="view" id="view" hidden role="dialog" aria-modal="true" aria-label="Your fleet">${BOARD}</div>`;
root.querySelector('link').onload = () => { host.style.visibility = ''; };
document.body.appendChild(host);
// one bar: while the board is open, its header sits in the site's own bar, right after the Fleet tab (moved there below)
const slot = document.createElement('div'), broot = slot.attachShadow({ mode: 'open' });
slot.id = 'fleetbar'; slot.hidden = true;
broot.innerHTML = `<link rel="stylesheet" href="${esc(CSS)}"><div class="inbar"></div>`;
const $ = s => root.querySelector(s) || broot.querySelector(s);

// ---- the way in: a Fleet tab in the map's top bar, after Map | Live | Stats. It sits outside the shadow root, so every
//      look dresses it with its own rules for the Stats tab (#flowt also matches #fleett); FIX below only moves the end
//      of the row (the rounded end, the DS's places) from Stats to Fleet and gives Fleet its own picture. ----
const tab = document.createElement('div');
tab.className = 'seg'; tab.id = 'fleett';
tab.innerHTML = '<button type="button" aria-pressed="false"></button>';
(document.getElementById('flowt') || document.getElementById('livet') || document.getElementById('view')).after(tab);
tab.after(slot);
const dress = rules => {
  for (const r of rules) {
    const s = r.selectorText, t = s?.replace(/#flowt(?![\w-])/g, ':is(#flowt,#fleett)');
    if (t !== s) r.selectorText = t;
    if (r.cssRules) dress(r.cssRules);
  }
};
for (const sh of document.styleSheets) try { dress(sh.cssRules); } catch { /* another site's stylesheet: not ours to read */ }
const FIX = document.createElement('style');
FIX.textContent = `#fleett button{display:inline-flex;align-items:center;justify-content:center;gap:6px}
#fleett .fi{width:16px;height:16px;border-radius:50%;flex:none}
#fleett .fdot{width:8px;height:8px;border-radius:50%;flex:none;background:#8b949e}#fleett .fdot.on{background:#3fb950}
:is(#tmb98,#tmbxp,#tmbds) #fleett .fi,:is(#tmb98,#tmbxp) #fleett .fdot{display:none}
@media (min-width:901px){html:not([id^="tmb"]) #tools #flowt:has(~#fleett){margin-right:-14px;padding-right:0;border-right-width:0;border-radius:0}}
#tmba #flowt:has(~#fleett){margin-right:-13px}#tmba #flowt:has(~#fleett) button:not(#_){padding-right:12px}
@media (min-width:1300px){#tmbds:not(.dsbig) #tools:has(>#fleett):not(#_){padding-left:490px}#tmbds:not(.dsbig) #tools>#fleett:not(#_):not(#__){left:358px}}
@media (max-width:480px){#fleett button{gap:4px}#fleett .fdot{display:none}#fleett .fi:has(~.fdot.on){box-shadow:0 0 0 2px #3fb950}}
:is(html,#_#_#_#_) body.fleeton #tools>:not(#view):not(#livet):not(#flowt):not(#fleett):not(#fleetbar):not(#tmb):not(#tmbdss){display:none!important}
#fleetbar{flex:1 1 auto;min-width:0;align-self:center}
body.fleeton #tools{z-index:2147483003!important}
@media (max-width:760px){#fleetbar{flex:1 1 100%}}`;   // (a phone: the Fleet dot becomes a ring)
// open, the board sits under the site's own bar, which shows only what it shows for Live and Stats: the tabs and the look
document.head.append(FIX);

// ---- wallpaper: walls/walls.json beside this script lists the images, as in the portal (none now: the GTA ones came out) ----
let walls = null, wall = +(localStorage.getItem('lsc4-fleet-wall') || 0);
const setWall = () => { if (!walls?.length) return; wall %= walls.length; $('#bg').style.backgroundImage = `url("${WALLS}${encodeURI(walls[wall])}")`; localStorage.setItem('lsc4-fleet-wall', wall); };
function readWalls() {
  if (walls) return;
  walls = [];
  fetch(WALLS + 'walls.json').then(r => r.ok ? r.json() : []).then(w => { walls = (Array.isArray(w) ? w : []).filter(x => typeof x === 'string'); $('#btn-wall').hidden = !walls.length; setWall(); }).catch(() => {});
}
$('#btn-wall').onclick = () => { wall++; setWall(); };

// ---- notifications: the portal's alerts (PR merged / closed while your PC's portal runs, rows given up in the feed),
//      as a notification on this device. The portal's merge animations stay on the PC (Test alerts). ----
const NKEY = 'lsc4-fleet-notify';
const notifyOn = () => 'Notification' in window && Notification.permission === 'granted' && localStorage.getItem(NKEY) === '1';
const drawNotify = () => { const b = $('#btn-notify'); b.setAttribute('aria-pressed', notifyOn()); b.disabled = !('Notification' in window); };
$('#btn-notify').onclick = async () => {
  if (notifyOn()) localStorage.setItem(NKEY, '0');
  else if ('Notification' in window && await Notification.requestPermission() === 'granted') localStorage.setItem(NKEY, '1');
  drawNotify();
  schedule();
};
function raise(a) {
  if (!notifyOn()) return;
  try {
    new Notification(a.kind === 'merged' ? 'PR merged' : a.kind === 'gaveup' ? 'Row given up' : 'PR closed',
      { body: (a.n ? `${REPO[a.repo] || ''} #${a.n}: ` : '') + a.title, icon: avatar(96) });
  } catch { /* a phone browser that only lets installed apps notify */ }
}
// The first reading only marks what already happened; alerts are for what happens while this page is open (or since its last visit).
function checkAlerts(S) {
  const ka = 'lsc4-fleet-alert:' + me.uid, kg = 'lsc4-fleet-gaveup:' + me.uid;
  if (S.pc) {
    const al = S.alerts || [], seen = localStorage.getItem(ka);
    if (seen === null) localStorage.setItem(ka, Math.max(0, ...al.map(a => a.id)));
    else for (const a of al) if (a.id > +seen) { raise(a); localStorage.setItem(ka, a.id); }
  }
  if (S.feed) {
    const gave = S.feed.mine.filter(e => e.k === 'gaveup'), g = localStorage.getItem(kg);
    const newest = gave.reduce((m, e) => Math.max(m, ms(e.t)), +(g || 0));
    if (g !== null) for (const e of gave) if (ms(e.t) > +g) raise({ kind: 'gaveup', repo: '', n: e.n, title: e.x });
    localStorage.setItem(kg, newest);
  }
}

// ---- panels: the portal's (app.js) ----
function drawAges(S) {
  root.querySelectorAll('.age[data-at]').forEach(el => {
    const k = el.dataset.at, at = S.at?.[k], err = S.err?.[k], now = k === 'feed' ? Date.now() / 1000 : S.now;
    el.classList.toggle('stale', !!err || (at && (now - at) > 3 * EVERY[k] + 15));
    el.textContent = err ? 'error: ' + err.slice(0, 120) : at ? 'read ' + ago(at) : S.pc || k === 'feed' ? 'reading…' : 'needs your PC';
    el.title = err || '';
  });
}

function drawTeam(F, mine) {
  if (!F) return;
  const T = F.team;
  $('#team-sub').textContent = `${num(T.functions)} functions · ${kb(T.bytes)} of game code · from the live page's feed, generated ${ago(F.generated_at)}`;
  const rows = [['Written in Rust', T.rust, 'rust'], ['Proven', T.proven, 'proven'], ['Matched in C++', T.cpp, 'cpp']].map(([name, v, k]) =>
    `<div class="bar-row ${k}"><div class="bar-top"><b>${name}</b><span class="num">${num(v[0])} fns · <b>${v[1]}%</b> of functions · <b>${v[2]}%</b> of code</span></div>
     <div class="track"><div class="fill" style="width:${+v[1]}%"></div><div class="fill code" style="width:${+v[2]}%" title="${+v[2]}% of the code"></div></div></div>`);
  const bytes = `<dl class="kv team-bytes">
      <dt>Whole game</dt><dd><b>${num(T.bytes)}</b> bytes <span class="muted">(${kb(T.bytes)})</span></dd>
      <dt>Matched in C++, whole team</dt><dd><b>${num(T.cpp[3])}</b> bytes <span class="muted">(${+T.cpp[2]}%)</span></dd>
      ${token ? `<dt>Matched in C++, yours</dt><dd>${mine ? `<b>${num(mine.bytes)}</b> bytes <span class="muted">(${(100 * mine.bytes / T.bytes).toFixed(2)}%)</span>` : '…'}</dd>` : ''}
    </dl>`;
  $('#team-bars').innerHTML = bytes + rows.slice(0, 2).join('');   // the bytes, the Rust rows, then the Rust bar by state, then C++
  $('#team-cpp').innerHTML = rows[2];
  $('#team-stack').innerHTML = T.groups.map((g, i) => `<i style="width:${100 * g[1] / T.functions}%;background:var(--g${i})" title="${esc(g[0])}: ${num(g[1])} functions, ${kb(g[2])}"></i>`).join('');
  $('#team-legend').innerHTML = T.groups.map((g, i) => `<span style="--c:var(--g${i})">${esc(g[0])} <b class="num">${num(g[1])}</b></span>`).join('');
  const me = F.me, p14 = me.prs14 || [], top = Math.max(1, ...p14);
  $('#me').innerHTML = `<div class="big num">${num(me.cpp_fns)}</div>
    <div class="muted">C++ functions matched${me.cpp_rank ? ` · #${me.cpp_rank} of ${me.cpp_people} people` : ''} · ${me.cpp_share}% of the team's C++</div>
    <dl class="kv">
      <dt>Code size of my C++ matches</dt><dd>${mine ? `<b>${kb(mine.bytes)}</b> <span class="muted">(${num(mine.bytes)} bytes)</span>` : '…'}</dd>
      <dt>Share of all game code</dt><dd>${mine ? (100 * mine.bytes / T.bytes).toFixed(2) + '%' : '…'}</dd>
      <dt>Rust code written</dt><dd>${kb(me.rust_bytes)}</dd>
      <dt>Rust code proven</dt><dd>${kb(me.proven_bytes)}</dd>
      <dt>PRs merged, last 14 days</dt><dd>${num(p14.reduce((a, b) => a + b, 0))}</dd>
    </dl>
    <div class="spark" title="PRs merged per day, today on the right">${p14.map(x => `<i class="${x ? '' : 'z'}" style="height:${Math.max(8, 100 * x / top)}%" title="${+x}"></i>`).join('')}</div>`;
}

const spinner = '<span class="spinner"><span class="double-bounce1"></span><span class="double-bounce2"></span></span>';
const pill = st => `<span class="pill ${esc(st)}">${st === 'working' ? spinner : '<span class="still"></span>'}${esc(st[0].toUpperCase() + st.slice(1))}</span>`;

// "round 3 of 8 · pass 2 of 2": harness.py logs one event per round and restarts the round count at 1 for each pass
function roundsText(c, compiles) {
  if (!c || !c.rounds) return `${compiles.length} round${compiles.length === 1 ? '' : 's'}`;
  const last = compiles[compiles.length - 1], pass = Math.max(1, compiles.filter(x => x[0] === 1).length);
  return `round ${last ? num(last[0]) : 0} of ${num(c.rounds)}${c.passes > 1 ? ` · pass ${pass} of ${num(c.passes)}` : ''}`;
}

function harnessRows(a) {
  const rows = (a.active || []).slice(0, 3).map(r => {
    const comp = r.compiles.filter(c => c[3] === 'compile'), last = r.compiles[r.compiles.length - 1];
    const top = Math.max(0, ...comp.map(c => c[1] / c[2]));
    const chips = r.compiles.map(c => c[3] === 'compile'
      ? `<span class="chip ${band(c[1] / c[2])}${c[1] / c[2] === top ? ' best' : ''}" title="round ${esc(c[0])}, ${ago(c[4])}">${esc(c[1])}/${esc(c[2])}</span>`
      : `<span class="chip lo" title="round ${esc(c[0])}: nothing compiled">${esc(c[3])}</span>`).join('');
    const at = a.claim?.rowof?.[r.addr];  // fleet rows: place in the batch, the same cell the timeline shows
    return `<div class="row"><div class="row-h"><span><b>${at ? `Row ${esc(at)} of ${esc(a.claim.total)}` : r.n && r.n !== '-' ? 'Row ' + esc(r.n) : 'Past the table'}</b> · <span class="mono">0x${esc(r.addr)}</span> · #${esc(r.issue)}</span>
      <span>best <b class="${band(r.best)}">${pct(r.best)}</b></span></div>
      <div class="chips">${chips || '<span class="muted small">waiting for the first compile…</span>'}</div>
      <div class="small muted">${last ? 'last compile ' + ago(last[4]) : 'started ' + ago(r.started)} · ${roundsText(a.claim, r.compiles)}${r.seed > 0 ? ' · seeded at ' + pct(r.seed) : ''}</div></div>`;
  });
  if ((a.active || []).length > 3) rows.push(`<div class="small muted">and ${a.active.length - 3} more rows in progress</div>`);
  if (!rows.length) {
    const r = (a.recent || [])[0];
    rows.push(r ? `<div class="row a-line"><b>last row</b><span class="mono">0x${esc(r.addr)}</span> <span class="tag ${r.exact ? 'EXACT' : 'miss'}">${r.exact ? 'EXACT' : 'miss'}</span> ${esc((r.score || []).join('/'))} · ${ago(r.done)}</div>`
      : `<div class="row small muted">No rows logged yet. The per-compile log starts with the next harness run.</div>`);
  }
  return rows.join('');
}

// one of the fleet's own agents (the PC sends only those, never its other Codex or Claude sessions)
function agentCard(a) {
  if (a.kind !== 'harness') return '';
  const head = `${esc(a.name)}${a.lane ? ` <span class="muted">· ${esc(a.lane)}</span>` : ''}`;
  const c = a.claim, N = k => +c?.[k] || 0, total = N('total'), done = N('done'), running = N('running'), exact = N('exact');
  const at = Math.min(total, done + running), miss = done - exact, took = done + running;   // the furthest row it has started
  const claim = c && c.mine ? `<div class="claim"><div class="row-h small"><span>${c.batch ? `batch <b>${esc(c.batch)}</b> · ` : ''}took <b>${took}</b> of ${total} rows (${Math.round(100 * took / total) || 0}%) · ${running} running</span>
    <span><span class="ok">${exact} exact</span>${miss ? ` · <span class="bad">${miss} missed</span>` : ''}</span></div>
    <div class="strip slim">${[...String(c.cells || '')].map(k => `<i class="${esc(k)}"></i>`).join('') || '<i></i>'}</div></div>`
    : total ? `<div class="claim"><div class="row-h small"><span>${c.batch ? `batch <b>${esc(c.batch)}</b> · ` : ''}row <b>${at}</b> of <b>${total}</b> claimed · ${done} done · ${running} running</span>
    <span class="ok">${exact} exact</span></div>
    <div class="track slim" title="${done} of ${total} rows finished"><div class="fill" style="width:${100 * done / total}%"></div></div></div>` : '';
  const doing = c && c.activity ? `<div class="claim small"><span class="doing">⏳ ${esc(c.activity)}</span> <span class="muted">· for ${ago(c.since * 1000).replace(' ago', '')}</span></div>` : '';
  const body = `<div class="a-model">${esc(a.model)}${a.port ? ` · proxy :${esc(a.port)} ${a.proxy ? '<span class="ok">up</span>' : '<span class="bad">down</span>'}` : ''}</div>` + doing + claim + harnessRows(a);
  const foot = [`today ${num(a.today?.rows)} rows · <span class="ok">${num(a.today?.exact)} exact</span>`, `week ${num(a.week?.exact)} exact of ${num(a.week?.rows)}`,
    `tokens today ${tok(a.today?.tok?.[0])} in / ${tok(a.today?.tok?.[1])} out`, a.last ? 'last event ' + ago(a.last) : 'no events yet'];
  const re = `<button class="mini" data-cmd="restart" data-agent="${esc(String(a.name).toLowerCase())}" ${CAN ? '' : 'disabled'} title="Stops this agent, then starts the fleet again">Restart</button>`;
  return `<div class="agent ${esc(a.state)}"><div class="a-head">${logo(a.name, a.logo)}<div><div class="a-name">${head}</div></div>${pill(String(a.state || 'idle'))}${re}</div>
    ${body}<div class="a-foot">${foot.map(f => `<span>${f}</span>`).join('')}</div></div>`;
}

// ---- Workers: the fleet portal's own Workers page (portal/workers.html and workers.js), from the part report.py adds to
//      the board: each row as a short list in the order its 'cols' gives, and never a failed call's message. Past the
//      mailbox's 64 KB the PC sends fewer rows ('cut'); each agent's totals ('tot') still count them all. ----
const dur = s => s == null || !isFinite(s) ? '–' : s < 60 ? Math.round(s) + ' s' : s < 3600 ? `${Math.floor(s / 60)} min` : `${Math.floor(s / 3600)} h ${Math.floor(s % 3600 / 60)} min`;
const many = (n, one, more) => `${num(n)} ${+n === 1 ? one : more || one + 's'}`;
const W_STATES = [['running', 'Running', ['running', 'stopped']], ['queued', 'Queue', ['queued']], ['exact', 'Exact', ['exact']],
  ['missed', 'Missed', ['missed']], ['error', 'Failed, will retry', ['error']], ['released', 'Handed back', ['released']]];
// what a running row's worker does now: the last thing its call log or its events said
const W_PHASE = { ask: ['Thinking', 'cop', 'Waiting for the model’s reply'], reply: ['Compiling', 'ok', 'Compiling the reply and comparing it with the game'],
  failed: ['Retrying', 'amber', 'The last call failed; it waits, then asks again'], line: ['In line', '', 'Waits for another call of this key to end: the limit follows what the provider keeps up with'],
  hold: ['Spending limit', 'amber', 'Waiting until the last hour cost less than the limit'], quiet: ['Quiet', 'bad', 'Nothing logged for 20 minutes'], '': ['Working', 'cop', 'Between two logged steps'] };
const W_STATE = { stopped: ['Stopped', 'bad', 'The fleet of this agent does not run'], queued: ['Queued', '', 'Waits for a free worker'],
  exact: ['Exact', 'ok', ''], missed: ['Missed', 'bad', ''], error: ['Failed', 'amber', 'Its model call failed for good; the batch tries it again'],
  released: ['Handed back', '', 'Back on its issue for others'] };
const wPhase = r => (r.state === 'running' ? own(W_PHASE, r.phase || '') || W_PHASE[''] : own(W_STATE, r.state)) || ['?', '', ''];
const wRatio = r => Array.isArray(r.best) && +r.best[1] ? +r.best[0] / +r.best[1] : -1;
const wTok = r => (+r.tok?.[0] || 0) + (+r.tok?.[1] || 0);
let WS, WD = null, wTab = 'running', wSort = 'start', wDir = 1, wOpen = '';   // the PC's part as sent, and read back as the page's rows
const wTime = r => r.secs ?? (r.start ? (r.state === 'running' ? WD.now : r.last) - r.start : null);
// key, title, value to sort by, cell, its label on a phone
const W_COLS = [
  ['addr', 'Function', r => String(r.addr), r => `<b class="mono">${esc(r.addr)}</b>`],
  ['bytes', 'Bytes', r => +r.bytes || 0, r => num(r.bytes), 'B'],
  ['worker', 'Worker', r => String(r.worker || r.agent), r => esc(r.worker || r.agent)],
  ['phase', 'Now', r => wPhase(r)[0], r => { const [t, c, why] = wPhase(r); return `<span class="w-pill ${c}" title="${esc(why)}">${t}${r.state === 'running' && r.phase && r.since ? ` <i>${dur(Math.max(0, WD.now - r.since))}</i>` : ''}</span>`; }],
  ['best', 'Best match', wRatio, r => { const q = wRatio(r); return q < 0 ? '<span class="muted">–</span>'
    : `<div class="w-best" title="${num(r.best[0])} of ${num(r.best[1])} words equal"><div class="track slim"><div class="fill ${r.state === 'exact' ? 'ok' : band(q)}" style="width:${Math.min(100, Math.max(0, 100 * q))}%"></div></div><span>${num(r.best[0])}/${num(r.best[1])}</span></div>`; }],
  ['compiles', 'Compiles', r => r.compiles ?? -1, r => r.compiles == null ? '–' : num(r.compiles), 'compiles'],
  ['replies', 'Replies', r => r.replies ?? -1, r => r.replies == null ? '–' : num(r.replies), 'replies'],
  ['failed', 'Failed calls', r => r.failed ?? -1, r => r.failed ? `<span class="amber">${num(r.failed)}</span>` : r.failed == null ? '–' : '0', 'failed'],
  ['tok', 'Tokens', wTok, r => wTok(r) ? tok(wTok(r)) : '–', 'tokens'],
  ['start', 'Time', r => r.state === 'running' ? +r.start || 0 : -(wTime(r) ?? -1), r => dur(wTime(r)), ''],
  ['last', 'Last step', r => -(+r.last || 0), r => r.last ? dur(Math.max(0, WD.now - r.last)) + ' ago' : '–'],
];
const W_LEFT = new Set(['addr', 'worker', 'phase', 'best']);   // text columns

function wDetails(r) {   // the page's row details, without the last failed call's message (that stays on your PC)
  const out = [], t = r.tok || [0, 0];
  if (!r.start && !r.replies) out.push(r.state === 'queued' ? 'No worker has had it yet.' : 'Its log has no steps to show.');
  if (wTok(r)) out.push(`${num(t[0])} tokens in, ${num(t[1])} out.`);
  const n = [r.restarts && many(r.restarts, 'fresh start'), r.listings && many(r.listings, 'different listing'),
    r.local && many(r.local, 'compiler-barrier try', 'compiler-barrier tries') + ' without the model', r.empty && many(r.empty, 'empty reply', 'empty replies')].filter(Boolean);
  if (n.length) out.push(n.join(' · '));
  if (r.start) out.push('This try began at ' + new Date(ms(r.start)).toLocaleTimeString() + '.');
  out.push(`Batch ${r.batch ?? '?'}${r.issue ? ', issue #' + r.issue : ''}.`);
  return out;
}

const wKpi = (title, big, sub) => `<div class="card kpi"><span class="muted small">${title}</span><b>${big}</b><small class="muted">${sub}</small></div>`;

function drawWorkers(W) {
  if (W !== WS) {   // a new board: its rows back to the page's objects, each with its agent's batch and issue
    WS = W;
    const ag = new Map((W?.agents || []).map(a => [a.name, a])), cols = Array.isArray(W?.cols) ? W.cols : [];
    WD = W && Array.isArray(W.rows) ? { ...W, agents: W.agents || [], rows: W.rows.filter(Array.isArray).map(x => {
      const r = Object.fromEntries(cols.map((k, i) => [k, x[i]]));
      return { ...r, batch: ag.get(r.agent)?.batch, issue: ag.get(r.agent)?.issue };
    }) } : null;
  }
  $('#w-none').hidden = $('#w-all').hidden = false;
  $(WD ? '#w-none' : '#w-all').hidden = true;
  const m = WD?.machine;
  $('#w-age').textContent = !WD ? '' : `${m ? `${m.cpu == null ? '' : `CPU ${num(m.cpu)}% · `}${num(m.free)} GB RAM free · ` : ''}read ${ago(WD.now)}`;
  if (!WD) {
    $('#w-none').textContent = W === undefined ? "Your PC's lsc4-fleet is older than this card: update it and restart its portal."
      : W === false ? "Too much for the board this time (it holds 64 KB): your PC's own Workers page has it all."
      : "Your PC couldn't read its Workers page this time; it tries again with its next board.";
    return;
  }
  const names = WD.agents.map(a => String(a.name)), sel = $('#w-agent'), was = sel.value;
  if (sel.dataset.names !== names.join()) {
    sel.dataset.names = names.join();
    sel.length = 1;
    for (const n of names) sel.add(new Option(n, n));
    sel.value = names.includes(was) ? was : '';
  }
  const who = sel.value, q = $('#w-find').value.trim().toUpperCase().replace(/^0X/, '');
  const A = WD.agents.filter(a => !who || a.name === who), T = Object.entries(WD.tot || {}).filter(([k]) => !who || k === who).map(([, t]) => t || {});
  const sum = k => T.reduce((n, t) => n + (+t[k] || 0), 0), run = sum('running'), exact = sum('exact'), done = exact + sum('missed');
  $('#w-kpis').innerHTML = wKpi('Workers busy', num(run), `of ${num(A.filter(a => a.up).reduce((n, a) => n + (+a.slots || 0), 0))} · ${num(sum('queued') + sum('error'))} rows waiting`)
    + wKpi('Exact', num(exact), done ? `${Math.round(100 * exact / done)}% of ${num(done)} finished` : 'none finished yet')
    + wKpi('Compiles', num(sum('compiles')), `${num(sum('replies'))} replies`)
    + wKpi('Tokens', tok(sum('tin') + sum('tout')), `${tok(sum('tin'))} in · ${tok(sum('tout'))} out`)
    + (T.some(t => t.known) ? wKpi('Failed calls', num(sum('failed')), 'retried by themselves') : wKpi('Failed calls', '–', 'counted once the agent restarts'));

  $('#w-span').textContent = `· last ${num((+WD.span || 300) / 60)} min`;
  $('#w-prov').innerHTML = A.map(a => {
    const p = a.provider || {}, bad = Object.entries(p.codes || {}), s = a.spending, pace = Array.isArray(a.pace) ? a.pace : [];
    const facts = !a.up ? ['not running'] : [`${num(p.rpm)} replies/min`, many(p.compiles || 0, 'compile'),
      p.median != null && `${dur(+p.median)} a reply`, p.out_tpm != null && `${tok(p.out_tpm)} tokens out/min`,
      ...pace.map((x, i) => `<span title="${esc(x?.note || '')}. It rises while the provider keeps up.">${pace.length > 1 ? `key ${i + 1}: ` : ''}${num(x?.running)} of at most ${num(x?.limit)} calls at once</span>`),
      p.empty && `<span class="amber">${many(p.empty, 'empty reply', 'empty replies')}</span>`,
      bad.length ? `<span class="amber">failed: ${bad.map(([c, n]) => `${num(n)} × ${esc(c)}`).join(', ')}</span>` : p.known && 'no failed calls',
      s && `<span class="${+s.usd >= +s.limit ? 'amber' : ''}" title="The whole account, whoever else uses the key">${s.at ? `$${(+s.usd || 0).toFixed(2)} of $${num(s.limit)} in the last hour` : `limit $${num(s.limit)} an hour, nothing read yet`}</span>`];
    return `<div class="w-prov"><span class="dot ${a.up ? 'on' : 'off'}"></span><b>${esc(a.name)}</b><span class="muted small">${esc(a.model || '')}${a.batch ? ` · batch ${esc(a.batch)}` : ''}${a.loop === 'search' ? ' · search loop' : ''}</span>
      <span class="w-facts num">${facts.filter(Boolean).join(' · ')}</span>${Array.isArray(a.activity) && a.activity[0] ? `<span class="small w-act">${esc(a.activity[0])}</span>` : ''}</div>`;
  }).join('') || '<p class="muted">No agent has a batch yet. Add one under Settings and start the fleet.</p>';

  const rows = WD.rows.filter(r => (!who || r.agent === who) && (!q || String(r.addr).includes(q)));
  const count = ([, , st]) => q ? rows.filter(r => st.includes(r.state)).length : st.reduce((n, k) => n + sum(k), 0);   // all of them, sent or not
  $('#w-states').innerHTML = W_STATES.map(s => [s[0], s[1], count(s)]).filter(([k, , c]) => c || k === wTab || !['error', 'released'].includes(k))
    .map(([k, n, c]) => `<button data-tab="${k}" aria-pressed="${k === wTab}">${n} <i>${num(c)}</i></button>`).join('');
  const val = W_COLS.find(c => c[0] === wSort)[2], tab = W_STATES.find(s => s[0] === wTab)[2];
  const list = rows.filter(r => tab.includes(r.state)).sort((a, b) => {
    const x = val(a), y = val(b);
    return wDir * (typeof x === 'string' ? x.localeCompare(y) : x - y) || String(a.addr).localeCompare(String(b.addr));
  });
  $('#w-head').innerHTML = W_COLS.map(([k, t]) => `<th scope="col"${W_LEFT.has(k) ? ' class="l"' : ''} aria-sort="${k === wSort ? wDir > 0 ? 'ascending' : 'descending' : 'none'}"><button data-sort="${k}">${t}${k === wSort ? wDir > 0 ? ' ↑' : ' ↓' : ''}</button></th>`).join('');
  const focus = root.activeElement?.dataset?.row;
  $('#w-body').innerHTML = list.map(r => {
    const id = r.agent + r.addr, on = id === wOpen;
    return `<tr class="w-row${on ? ' open' : ''}" data-row="${esc(id)}" tabindex="0" aria-expanded="${on}">${W_COLS.map(c =>
      { const h = c[3](r), z = h === '–' || h.endsWith('>–</span>') || c[0] === 'failed' && !r.failed;   // z: nothing to say (a phone leaves it out)
        return `<td class="num c-${c[0]}${W_LEFT.has(c[0]) ? ' l' : ''}${c[4] != null ? ' w-n' : ''}${z ? ' z' : ''}"${c[4] ? ` data-l="${c[4]}"` : ''}>${h}</td>`; }).join('')}</tr>`
      + (on ? `<tr class="w-more"><td colspan="${W_COLS.length}">${wDetails(r).map(l => `<p>${esc(l)}</p>`).join('')}</td></tr>` : '');
  }).join('') || `<tr><td class="muted w-none" colspan="${W_COLS.length}">No rows here.</td></tr>`;
  if (focus) root.querySelector(`[data-row="${window.CSS.escape(focus)}"]`)?.focus({ preventScroll: true });
  $('#w-count').textContent = many(list.length, 'row') + (+WD.cut ? ` · your PC sent ${num(WD.rows.length)} of its ${num(WD.rows.length + +WD.cut)} rows (the board holds 64 KB); its own Workers page has them all` : '');
}

// uTorrent-style strip per fleet agent: one cell per row of the batch headed to its next PR, lowest address on the left
// elapsed h:mm:ss from epoch seconds t0 to t1 (or now)
const clock = (t0, t1) => {
  const d = Math.max(0, Math.floor((t1 || Date.now() / 1000) - t0)), p = n => String(n).padStart(2, '0');
  return `⏱ ${Math.floor(d / 3600)}:${p(Math.floor(d / 60) % 60)}:${p(d % 60)}`;
};
let FLEET = [];
// settings stop_at: when the fleet stops starting rows (Muse: an hour before its free period ends)
const stopText = s => {
  const h = (s - Date.now() / 1000) / 3600;
  return !(h > 0) ? '<b class="bad">stopped: starts no more rows</b>'
    : `starts no rows after <b>${new Date(s * 1000).toLocaleString([], { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}</b> (in ${h >= 1 ? Math.floor(h) + ' h' : Math.ceil(h * 60) + ' min'})`;
};

// By size: the portal's table, from the PC's holders.py and its batches (numbers only; the label is escaped)
function drawSizes(Z) {
  $('#sizes-sec').hidden = !(Array.isArray(Z) && Z.length);
  if (!Array.isArray(Z) || !Z.length) return;
  const pc = (a, b) => +b ? 100 * (+a || 0) / +b : 0;
  $('#sizes').innerHTML = `<table class="sizes"><thead><tr><th scope="col">Size</th><th scope="col" class="w">Matched</th>
    <th scope="col">Done</th><th scope="col">Left</th><th scope="col" title="Free for you to claim now, tried before or not">Open to you</th><th scope="col" title="A fleet batch runs it, a first-list queues it for the next claim, or you claimed it">Yours now</th><th scope="col" title="The network system: not handed out yet (JOIN.md section 7)">Network</th><th scope="col" title="In another manager's hand-out table: ask its owner first">Others' hand-outs</th><th scope="col" title="Someone else's live claim (under 7 days old)">Claimed by others</th><th scope="col" title="Named in an open pull request, or SDK-supplied / not here yet">Other</th><th scope="col">Total</th><th scope="col">Muse tried</th>
    <th scope="col">Muse matched</th><th scope="col">Typical compiles</th><th scope="col">Typical time a row</th></tr></thead><tbody>` +
    Z.map(r => {
      const p = pc(r.matched, r.total), m = r.muse, h = r.held, hc = k => h ? num(h[k] || 0) : '…';
      return `<tr${r.hi === 256 ? ' class="cap"' : ''}><th scope="row">${esc(r.label)}</th>
        <td class="w" title="${kb(r.matched_bytes)} of ${kb(r.bytes)} of code matched"><div class="track slim"><div class="fill" style="width:${p}%"></div></div><span class="num small">${p.toFixed(1)}%</span></td>
        <td class="num ok">${num(r.matched)}</td><td class="num">${num(r.total - r.matched)}</td>
        <td class="num"><b>${hc('open')}</b></td><td class="num">${hc('yours')}</td><td class="num muted">${hc('network')}</td>
        <td class="num muted">${hc('handout')}</td><td class="num muted">${hc('claimed')}</td>
        <td class="num muted" title="${h ? `${num(h.pr || 0)} named in open pull requests, ${num(h.not_out || 0)} SDK or not here yet` : ''}">${h ? num((+h.pr || 0) + (+h.not_out || 0)) : '…'}</td>
        <td class="num muted">${num(r.total)}</td>
        ${m ? `<td class="num">${num(m.tried)}</td><td class="num">${Math.round(pc(m.exact, m.tried))}%</td><td class="num">${num(m.compiles)}</td>
        <td class="num">${m.minutes == null ? '–' : (+m.minutes || 0) + ' min'}</td>` : '<td colspan="4" class="muted">not tried</td>'}</tr>`;
    }).join('') + '</tbody></table>';
}

function drawFleet(F) {
  FLEET = F || [];
  $('#fleet-sec').hidden = !(F && F.length);
  if (!F || !F.length) return;
  $('#fleet').innerHTML = F.map((t, ti) => {
    const n = k => t.cells.split(k).length - 1, done = n('e') + n('m');
    return `<div class="tl"><div class="row-h small"><span><b>${esc(t.agent[0].toUpperCase() + t.agent.slice(1))}</b> · batch <b>${esc(t.batch)}</b>${t.issue ? ' · #' + esc(t.issue) : ''} · ${t.pr ? 'in PR #' + esc(t.pr) : 'goes into the next PR'}${t.started ? ` · <span class="timer${t.ended ? ' done' : ''}" data-t0="${+t.started}" data-t1="${+t.ended || ''}" title="${t.ended ? 'first row started to last row finished' : 'time since its first row started'}">${clock(t.started, t.ended)}</span>` : ''}${t.activity ? ` · <span class="doing">${esc(t.activity)}</span>` : ''}</span>
      <span><b class="ok">${num(t.exact_bytes)}</b> / ${num(t.bytes)} bytes · <b>${done}</b> of <b>${t.cells.length}</b> rows · <span class="ok">${n('e')} exact</span> · <span class="bad">${n('m')} missed</span> · <span class="mid">${n('r')} running</span> · ${n('q')} waiting</span></div>
      ${t.keys ? `<div class="small muted fleet-cfg">${num(t.keys)} keys × ${num(t.jobs)} jobs = <b>${num(t.keys * t.jobs)}</b> rows at once · claims of up to ${num(t.claim)} rows (fewer as rows get bigger, at least ${num(t.keys * t.jobs)}) · <b>${num(t.pace)}</b> rows an hour over the last 30 min (<span class="ok">${num(t.pace_exact)} exact</span>)${t.stop_at ? ' · ' + stopText(+t.stop_at) : ''}</div>` : ''}
      <div class="strip">${[...t.cells].map((k, i) => `<i class="${esc(k)}" data-t="${ti}:${i}"></i>`).join('')}</div></div>`;
  }).join('');
}

// One styled tooltip for the whole board: timeline cells build theirs from FLEET, anything else uses its title
const TIP = $('#tip');
const STATE_NAME = { e: 'exact', m: 'missed', r: 'running', q: 'waiting' };
function tipFor(el) {
  if (el.dataset.t) {
    const [ti, i] = el.dataset.t.split(':').map(Number), t = FLEET[ti], k = t?.cells[i], tip = t?.tips?.[i];
    if (!tip) return null;
    const [addr, size, key, score] = tip;
    return `<div class="tip-h"><span class="sw ${esc(k)}"></span>Row ${i + 1} of ${t.cells.length} · <b>${own(STATE_NAME, k) || ''}</b></div>
      <div class="tip-addr">0x${esc(addr)}</div>
      <div class="tip-sub">${esc(size)} bytes${key ? ' · ' + esc(key) : ''}${score ? ' · ' + esc(score) : ''}</div>`;
  }
  if (el.hasAttribute('title')) { el.dataset.title = el.title; el.removeAttribute('title'); }  // keeps the browser's own tooltip away
  return el.dataset.title ? esc(el.dataset.title) : null;
}
$('#view').addEventListener('mouseover', e => {
  const el = e.target.closest?.('[data-t],[title],[data-title]'), h = el && tipFor(el);
  TIP.classList.toggle('on', !!h);
  if (h) TIP.innerHTML = h;
});
$('#view').addEventListener('mousemove', e => {
  if (!TIP.classList.contains('on')) return;
  const w = TIP.offsetWidth, hgt = TIP.offsetHeight;
  TIP.style.left = Math.min(innerWidth - w - 8, e.clientX + 14) + 'px';
  TIP.style.top = (e.clientY + 18 + hgt > innerHeight ? e.clientY - hgt - 12 : e.clientY + 18) + 'px';
});
$('#view').addEventListener('scroll', () => TIP.classList.remove('on'), { passive: true });

function drawPRs(P, gates) {
  if (!P) return;
  const slot = (key, p) => {
    const g = key === 'rust' && gates?.[p.number];
    return `<div class="slot"><div><a href="${link(p.url)}" target="_blank" rel="noopener">#${esc(p.number)}</a> ${p.isDraft ? '<span class="chip mid">draft</span>' : ''}</div>
      <div class="t">${esc(p.title)}</div>
      <div class="chips">${(p.issues || []).map(i => `<span class="chip">#${esc(i)}</span>`).join('')}</div>
      <div class="muted small">open ${ago(p.createdAt)}${g ? ` · gate: ${esc(g[1])} ${ago(g[0])}` : ''}</div></div>`;
  };
  let slots = '', claims = [], past = [];
  for (const key of ['cpp', 'rust']) {
    const R = P[key];
    if (!R) continue;
    const all = R.prs.filter(p => p.state === 'OPEN').sort((a, b) => a.createdAt < b.createdAt ? -1 : 1);
    const draft = all.find(p => p.isDraft), open = all.filter(p => p !== draft);   // one draft is free; a second counts toward the 3
    const cells = [0, 1, 2].map(i => open[i] ? slot(key, open[i]) : '<div class="slot free">Free slot</div>').concat(open.slice(3).map(p => slot(key, p)))
      .concat(draft ? slot(key, draft) : '<div class="slot free">Free draft slot<span class="small">for one stuck PR</span></div>');
    slots += `<div class="repo"><div class="repo-h"><b>${REPO[key]} repo</b><span class="${open.length >= 3 ? 'bad' : 'muted'}">${open.length} of 3 open &middot; ${draft ? 1 : 0} of 1 draft</span></div><div class="slots">${cells.join('')}</div></div>`;
    claims.push(...(R.claims || []).map(c => ({ ...c, key })));
    past.push(...R.prs.filter(p => p.state !== 'OPEN').map(p => ({ ...p, key })));
  }
  $('#slots').innerHTML = slots;
  $('#claims').innerHTML = claims.length ? '<div class="list">' + claims.map(c => `<div class="li"><span class="tag">${REPO[c.key]}</span>
    <a href="${link(c.url)}" target="_blank" rel="noopener">#${esc(c.number)} ${esc(c.title)}</a><span class="${days(c.updatedAt) >= 6 ? 'bad' : 'muted'}">${ago(c.updatedAt)}</span></div>`).join('') + '</div>'
    : '<div class="small muted">No open issues assigned to you.</div>';
  past.sort((a, b) => (b.mergedAt || b.closedAt) > (a.mergedAt || a.closedAt) ? 1 : -1);
  $('#past').innerHTML = '<div class="list">' + past.slice(0, 14).map(p => `<div class="li"><span class="tag ${esc(p.state)}">${esc(p.state.toLowerCase())}</span>
    <a href="${link(p.url)}" target="_blank" rel="noopener">${REPO[p.key]} #${esc(p.number)} ${esc(p.title)}</a><span class="muted">${ago(p.mergedAt || p.closedAt)}</span></div>`).join('') + '</div>';
}

const gauge = (label, w) => !w || w.pct == null ? '' : `<div class="gauge"><span>${label}</span><div class="track"><div class="fill${w.pct >= 90 ? ' hot' : ''}" style="width:${Math.min(100, +w.pct)}%"></div></div>
  <span class="num">${Math.round(w.pct)}% · ${w.resets == null ? 'not started' : 'resets in ' + until(w.resets)}</span></div>`;

function drawUsage(U) {
  if (!U) return;
  const box = (name, title, tag, inner) => `<div class="u"><div class="u-h">${logo(name, (U.agents || []).find(a => a.name === name)?.logo)}<b>${esc(title)}</b>${tag ? `<span class="tag">${esc(tag)}</span>` : ''}</div>${inner}</div>`;
  const err = e => `<div class="small err">${esc(e.err)}</div>${e.hint ? `<div class="small muted">Sign it in once: <span class="mono">${esc(e.hint)}</span></div>` : ''}`;
  let h = '';
  for (const k of Object.keys(U).filter(k => k.startsWith('Claude'))) {
    const C = U[k], old = Date.now() - ms(C.read) > 3600e3;
    h += box('Claude', k, C.plan && C.plan + ' plan', C.err ? err(C) : gauge('5 hours', C.windows?.[0]) + gauge('Week', C.windows?.[1]) +
      `<div class="small ${old ? 'mid' : 'muted'}">${C.cost != null ? `this session $${(+C.cost).toFixed(2)} at API prices (your plan covers it) · ` : ''}` +
      `as of ${ago(C.read)}${C.src === 'cache' ? ', when Claude Code last started' : ', from the status line'}</div>`);
  }
  for (const k of Object.keys(U).filter(k => k.startsWith('Codex'))) {
    const X = U[k];
    h += box('Codex', k, X.plan && X.plan + ' plan', X.err ? err(X) : gauge('5 hours', X.windows?.[0]) + gauge('Week', X.windows?.[1]) +
      `<div class="small ${X.reached ? 'bad' : 'muted'}">${X.reached ? 'Limit reached · ' : ''}credits: ${esc(X.credits?.unlimited ? 'unlimited' : X.credits?.balance ?? '0')}</div>`);
  }
  for (const M of U.agents || []) {   // one box per agent in the settings
    const A = M.aws, free = M.free_until && ms(M.free_until) > Date.now();
    const rl = Object.entries(M.rl || {}).filter(([, v]) => v);
    const title = `${M.name[0].toUpperCase() + M.name.slice(1)} (${M.keys > 1 ? M.keys + ' API keys' : String(M.connect).endsWith('-cli') ? 'subscription' : M.connect === 'litellm' ? 'via LiteLLM' : 'API key'})`;
    h += box(M.name, title, M.model, (A ? (A.err ? err(A) : `<div class="gauge"><span>Credits</span>
      <b class="num ${A.credits < 20 ? 'bad' : 'ok'}" style="grid-column:span 2">$${(+A.credits).toFixed(2)} ${esc(A.unit || '')} left · plan ends ${esc((A.expires || '').slice(0, 10))}</b></div>`) : '') +
      (M.free_until ? `<div class="small ${free ? 'ok' : ''}">${free ? `muse-ember-1.1 is free until Dec 15, 11:59 PM PT (${until(M.free_until)} left)` : `this week $${(+M.cost_week).toFixed(2)} at $0.07 / $0.35 per 1M tokens`}</div>` : '') +
      `<div class="small muted">tokens today ${tok(M.today?.[0])} in / ${tok(M.today?.[1])} out · week ${tok(M.week?.[0])} / ${tok(M.week?.[1])}</div>` +
      rl.map(([w, v]) => `<div class="small muted">${esc(w)} per-minute room: ${esc(Object.entries(v).filter(([k]) => k.includes('remaining')).map(([k, x]) => k.replace(/.*remaining-/, '') + ' ' + x).join(', '))}</div>`).join('') +
      (M.billing ? `<div class="small muted"><a href="${billLink(M.billing)}" target="_blank" rel="noopener">billing page</a></div>` : ''));
  }
  $('#usage').innerHTML = h || '<div class="small muted">No agents yet: add one on your PC\'s settings page.</div>';
}

function drawActivity(S) {
  const items = [];
  for (const a of S.alerts || []) items.push({ t: ms(a.t), tag: a.kind, text: `${REPO[a.repo] || ''} #${a.n} ${a.title}` });
  for (const a of S.agents || []) for (const r of a.recent || [])
    items.push({ t: ms(r.done), tag: r.exact ? 'EXACT' : 'miss', text: `${a.name}${a.lane ? ' ' + a.lane : ''}: ${r.n && r.n !== '-' ? 'row ' + r.n + ' ' : ''}0x${r.addr} ${(r.score || []).join('/')}` });
  for (const e of S.feed?.mine || []) items.push({ t: ms(e.t), tag: e.k, text: (e.n ? '#' + e.n + ' ' : '') + (e.x || '') });
  items.sort((a, b) => b.t - a.t);
  $('#activity').innerHTML = items.length ? '<div class="list">' + items.slice(0, 30).map(i => `<div class="li"><span class="tag ${esc(i.tag)}">${esc(i.tag)}</span>
    <span>${esc(i.text)}</span><span class="muted">${ago(i.t)}</span></div>`).join('') + '</div>' : '<div class="small muted">Nothing yet. PR merges and closes since the portal started, your events in the live feed, and harness compiles land here.</div>';
}

function drawNear(N) {
  if (!N) return;
  $('#near').innerHTML = N.length ? '<div class="list">' + N.map(r => `<div class="li"><span class="mono">0x${esc(r[0])}</span>
    <span><b class="${band(r[1])}">${pct(r[1])}</b> <span class="muted">${esc(r[2])} · ${esc(r[3])}${r[4] && r[4] !== '-' ? ' · row ' + esc(r[4]) : ''}</span></span><span></span></div>`).join('') + '</div>'
    : '<div class="small muted">None right now.</div>';
}

function drawWarnings(S, w) {
  for (const [k, R] of Object.entries(S.prs || {})) {
    const all = R.prs.filter(p => p.state === 'OPEN'), open = all.length - (all.some(p => p.isDraft) ? 1 : 0);
    if (open >= 3) w.push(`${REPO[k]} repo: all 3 PR slots are full. No new PR there until one merges.`);
    for (const c of R.claims || []) if (days(c.updatedAt) >= 6) w.push(`${REPO[k]} #${c.number} has had no activity for ${Math.floor(days(c.updatedAt))} days. At 7, others may take it.`);
  }
  const acts = Object.values(S.prs || {}).flatMap(R => R.prs.flatMap(p => [p.createdAt, p.mergedAt, p.closedAt])).filter(Boolean).map(ms);
  if (acts.length && (Date.now() - Math.max(...acts)) / 86400000 >= 12) w.push('No PR activity for 12 days: hand-outs close after 14 days without a claim, comment, push or PR.');
  for (const [k, X] of Object.entries(S.usage || {})) if (k.startsWith('Codex') && X.reached) w.push(`${k} has hit a usage limit. The 5-hour window resets in ${until(X.windows?.[0]?.resets)}.`);
  for (const M of S.usage?.agents || []) {
    const A = M.aws;
    if (A && A.credits != null && A.credits < 20) w.push(`AWS credits are down to $${(+A.credits).toFixed(2)}: ${M.name} runs on them.`);
    if (M.free_until && ms(M.free_until) > Date.now() && ms(M.free_until) - Date.now() < 2 * 86400000) w.push(`Muse Ember stops being free in ${until(M.free_until)} (${M.name}).`);
  }
  if (S.setup?.draining) w.push('Finishing the batches in hand: your fleet claims no more and stops when they are done. Start fleet takes this away.');
  if (S.pc && !S.setup?.pub) w.push("Your PC's lsc4-fleet is older than this board: update it and restart its portal to use all of Settings here.");
  if (S.setup?.agents && !S.setup.agents.length) w.push('No agents set up yet: press Settings, then Add an agent.');
  $('#warn').hidden = !w.length;
  $('#warn').innerHTML = w.map(x => `<div>${esc(x)}</div>`).join('');
}

// ---- commands: a button posts one to the mailbox; your PC picks it up (every 3 s for a minute after) and answers ----
const CMD = { start: 'Start fleet', stop: 'Stop fleet', drain: 'Finish batches', alerts: 'Test alerts', restart: 'Restart', set: 'Save',
  add: 'Add an agent', remove: 'Remove', key: 'Add key', dropkey: 'Remove key', files: 'Save repos, port and PR limit', path: 'Set a path', browse: 'Browse on your PC' };
const JOBN = { check: 'Check setup', setup: 'Set up repos', test: 'Test', dryrun: 'Dry-run claim' };
const SURE = {
  start: () => 'Start your fleet?\n\nIt claims rows on GitHub in your name and works through them until you stop it.',
  stop: () => 'Stop your fleet now?\n\nEvery agent stops at once; the rows in progress go back in its queue for next time.',
  restart: a => `Restart ${a.agent}?\n\nIt stops ${a.agent}, then starts the fleet again: any agent that isn't running starts too, and claims rows on GitHub in your name.`,
  remove: a => `Remove ${a.agent}?\n\nIts keys stay in keys.json on your PC until you remove them.`,
  dropkey: a => `Remove ${a.key} from ${a.agent}?\n\nIt goes from keys.json on your PC too.`,
};
const SAYS = { sending: 'sending…', pending: 'sent… waiting for your PC', running: 'your PC is on it…', done: 'done ✓', failed: 'failed',
  expired: 'expired: your PC did not pick it up within 2 minutes, so it never ran' };
const say = c => (c.command === 'job' ? JOBN[c.args?.kind] || 'Job' : CMD[c.command] || c.command) + (c.args?.agent ? ' ' + c.args.agent : '') +
  (c.command === 'set' ? ': ' + Object.entries(c.args).filter(([k]) => k !== 'agent').map(([k, v]) => `${k} ${v === '' ? '(default)' : v}`).join(', ') : '') +
  (c.command === 'add' ? ': ' + (last?.data?.setup?.presets?.[c.args.preset]?.label || c.args.preset) : '') +
  (c.command === 'dropkey' ? ' ' + c.args.key : '') + (c.command === 'files' ? ': ' + Object.keys(c.args).join(', ') : '') +
  (c.command === 'browse' ? ': ' + (own(FILES, c.args?.field)?.[0] || '') : '');
const answer = r => String(r || '');
let CAN = false, sending = null;
async function send(command, args = {}, quiet) {
  if (!quiet && SURE[command] && !confirm(SURE[command](args))) return false;
  sending = { command, args: command === 'key' ? { agent: args.agent } : command === 'path' ? {} : args, state: 'sending', created: Date.now() / 1000 };
  drawCmds();
  try {
    const r = await fetch(API + '/command', { method: 'POST', headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
      body: JSON.stringify({ command, args }) });
    if (r.status === 401) return signOut();
    const o = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(o.error || 'the sign-in server answered ' + r.status);
    sending = null;
    await load();   // shows it as sent, then reads every 3 s until your PC answers
    return true;
  } catch (e) {
    sending = { ...sending, state: 'failed', result: "couldn't send it: " + (e.message || e) };
    drawCmds();
    return false;
  }
}
const busy = () => sending?.state === 'sending' || (last?.commands || []).some(c => (c.state === 'pending' || c.state === 'running') && last.now - c.created < 180);
const cmdLine = c => `<b>${esc(SAYS[c.state] || c.state)}</b> ${esc(say(c))} <span class="muted">${ago(c.created)}</span>` +
  (c.result && (c.state === 'done' || c.state === 'failed') ? `<span class="out">${esc(answer(c.result))}</span>` : '');
function drawCmds() {
  const all = [...(sending ? [sending] : []), ...(last?.commands || [])];
  const top = all.filter(c => ['sending', 'pending', 'running'].includes(c.state) || Date.now() / 1000 - c.created < 120).slice(0, 3);   // older ones stay under their card
  $('#cmds').hidden = !top.length;
  $('#cmds').innerHTML = top.map(c => `<div class="cmd ${esc(c.state)}"><b>${esc(say(c))}</b><span class="st">${esc(SAYS[c.state] || c.state)}${c.state === 'failed' && c.result ? ': ' + esc(answer(c.result)) : ''}</span>
      <span class="muted when">${ago(c.created)}</span>${c.state === 'done' && c.result ? `<div class="out">${esc(answer(c.result))}</div>` : ''}</div>`).join('');
  // and under each card, the newest thing sent from it, while it is recent
  for (const el of root.querySelectorAll('[data-cstat]')) {
    const [k, name] = el.dataset.cstat.split(':'), c = all.find(c => k === 'files' ? (name ? c.command === 'add' : ['files', 'path', 'browse'].includes(c.command))
      : c.args?.agent === name && c.command !== 'restart');
    const fresh = c && Date.now() / 1000 - c.created < 600;
    el.className = 'cstat ' + (fresh ? esc(c.state) : '');
    el.innerHTML = fresh ? cmdLine(c) : '';
  }
}
const cmdClick = e => {
  const b = e.target.closest('button[data-cmd]');
  if (b && !b.disabled) send(b.dataset.cmd, b.dataset.agent ? { agent: b.dataset.agent } : {});
};
$('#view').addEventListener('click', cmdClick);
broot.addEventListener('click', cmdClick);

// ---- Settings: the PC's own settings page (portal/settings.html), each change sent as one command ----
const CONNECT = { direct: 'API key, direct', litellm: 'API key or cloud login, through LiteLLM', 'claude-cli': 'Claude subscription (claude CLI)', 'codex-cli': 'ChatGPT subscription (codex CLI)', 'opencode-cli': 'OpenCode free models (OpenCode app)' };
const FILES = { xdk: ['XDK folder', 'C:\\xdk6274\\XDK', 'Your own copy, with <span class="mono">bin\\win32\\cl.exe</span> and <span class="mono">include\\xbox</span> in it.'],
  image: ['Game image', 'C:\\lsc4\\image.bin', 'The TU8 <span class="mono">image.bin</span> you built from your own disc (Rust repo, JOIN.md).'] };
// your PC answers only whether a path is what the field needs, never whether anything else is there
const FOUND = { found: ['found on your PC', 'ok'], wrong: ['not the right thing: see Setup check', 'mid'], unset: ['not set yet', 'muted'] };
const REPOS = [['cpp_repo', 'C++ repo', ''], ['rust_repo', 'Rust repo', ''], ['portal_port', 'Portal port', 'type="number" min="1024" max="65535"'],
  ['max_prs', 'Open C++ PRs at most', 'type="number" min="1" max="3"', 'JOIN.md allows 3 per person, counting every fleet and your own; one draft doesn\'t count.']];
const NUMS = new Set(['jobs', 'batch', 'max_tokens', 'portal_port', 'max_prs']);
const drafts = {};   // a card whose connection was changed here and not saved yet: its fields as typed
const shown = {};   // a path typed here, until the page closes; never stored
const b64u = b => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const unb64u = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
// ---- your PC's lock, pinned: this browser keeps the fingerprint of every lock it has locked keys to, one list for the
//      browser, whoever signs in. A lock it doesn't know locks nothing until you type all 20 characters your PC's own
//      settings page shows for it, so a map server that swapped in its own lock gets nothing typed here (a few characters
//      can be matched by trying keys; all 20 can't). ----
let PIN = null;   // { n, kid, e, fp, ok, was, bad } for the lock your PC's board carries
const pinsKey = () => 'lsc4-fleet-locks';
const pins = () => { try { const l = JSON.parse(localStorage.getItem(pinsKey()) || '[]'); return Array.isArray(l) ? l : []; } catch { return []; } };
async function pinCheck(pub) {
  if (!me || typeof pub?.n !== 'string') return PIN = null;
  if (PIN?.n === pub.n && PIN.kid === pub.kid && PIN.e === pub.e) return PIN;
  const h = [...new Uint8Array(await crypto.subtle.digest('SHA-256', unb64u(pub.n)))].map(b => b.toString(16).padStart(2, '0')).join('');
  const fp = h.slice(0, 20).toUpperCase().match(/.{4}/g).join(' '), l = pins();   // as your PC's report.py fingerprint() shows it
  const bad = h.slice(0, 16) !== pub.kid || pub.e !== 'AQAB';   // its id is its own hash; its exponent the usual 65537
  return PIN = { n: pub.n, kid: pub.kid, e: pub.e, fp, ok: !bad && l.includes(fp), was: l.length > 0, bad };
}
// '' once trusted, else what's wrong with what was typed
function trustLock(typed) {
  if (!PIN || PIN.ok || PIN.bad) return '';
  const t = String(typed).replace(/\s/g, '').toUpperCase(), want = PIN.fp.replace(/ /g, '');
  if (t.length !== 20) return `Type all 20 characters (that's ${t.length}).`;
  const g = [0, 1, 2, 3, 4].find(i => t.slice(i * 4, i * 4 + 4) !== want.slice(i * 4, i * 4 + 4));
  if (g !== undefined) return `Group ${g + 1} of 5 isn't your PC's. Check it against your PC's own settings page.`;
  localStorage.setItem(pinsKey(), JSON.stringify([...pins(), PIN.fp].slice(-8)));
  PIN = null;
  return '';
}
let pinDrawn = '', setDrawn = '', autoOpen = false, autoCheck = false;
$('#btn-set').onclick = () => {
  const on = $('#set-sec').hidden;
  $('#set-sec').hidden = !on;
  $('#btn-set').setAttribute('aria-pressed', on);
  setDrawn = '';
  drawSet(state());
  if (on) $('#view').scrollTo({ top: 0, behavior: 'smooth' });   // it is the first thing on the board
};
const field = (a, k, label, help, attrs = '') => `<label class="f"><span>${label}</span><input data-k="${k}" value="${esc(a[k] ?? '')}" ${attrs} spellcheck="false" autocomplete="off">${help ? `<small>${help}</small>` : ''}</label>`;
const spill = (on, off) => off ? '<span class="pill off">off</span>' : on ? `<span class="pill working">${spinner}running</span>` : '<span class="pill">stopped</span>';
function agentForm(a, U) {
  const p = U.presets[a.preset] || {}, cli = a.connect.endsWith('-cli'), nokey = p.nokey || cli, run = U.running.includes(a.name);
  const keys = (a.keys || []).map((k, n) => `<span class="chip ${k.set ? 'hi' : 'lo'}">key ${n + 1} ${k.set ? 'saved' : 'empty'}<button type="button" class="x" data-drop="${esc(k.name)}" title="Remove key ${n + 1}" aria-label="Remove key ${n + 1}" ${CAN ? '' : 'disabled'}>✕</button></span>`).join('');
  const more = [
    a.connect === 'litellm' ? field(a, 'litellm_model', 'LiteLLM model', 'provider/model, as LiteLLM names it') : '',
    a.connect === 'litellm' ? field(a, 'base_url', 'API address', 'empty unless the provider needs one') : '',
    field(a, 'model', 'Model in your Agent line', 'empty: the model id'),
    field(a, 'helps', 'Only retries the misses of', 'another agent\'s name: this one then claims nothing and gives each row that agent misses one more try. Empty: it claims its own rows'),
    cli ? '' : field(a, 'max_tokens', 'Max tokens per reply', 'empty: 24000. Lower it if the provider refuses; 0 sends none', 'type="number" min="0"'),
  ].join('');
  return `<form class="agent agent-form${a.enabled === false ? ' offline' : ''}" data-agent="${esc(a.name)}" novalidate>
    <div class="a-head">${logo(p.label || a.name, p.logo)}
      <div><div class="a-name">${esc(a.name)}</div><div class="a-model">${esc(a.api_model || p.label || 'Custom')}</div></div>
      ${a.helps && a.enabled !== false ? `<span class="pill">helps ${esc(a.helps)}</span>` : spill(run, a.enabled === false)}
      <input type="checkbox" class="switch" data-k="enabled" ${a.enabled === false ? '' : 'checked'} title="Enabled" aria-label="${esc(a.name)} enabled"></div>
    <div class="fields">
      ${field(a, 'name', 'Name', a.keys?.length ? 'Lowercase. Remove its keys to rename it here.' : 'Lowercase. Names your claims, branches and PRs.', a.keys?.length ? 'readonly' : 'pattern="[a-z][a-z0-9]{0,15}" required')}
      <label class="f"><span>How it connects</span><select data-k="connect" ${a.keys?.length ? 'disabled title="Remove its keys to change where it sends them"' : ''}>${Object.entries(CONNECT).map(([k, v]) => `<option value="${k}" ${a.connect === k ? 'selected' : ''}>${v}</option>`).join('')}</select></label>
      ${a.connect === 'direct' ? field(a, 'base_url', 'API address', a.keys?.length ? 'where its keys go: remove them to change it' : 'base URL, before /chat/completions. A local model: http://127.0.0.1:11434/v1 (Ollama), http://127.0.0.1:1234/v1 (LM Studio). Any other address than those or the provider\'s own waits for an OK on your PC', a.keys?.length ? 'readonly' : 'type="url"') : ''}
      ${field(a, 'api_model', 'Model id', cli ? 'empty: the CLI\'s default' : 'exactly as the provider names it')}
      ${field(a, 'jobs', 'Functions at the same time', '', 'type="number" min="1" max="16" required')}
      ${field(a, 'batch', 'Functions per batch (one PR)', '', 'type="number" min="1" max="500" required')}
    </div>
    <details class="more"><summary>More options</summary><div class="fields">${more}</div></details>
    <div class="row">${nokey ? `<span class="small muted">${a.connect === 'opencode-cli' ? 'No key: OpenCode\'s free models, through the OpenCode app on your PC. Its daily free limit applies. Its agent can\'t run commands, edit files, fetch web pages or read your files here, and none of your own OpenCode settings, plugins or MCP servers load.' : cli ? 'Uses the subscription the CLI is signed in to on your PC; its usage limits apply.' : 'No key: it signs in with <span class="mono">aws login</span> on your PC.'}</span>`
      : `<div class="keys">${keys || '<span class="chip lo">no key yet</span>'}</div>
         <div class="keyrow"><input type="password" class="newkey" placeholder="${U.pub ? 'Paste an API key' : 'Update your PC\'s lsc4-fleet to add keys here'}" autocomplete="off" aria-label="New API key for ${esc(a.name)}" ${U.pub ? '' : 'disabled'}><button type="button" data-act="key" ${CAN && U.pub ? '' : 'disabled'}>Add key</button></div>`}</div>
    ${U.wait?.[a.name] ? `<p class="waitok small">Waiting for OK on your PC: send its work to <span class="mono">${esc(U.wait[a.name])}</span>? Your PC's settings page asks (an address from the map that isn't a local model server or the provider's own).</p>` : ''}
    ${(a.keys || []).filter(k => Object.hasOwn(U.wait || {}, 'drop_' + k.name)).map(k => `<p class="waitok small">Waiting for OK on your PC: remove key ${(a.keys || []).indexOf(k) + 1}? Your PC's settings page asks.</p>`).join('')}
    ${Object.keys(U.wait || {}).filter(k => k.startsWith('addkey_') && U.wait[k] === a.name).map(() => `<p class="waitok small">Waiting for OK on your PC: a new key from the map. Your PC's settings page asks, and shows the model and address it is for.</p>`).join('')}
    ${U.wait?.['model_' + a.name] ? `<p class="waitok small">Waiting for OK on your PC: use the model <span class="mono">${esc(U.wait['model_' + a.name])}</span> with its keys? Your PC's settings page asks.</p>` : ''}
    ${U.wait?.['cli_' + a.name] ? `<p class="waitok small">Waiting for OK on your PC: run it through ${esc(own(CONNECT, U.wait['cli_' + a.name]) || U.wait['cli_' + a.name])}? Your PC's settings page asks (a command-line tool runs on your PC).</p>` : ''}
    <div class="a-foot"><button type="button" data-act="test" title="One tiny request through the same code the fleet uses, on your PC" ${CAN ? '' : 'disabled'}>Test</button>
      <button type="button" data-act="dryrun" title="nextbatch picks rows for this agent and posts nothing" ${CAN ? '' : 'disabled'}>Dry-run claim</button>
      <button type="button" data-cmd="restart" data-agent="${esc(a.name)}" ${run ? '' : 'hidden'} ${CAN ? '' : 'disabled'}>Restart</button>
      <button type="button" data-act="remove" class="quiet" ${CAN ? '' : 'disabled'}>Remove</button>
      <button type="submit" class="save" ${CAN ? '' : 'disabled'}>Save</button></div>
    <div class="joblog" data-log="${esc(a.name)}"></div>
    <div class="cstat" data-cstat="agent:${esc(a.name)}"></div></form>`;
}
function drawSet(S) {
  const U = S.setup?.agents ? S.setup : null;
  $('#set-st').textContent = U ? (U.running.length ? 'running: ' + U.running.join(', ') : 'the fleet is stopped') : '';
  if (U && !autoOpen) {   // a new install: open Settings once, and fill the Setup check once
    autoOpen = true;
    if (!U.agents.length && $('#set-sec').hidden) $('#btn-set').click();
  }
  if (U && CAN && !autoCheck && !Object.keys(U.jobs || {}).length) { autoCheck = true; send('job', { kind: 'check' }, true); }
  if ($('#set-sec').hidden) return;
  // the cards are never redrawn under an edit; a saved change comes back with your PC's next board
  const k = JSON.stringify(U && [U.me, U.agents, U.presets, U.files, U.repos, U.pub?.kid, U.wait, CAN, PIN?.fp, PIN?.ok, PAIR]);
  const editing = root.querySelector('#set-sec .dirty') || [...root.querySelectorAll('#set-sec .newkey')].some(i => i.value);
  if (k !== setDrawn && !editing) {
    setDrawn = k;
    if (!U) {
      $('#files').innerHTML = $('#repos').innerHTML = '';
      $('#set-agents').innerHTML = `<p class="muted">${S.pc ? "Your PC's lsc4-fleet is older than these settings: update it and restart its portal." : 'Nothing from your PC yet.'}</p>`;
    } else {
      $('#files').innerHTML = `<div class="f"><span>GitHub account</span><div class="value">${U.me ? `<span class="dot on"></span> ${esc(U.me)}` : '<span class="found bad">not signed in: run <span class="mono">gh auth login</span> on your PC</span>'}</div><small>Every claim, commit and PR is made as you, from <span class="mono">gh auth login</span> on your PC.</small></div>` +
        `<div class="f"><span>Signed in</span><div class="value btns"><button type="button" data-pair title="A one-time code to type on a PC's own settings page: that PC then sends its board here">Pair a PC</button>
          <button type="button" data-signout="pcs" title="Each of your PCs' map tokens stops working: pair each again">Sign out all my PCs</button>
          <button type="button" data-signout="all" title="Every browser signed in to the map as you, this one too">Sign out everywhere</button></div>
          <div class="pair"><span class="paircode">${pairText()}</span></div>
          <small>A sign-in on the map lasts 7 days. Each PC pairs once with a code from Pair a PC and gets its own token for the map; GitHub's stays on the PC.</small><div class="cstat" id="signout-st">${esc(signoutSaid)}</div></div>` +
        `<div class="f"><span>Your PC's lock</span><div class="value"><b class="mono ${PIN?.ok ? '' : 'bad'}">${esc(PIN?.ok ? PIN.fp : PIN ? 'not trusted in this browser yet: see the box at the top' : 'not sent yet')}</b></div>
          <small>Keys and paths typed here are locked to it. Your PC's own settings page shows its lock: the two must be the same.</small></div>` +
        Object.entries(FILES).map(([f, [label, ph, help]]) => { const [st, cls] = own(FOUND, U.files?.[f]) || (U.files?.[f] ? FOUND.wrong : FOUND.unset); return `<form class="f" data-file="${f}" novalidate>
          <span>${label}: <span class="found ${cls}">${st}</span></span>
          <div class="keyrow"><input name="v" value="${esc(shown[f] || '')}" placeholder="${esc(ph)}" spellcheck="false" autocomplete="off" aria-label="${label} on your PC"><button type="submit" ${CAN && U.pub ? '' : 'disabled'}>Set</button>
            <button type="button" data-browse="${f}" title="Opens Windows' own picker on your PC; pick there" ${CAN && U.browse ? '' : 'disabled'}>Browse…</button></div>
          <small>${help} A path typed here is locked to your PC on the way, like a key, and waits for OK on your PC's own settings page. Browse… picks it on your PC at once, and it stays there.</small>
          ${Object.hasOwn(U.wait || {}, 'path_' + f) ? `<p class="waitok small">Waiting for OK on your PC: a new ${label.toLowerCase()}. Your PC's settings page asks.</p>` : ''}</form>`; }).join('');
      $('#repos').innerHTML = REPOS.map(([f, label, attrs, help]) => `<label class="f"><span>${label}</span><input name="${f}" value="${esc(U.repos?.[f] ?? '')}" ${attrs} spellcheck="false" autocomplete="off">${help ? `<small>${help}</small>` : ''}</label>`).join('') +
        `<div class="f"><span>&nbsp;</span><button type="submit" ${CAN ? '' : 'disabled'}>Save</button><small>A new port waits for an OK on your PC, then takes effect when the portal restarts (start.cmd).
          A repo other than the project's own waits for an OK on your PC: the fleet runs that repo's tools there.</small></div>` +
        ['cpp_repo', 'rust_repo'].filter(k => U.wait?.[k]).map(k => `<p class="waitok small">Waiting for OK on your PC: work in <span class="mono">${esc(U.wait[k])}</span>? Your PC's settings page asks.</p>`).join('') +
        (U.wait?.portal_port ? `<p class="waitok small">Waiting for OK on your PC: move its settings page to port <span class="mono">${esc(U.wait.portal_port)}</span>? Your PC's settings page asks.</p>` : '');
      $('#set-agents').innerHTML = U.agents.map(a => agentForm(drafts[a.name] || a, U)).join('') +
        `<div class="add-agent"><h3>Add an agent</h3><p class="muted small">Pick what you have. Each API key runs as its own worker. Your PC adds it with that provider's defaults; then fill in its card and Save.
          A local model (Ollama, LM Studio and the like): <b>Any OpenAI-compatible API</b>, then its address.</p>
          <div class="providers">${Object.entries(U.presets).map(([k, p]) => `<button type="button" class="prov" data-preset="${esc(k)}" ${CAN ? '' : 'disabled'}>${logo(p.label, p.logo)}<span>${esc(p.label)}</span></button>`).join('')}</div>
          ${Object.keys(U.wait || {}).filter(k => k.startsWith('add_')).map(k => `<p class="waitok small">Waiting for OK on your PC: add ${esc(U.wait[k])}? Your PC's settings page asks (it runs a command-line tool on your PC).</p>`).join('')}
          <div class="cstat" data-cstat="files:add"></div></div>`;
    }
    drawCmds();
  }
  if (U) drawJobs(U);
}
function lines(l) {   // check lines are "ok <item>  <detail>" / "NO <item>  <fix>"; the rest are plain log lines
  const m = /^(ok|NO) (.+?) {2}(.*)$/.exec(l);
  return m ? `<div class="ck ${m[1] === 'ok' ? 'ok' : 'no'}"><i aria-label="${m[1] === 'ok' ? 'passed' : 'failed'}">${m[1] === 'ok' ? '✓' : '✕'}</i><b>${esc(m[2])}</b><span title="${esc(m[3])}">${esc(m[3])}</span></div>`
    : `<div class="ck log ${/^error/.test(l) ? 'no' : ''}"><span>${esc(l)}</span></div>`;
}
function drawJobs(U) {   // the PC's jobs, as its settings page shows them: the setup card shows whichever of Check / Set up ran last
  const J = U.jobs || {}, k = J.setup && (!J.check || J.setup.started > J.check.started) ? 'setup' : 'check', j = J[k];
  if (j) {
    $('#check').innerHTML = j.log.map(lines).join('') + (j.running ? '<div class="ck log"><span class="doing">working on your PC…</span></div>' : '');
    const bad = j.log.filter(l => /^NO |^error/.test(l)).length, good = j.log.filter(l => /^ok /.test(l)).length;
    $('#check-sum').className = 'tag ' + (j.running ? 'OPEN' : bad ? 'CLOSED' : 'MERGED');
    $('#check-sum').textContent = j.running ? 'checking' : bad ? `${bad} to fix` : k === 'check' ? `all ${good} pass` : 'repos ready';
  } else { $('#check').innerHTML = ''; $('#check-sum').textContent = ''; }
  for (const el of root.querySelectorAll('[data-log]')) {
    const a = el.dataset.log, lj = ['test', 'dryrun'].map(k => J[k + ':' + a]).filter(Boolean).sort((x, y) => y.started - x.started)[0];
    el.innerHTML = lj ? (lj.running ? '<div class="doing">working on your PC…</div>' : '') + lj.log.map(l =>
      `<div class="${/^answered|^DRY RUN/.test(l) ? 'ok' : /^REFUSED|^error/.test(l) ? 'bad' : ''}">${esc(l)}</div>`).join('') : '';
  }
}
// the agent's card as typed: only the fields that differ from what your PC sent go in its Save
function cardValues(f) {
  const v = {};
  for (const el of f.querySelectorAll('[data-k]')) v[el.dataset.k] = el.type === 'checkbox' ? el.checked : el.value.trim();
  if (v.name) v.name = v.name.toLowerCase();
  for (const k of NUMS) if (k in v && v[k] !== '') v[k] = +v[k];
  return v;
}
// locked for your PC: a key's JSON {agent, to, key, t}, or a path's {f, p, t}, in RSA-OAEP blocks of 318 bytes (a 3072-bit
// key with SHA-256 takes 318 at most), to the public key your PC posts with its board. Only that PC can open them.
async function lock(pub, msg) {
  if (!PIN?.ok || PIN.n !== pub?.n || PIN.kid !== pub.kid || pub.e !== 'AQAB') throw new Error("your PC's lock is not the one this browser knows: see the warning at the top");
  const k = await crypto.subtle.importKey('jwk', { kty: 'RSA', n: pub.n, e: pub.e, alg: 'RSA-OAEP-256', ext: true }, { name: 'RSA-OAEP', hash: 'SHA-256' }, false, ['encrypt']);
  const b = new TextEncoder().encode(JSON.stringify(msg)), ct = [];
  for (let i = 0; i < b.length; i += 318)
    ct.push(btoa(String.fromCharCode(...new Uint8Array(await crypto.subtle.encrypt({ name: 'RSA-OAEP' }, k, b.slice(i, i + 318))))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''));
  if (ct.length > 8) throw new Error('that key is too long');
  return ct;
}
const setSec = $('#set-sec');
setSec.addEventListener('input', e => { if (!e.target.classList.contains('newkey')) e.target.closest('form')?.classList.add('dirty'); });
setSec.addEventListener('change', e => {   // a change of connection shows that connection's fields, as on the PC's page
  const f = e.target.closest('.agent-form'), U = last?.data?.setup;
  if (!f || e.target.dataset.k !== 'connect' || !U) return;
  const a = U.agents.find(x => x.name === f.dataset.agent);
  drafts[a.name] = { ...a, ...cardValues(f), name: a.name };
  f.outerHTML = agentForm(drafts[a.name], U);
  root.querySelector(`.agent-form[data-agent="${window.CSS.escape(a.name)}"]`)?.classList.add('dirty');
  drawJobs(U); drawCmds();
});
setSec.addEventListener('submit', e => {
  e.preventDefault();
  const f = e.target, U = last?.data?.setup;
  if (!U || !CAN) return;
  if (f.dataset.file) {   // a path: the PC says found or not found
    const v = f.elements.v.value.trim().replace(/^"(.*)"$/, '$1');
    if (v && !/^[A-Za-z]:[\\/]/.test(v)) { f.elements.v.setCustomValidity('a path on one of your drives, like ' + FILES[f.dataset.file][1]); f.elements.v.reportValidity(); return; }
    f.elements.v.setCustomValidity('');
    lock(U.pub, { f: f.dataset.file, p: v, t: Math.floor(Date.now() / 1000) }).then(ct => send('path', { kid: U.pub.kid, ct }))
      .then(ok => { if (ok) { shown[f.dataset.file] = v; f.classList.remove('dirty'); } },
        err => { sending = { command: 'path', args: {}, state: 'failed', result: "couldn't lock it: " + (err.message || err), created: Date.now() / 1000 }; drawCmds(); });
  } else if (f.id === 'repos') {
    const args = {};
    for (const [k] of REPOS) { const x = f.elements[k].value.trim(), v = NUMS.has(k) ? +x : x; if (x && v !== U.repos[k]) args[k] = v; }
    f.classList.remove('dirty');
    if (Object.keys(args).length) send('files', args);
  } else if (f.dataset.agent) {
    const a = U.agents.find(x => x.name === f.dataset.agent);
    if (!a) return;
    if (!f.reportValidity()) return;
    const v = cardValues(f), args = { agent: a.name };
    for (const k in v) if (v[k] !== (a[k] ?? (k === 'enabled' ? true : ''))) args[k] = v[k];
    f.classList.remove('dirty');
    if (Object.keys(args).length > 1) send('set', args).then(ok => { if (ok) delete drafts[a.name]; });
  }
});
let signoutSaid = '';
const SIGNOUT = { pcs: ['/unpair-all', 'Sign out all of your PCs from the map? Each one stops sending its board until you sign it in again on its own settings page.'],
  all: ['/signout-all', 'Sign out of the map everywhere, this browser too?'] };
setSec.addEventListener('click', async e => {
  const so = e.target.closest('button[data-signout]');
  if (so) {
    const [path, sure] = SIGNOUT[so.dataset.signout];
    if (!confirm(sure)) return;
    so.disabled = true;
    const r = await fetch(API + path, { method: 'POST', headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' }, body: '{}' }).catch(() => null);
    const o = r && await r.json().catch(() => ({}));
    if (r?.status === 401 || (r?.ok && so.dataset.signout === 'all')) return signOut();
    signoutSaid = r?.ok ? `signed out ${o.pcs} PC token${o.pcs === 1 ? '' : 's'}: sign each PC in again on its own settings page` : `didn't go through: ${o?.error || 'no answer'}`;
    so.disabled = false;
    const st = root.querySelector('#signout-st'); if (st) st.textContent = signoutSaid;
    return;
  }
  const b = e.target.closest('button'), U = last?.data?.setup;
  if (!b || b.disabled || !U) return;
  if (b.dataset.job) return send('job', { kind: b.dataset.job });
  if (b.dataset.browse) return send('browse', { field: b.dataset.browse });
  if (b.dataset.preset) return send('add', { preset: b.dataset.preset });
  const f = b.closest('.agent-form'), a = f && U.agents.find(x => x.name === f.dataset.agent);
  if (!a) return;
  if (b.dataset.drop) return send('dropkey', { agent: a.name, key: b.dataset.drop });
  const act = b.dataset.act;
  if (act === 'test' || act === 'dryrun') return send('job', { kind: act, agent: a.name });
  if (act === 'remove') return send('remove', { agent: a.name });
  if (act === 'key') {
    const inp = f.querySelector('.newkey'), v = inp.value.trim();
    if (!v) return;
    try {
      const ct = await lock(U.pub, { agent: a.name, to: a.to, key: v, t: Math.floor(Date.now() / 1000) });
      inp.value = '';   // gone from the page the moment it is locked
      send('key', { agent: a.name, kid: U.pub.kid, ct });
    } catch (err) { inp.value = ''; sending = { command: 'key', args: { agent: a.name }, state: 'failed', result: "couldn't lock it: " + (err.message || err), created: Date.now() / 1000 }; drawCmds(); }
  }
});

// ---- Pair a PC: a one-time code from the Worker, typed on the PC's own settings page; the PC trades it for its token ----
let PAIR = null;   // { code, exp } or { err }
const pairText = () => {
  const port = +last?.data?.setup?.repos?.portal_port || 8787;
  return PAIR?.code && PAIR.exp * 1000 > Date.now() ? `<b class="mono code">${esc(PAIR.code)}</b> Type it on your PC's own settings page
    (<span class="mono">http://127.0.0.1:${port}/settings.html</span>) by ${esc(new Date(PAIR.exp * 1000).toLocaleTimeString())}. It works once.`
    : PAIR?.err ? `<span class="bad">${esc(PAIR.err)}</span>` : '';
};
async function pairPC() {
  try {
    const r = await fetch(API + '/pair-code', { method: 'POST', headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' }, body: '{}' });
    if (r.status === 401) return signOut();
    const o = await r.json().catch(() => ({}));
    PAIR = r.ok && /^[A-Z2-9]{4}-[A-Z2-9]{4}$/.test(o.code) ? { code: o.code, exp: +o.exp } : { err: "couldn't get a code: " + (o.error || 'the sign-in server answered ' + r.status) };
  } catch (e) { PAIR = { err: "couldn't get a code: " + (e.message || e) }; }
  for (const el of root.querySelectorAll('.paircode')) el.innerHTML = pairText();
}
$('#view').addEventListener('click', e => {
  if (e.target.closest('button[data-pair]')) pairPC();
});
// groups what's typed or pasted into fours as your PC's page shows it
$('#pin').addEventListener('input', e => {
  if (e.target.name !== 'g') return;
  const v = e.target.value.toUpperCase().replace(/[^0-9A-F]/g, '').slice(0, 20).match(/.{1,4}/g)?.join(' ') || '';
  if (v !== e.target.value) e.target.value = v;
  e.target.form.querySelector('[data-pinsaid]').textContent = '';   // (what was said of the last try)
});
$('#pin').addEventListener('submit', e => {
  e.preventDefault();
  const said = trustLock(e.target.elements.g.value);
  if (said) e.target.querySelector('[data-pinsaid]').textContent = said;
  else pinCheck(last?.data?.setup?.pub).then(draw);
});

// ---- the map's button, opening and closing the board ----
// The portal's state as the board reads it: your PC's report (if any), its team numbers from the map's feed.
function state() {
  const D = last?.data || null;
  const S = { ...(D || {}), at: { ...(D?.at || {}) }, err: { ...(D?.err || {}) }, now: D?.now || Date.now() / 1000, pc: D, feed: null };
  delete S.at.feed; delete S.err.feed;
  if (FEED) { S.feed = parseFeed(FEED, me?.login || ''); S.at.feed = feedAt / 1000; }
  if (feedErr) S.err.feed = feedErr;
  return S;
}

const isOpen = () => !$('#view').hidden;
let scrollWas = '', openedAt = 0, pressed = [];
const TABS = '#view button, #livet button, #flowt button';
const underBar = () => {   // the board and its wallpaper start under the site's bar
  const t = document.getElementById('tools'), top = t ? Math.max(0, t.getBoundingClientRect().bottom) + 'px' : '';
  $('#view').style.top = $('#bg').style.top = top;
  // the fleet's controls right after the Fleet tab, whatever order this look gives its tabs; a phone: a line of their own
  slot.style.order = matchMedia('(max-width: 760px)').matches ? 99 : getComputedStyle(tab).order;
};
// Map, Live or Stats in the site's bar closes the board, then does what it always does
document.addEventListener('click', e => { if (isOpen() && e.target.closest?.(TABS)) setOpen(false); }, true);
function setOpen(on) {
  if (on !== isOpen()) {
    $('#view').hidden = slot.hidden = !on;
    if (on) {
      if (!document.querySelector('link[data-lsc4-fonts]'))   // the portal's fonts; a shadow root can't load its own
        document.head.insertAdjacentHTML('beforeend', '<link rel="stylesheet" data-lsc4-fonts href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=Inter+Tight:wght@600;700;800;900&display=swap">');
      readWalls();
      openedAt = Date.now();
      scrollWas = document.documentElement.style.overflow;
      document.documentElement.style.overflow = 'hidden';
      document.body.classList.add('fleeton');
      pressed = [...document.querySelectorAll(TABS)].map(b => [b, b.getAttribute('aria-pressed')]);
      for (const [b] of pressed) b.setAttribute('aria-pressed', 'false');
      tab.firstChild.setAttribute('aria-pressed', 'true');
      underBar();
      draw();
      load();
      tab.firstChild.focus();
      tick = setInterval(() => {   // the clock and the batch clocks tick between reads
        underBar();   // a new look can change the bar's height
        $('#clock').textContent = new Date().toLocaleTimeString();
        for (const el of root.querySelectorAll('.timer:not(.done)')) el.textContent = clock(+el.dataset.t0);
      }, 1000);
    } else {
      document.documentElement.style.overflow = scrollWas;
      document.body.classList.remove('fleeton');
      for (const [b, v] of pressed) b.setAttribute('aria-pressed', v);
      tab.firstChild.setAttribute('aria-pressed', 'false');
      clearInterval(tick);
      TIP.classList.remove('on');
    }
  }
  schedule();
}
// read every POLL s while the board is open and looked at, or all the time while notifications are on; every 3 s while a command is out
let fast = false;
function schedule() {
  clearInterval(timer);
  fast = isOpen() && busy();
  if (isOpen() || (token && notifyOn())) timer = setInterval(() => { if (!document.hidden || notifyOn()) load(); }, (fast ? 3 : POLL) * 1000);
}
// Sign out: the Worker ends this sign-in too, so a copy of it stops working; the board stays open as the signed-out preview
async function signOut(revoke) {
  const t = token;
  localStorage.removeItem(KEY);
  token = me = last = PIN = PAIR = null;
  if (revoke === true && t) await fetch(API + '/signout', { method: 'POST', headers: { Authorization: 'Bearer ' + t, 'Content-Type': 'application/json' }, body: '{}', keepalive: true }).catch(() => {});
  $('#set-sec').hidden = true;
  $('#btn-set').setAttribute('aria-pressed', 'false');
  $('#menu').open = false;
  schedule();
  draw();
}
function signIn() {   // the one-time value goes to GitHub and back with the sign-in; only this browser has it
  if (SOON_SIGNIN) return;
  if (!homed) return location.assign(HOME + location.pathname + location.search);   // sign in on the map's own address
  const n = b64u(crypto.getRandomValues(new Uint8Array(16)));
  localStorage.setItem('lsc4-signin-n', n);
  location.assign(API + '/login?n=' + n);
}

function drawButton() {
  const b = tab.firstChild, working = (last?.data?.agents || []).filter(a => a.state === 'working').length;
  b.innerHTML = token ? `<img class="fi" src="${avatar(48)}" alt="">Fleet<i class="fdot${working ? ' on' : ''}"></i>`
    : `${GH.replace('<svg', '<svg class="fi"')}Fleet`;
  b.style.setProperty('--i-flow', `url("${token ? avatar(96) : GHI}")`);   // the picture the looks with pictures on their tabs show
  b.title = token ? `Signed in as ${me.login}: your own lsc4-fleet board (${working ? working + ' agents working' : 'no agent working'})`
    : SOON_SIGNIN ? "The team's progress; your own lsc4-fleet board opens here soon" : "The team's progress; sign in with GitHub there to see your own lsc4-fleet board";
  b.onclick = () => setOpen(true);
}

function draw() {
  drawButton();
  if (!isOpen()) return;
  // signed out: a preview with the team's progress from the map's public feed and how to join; nothing from the Worker
  const out = !token;
  for (const el of [broot.querySelector('.seg'), $('#btn-set'), $('#av'), $('#btn-notify'), $('#btn-alerts'), $('#out'), $('#me-card'), $('#act-sec'), $('#pulse')]) el.hidden = out;
  for (const el of [$('#av-gh'), $('#join'), ...root.querySelectorAll('.signin'), ...broot.querySelectorAll('.signin')]) el.hidden = !out;
  $('#menu').querySelector('summary').title = (out ? (SOON_SIGNIN ? 'Sign-in coming soon' : 'Sign in with GitHub') : 'Notifications, Test alerts, Sign out')
    + (walls?.length ? ', Wallpaper' : '');
  if (out) {
    for (const el of root.querySelectorAll('#set-sec, .pc-sec, #nothing, #sizes-sec, #fleet-sec, #fb-agents, #warn, #pin, #toolsnote, #cmds')) el.hidden = true;
    $('#menu-who').textContent = "Not signed in. This is a preview: the team's progress, from the map's public feed.";
    $('#pulse').className = 'dot'; $('#pulse').title = '';
    $('#wake').textContent = $('#fleet-st').textContent = '';
    const S = state();
    for (const f of [() => drawAges(S), () => drawTeam(S.feed, null)]) try { f(); } catch (e) { console.error(e); }
    $('#foot').textContent = SOON_SIGNIN ? "Team progress comes from the map's public feed. Sign-in and the PC app open here soon."
      : "Not signed in. Team progress comes from the map's public feed. Sign in with GitHub (the menu at the top right) to see your own lsc4-fleet board here.";
    return;
  }
  // open, your PC posts every 15 s; it notices the board within 30 s of it opening (it looks that often while closed)
  const S = state(), L = last || {}, sent = L.updated_at, age = sent ? Date.now() / 1000 - sent : 1e9, late = sent && age > 60 && Date.now() - openedAt > 60e3;
  $('#av').src = avatar(48);
  $('#av').title = 'Signed in as ' + me.login;
  $('#menu-who').textContent = `Signed in as ${me.login}`;
  $('#me-name').textContent = me.login;
  $('#nothing-who').textContent = me.login;
  for (const el of root.querySelectorAll('.pc-sec')) el.hidden = !S.pc;
  $('#nothing').hidden = !!S.pc || !L.read;
  const pulse = $('#pulse');
  pulse.className = 'dot' + (!sent ? '' : late || L.err ? ' off' : ' on');
  pulse.title = L.err ? "Couldn't read your board: " + L.err : sent ? 'Your PC sent this ' + ago(sent) : 'Nothing from your PC yet';
  CAN = !!S.setup && !late && age < 1200;   // a PC that sends its settings runs commands; one that went quiet would let them expire
  $('#wake').textContent = sent && !late && age > 45 ? `Your PC sent this ${ago(sent)}: asking it for a fresh board (it looks every 30 s while this board is closed).` : '';
  for (const b of broot.querySelectorAll('button[data-cmd], #btn-set')) {
    b.disabled = !CAN;
    if (!CAN) b.title = S.pc && !S.setup ? "Your PC's lsc4-fleet is older than these buttons" : 'Your PC is not sending its board, so nothing would pick this up';
  }
  const U = S.setup;
  $('#fleet-st').textContent = !U ? '' : U.draining ? 'finishing batches' : U.running.length ? 'running' : 'stopped';
  $('#fleet-st').className = 'seg-st ' + (!U ? '' : U.draining ? 'mid' : U.running.length ? 'ok' : 'muted');
  const w = [];
  if (L.err) w.push(`Couldn't read your board: ${L.err}. Trying again in ${POLL} s.`);
  if (late) w.push(`Your PC last sent this ${ago(sent)}. Is the fleet portal still running? (start.cmd starts it again)`);
  const pin = $('#pin'), bad = PIN && !PIN.ok, pk = bad ? [PIN.n, PIN.was, PIN.bad].join() : '';
  pin.hidden = !bad;
  if (pk !== pinDrawn && (pinDrawn = pk)) pin.innerHTML = PIN.bad   // (the lock itself is never shown until it's trusted)
    ? `<div><b>Your board carries a broken lock.</b> Nothing typed here is locked to it. Restart your PC's fleet portal (start.cmd); if this stays, don't type keys here.</div>`
    : `<div><b>${PIN.was ? "Your PC's lock is not one this browser knows." : "This browser doesn't know your PC's lock yet."}</b> Nothing typed here is locked to your PC
      until you open your PC's own settings page, find <i>This PC's lock</i> there, and type all 20 characters here (5 groups of 4; spaces don't matter).${PIN.was ? ` (A new install of the PC app
      makes a new lock; so could the map's server, to read what you type here: take the characters only from your PC's own page.)` : ''}</div>
      <form class="btns" novalidate><input class="mono" name="g" maxlength="29" size="25" placeholder="XXXX XXXX XXXX XXXX XXXX" autocomplete="off" autocapitalize="characters" spellcheck="false" aria-label="All 20 characters of your PC's lock">
      <button type="submit">Trust this lock</button> <span class="small" data-pinsaid aria-live="polite"></span></form>`;
  const tn = toolsNote(S.setup?.tools);
  $('#toolsnote').hidden = !tn;
  if (tn) $('#toolsnote').textContent = tn;
  const panels = [() => drawAges(S), () => drawTeam(S.feed, S.mycpp), () => drawSizes(S.sizes), () => drawFleet(S.fleet), () => { if (S.agents) $('#agents').innerHTML = S.agents.map(agentCard).join(''); }, () => drawWorkers(S.workers),
    () => drawChips(S), () => drawPRs(S.prs, S.feed?.gates), () => drawUsage(S.usage), () => drawActivity(S), () => drawNear(S.near), () => drawWarnings(S, w), drawCmds, () => drawSet(S)];
  for (const f of panels) try { f(); } catch (e) { console.error(e); }  // one broken panel never blanks the rest
  $('#foot').textContent = `Signed in as ${me.login}. ${sent ? `Your PC sent this board ${ago(sent)}; it sends every 15 s while this board is open.` : 'Nothing from your PC yet.'}` +
    ' Only you can see it. Team progress and the You card come from the map\'s public feed. The buttons send a command to your PC: it picks one up' +
    ' within a few seconds, and one it has not picked up within 2 minutes never runs. Keys and paths typed here are locked to your PC (its lock is pinned in' +
    ' this browser) before they leave this page. A path, a new address or repo, or a command-line agent sent from here waits for OK on your PC.';
}

async function load() {
  if (token) try {   // signed out, only the map's public feed is read
    // ?open: the board is on screen, so your PC posts every 15 s (for a minute after it was last seen)
    const r = await fetch(API + '/status' + (isOpen() && !document.hidden ? '?open=1' : ''), { headers: { Authorization: 'Bearer ' + token }, cache: 'no-store' });
    if (r.status === 401) return signOut();
    if (!r.ok) throw new Error('the sign-in server answered ' + r.status);
    last = { ...await r.json(), read: Date.now() };
    await pinCheck(last.data?.setup?.pub).catch(() => { PIN = null; });
  } catch (e) {
    last = { ...(last || {}), read: Date.now(), err: e.message || String(e) };
  }
  if (Date.now() - feedAt > 55e3) await readFeed();
  if (token) checkAlerts(state());
  draw();
  if (fast !== (isOpen() && busy())) schedule();
}

document.addEventListener('click', e => { if (!e.composedPath().includes($('#menu'))) $('#menu').open = false; });
broot.querySelector('.inbar').append(root.querySelector('header.top'));   // into the site's own bar: one bar, not two
function drawChips(S) {   // your agents, as you set them up: the provider's logo, the name you gave it, its model, running or not
  const U = S.setup, el = $('#fb-agents');
  el.hidden = !U?.agents?.length;
  el.innerHTML = (U?.agents || []).map(a => {
    const p = U.presets[a.preset] || {}, kind = (p.label || CONNECT[a.connect] || 'Custom').replace(/\s*\(.*\)$/, '');
    const model = a.model || a.api_model;   // as the Agent line of its PRs names it
    return `<span class="fa" title="${esc(a.name + ': ' + kind + (model ? ', ' + model : ''))}">${logo(p.label || a.name, p.logo)}<span class="fa-t">${esc(a.name)}${model ? `<span class="fa-m"> · ${esc(model)}</span>` : ''}</span>${spill(U.running.includes(a.name), a.enabled === false)}</span>`;
  }).join('');
}
$('#out').onclick = () => signOut(true);
$('#w-states').onclick = e => { const b = e.target.closest('button'); if (b) { wTab = b.dataset.tab; wOpen = ''; drawWorkers(WS); } };
$('#w-head').onclick = e => { const k = e.target.closest('button')?.dataset.sort; if (k) { wDir = k === wSort ? -wDir : ['addr', 'worker', 'phase', 'start', 'last'].includes(k) ? 1 : -1; wSort = k; drawWorkers(WS); } };
$('#w-body').onclick = e => { const id = e.target.closest('tr')?.dataset.row; if (id) { wOpen = wOpen === id ? '' : id; drawWorkers(WS); } };
$('#w-body').onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); e.target.click(); } };
$('#w-find').oninput = $('#w-agent').onchange = () => drawWorkers(WS);
// the Workers card folds from its header; this browser remembers it
$('#w-fold').open = localStorage.getItem('lsc4-fleet-workers-shut') !== '1';
$('#w-fold').ontoggle = () => localStorage.setItem('lsc4-fleet-workers-shut', $('#w-fold').open ? '0' : '1');
for (const b of [...root.querySelectorAll('.signin'), ...broot.querySelectorAll('.signin')]) b.onclick = signIn;
document.addEventListener('keydown', e => { if (e.key === 'Escape' && isOpen()) setOpen(false); });
drawNotify();
drawButton();
// #fleet (what start.cmd opens) or just back from signing in: straight to the board (signed out, its preview)
const wantFleet = location.hash === '#fleet';
if (wantFleet) history.replaceState(null, '', location.pathname + location.search);
if (back || wantFleet) setOpen(true);
else if (token) { load(); schedule(); }   // one read now, so the button's dot shows whether an agent is working
})();
