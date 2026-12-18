// The board's own address is pvcpc-org.github.io (12-13); the old pvcpc.github.io copy is gone, with no forward (PVCPC).
// LSC4 "Your fleet" for the progress map: Sign in with GitHub, then your own lsc4-fleet board, full screen, the way the
// fleet portal's Agents page (portal/agents.html) draws it: Agents and their state, Batch progress, Matched so far,
// Functions, Needs a fix, Models now, Pull requests, Subscription usage, Closest misses and Recent activity, with Start,
// Finish and Stop. Add it to a page with one tag, at the end of <body>:
//   <script src="fleet-panel.js"></script>          (fleet-panel.css and walls/ sit next to it)
// It opens from a Fleet tab it adds to the map's top bar. The board draws inside its own shadow root, so the map's themes
// and its styles never reach each other; the tab takes the map's own look for its tabs.
// The board is your PC's portal state (its /api/workers and /api/state), which report.py sends to the lsc4-signin
// Worker; its /status answers only with the signed-in person's own board. Rows given up in the map's own feed.json
// raise a notification.
// Its buttons post a command from a fixed list to the Worker's mailbox; that person's PC picks it up, runs it through its
// own portal's API and posts the answer back. Settings has all the PC's own settings page has: the setup check, the XDK
// folder and game image (shown only as found or not found), repos, port and PR limit, every agent's card with its keys,
// Test and Dry-run claim, and Add an agent. A key typed here is locked to that PC (RSA-OAEP, the public key its board
// carries) before it leaves the page: the Worker only ever holds the locked copy, and no key is ever shown again. This
// browser pins that public key the first time it sees it, and locks nothing to a different one until it is trusted.
// Signed out, the Fleet tab opens a preview on a plain background: the team's progress from the map's public feed and
// how to join, and nothing from the Worker. A wallpaper (walls/walls.json) shows only once signed in.
// While the board is open it reads every 60 s; while a command is out and for a minute after a button press, every 5 s.
// The PC posts every 15 s while the board is open; closed, it asks every 30 s and posts only what changed (report.py).
// Markup, styles and drawing code are the fleet portal's (agents.html, css/, portal-src/agents/), used with its author's OK.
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
const SOON_SIGNIN = false, SOON_DL = false;
// the sign-in Worker; the local preview has its own, with its own key, so neither takes the other's sign-ins
const API = location.origin === PREVIEW ? 'https://lsc4-signin-preview.billy-60b.workers.dev' : 'https://lsc4-signin.billy-60b.workers.dev';
const HERE = document.currentScript.src;
const CSS = new URL('fleet-panel.css', HERE).href, WALLS = new URL('walls/', HERE).href;
const KEY = 'lsc4-session';
const POLL = 60, FAST = 5;   // seconds between reads while the board is open; FAST while a command is out and a minute after a press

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
const kb = b => (b = +b || 0) >= 1048576 ? (b / 1048576).toFixed(2) + ' MB' : b >= 1024 ? (b / 1024).toFixed(1) + ' KB' : b + ' B';
const tok = n => (n = +n || 0) >= 1e9 ? (n / 1e9).toFixed(2) + 'B' : n >= 1e6 ? (n / 1e6).toFixed(1) + 'M' : n >= 1e3 ? (n / 1e3).toFixed(1) + 'k' : String(n);
const own = (o, k) => Object.hasOwn(o, k) ? o[k] : undefined;   // a lookup by a name from outside: never Object's own
const link = (u, host = 'https://github.com/') => typeof u === 'string' && u.startsWith(host) ? esc(u) : '#';   // a link from outside goes only there
const band = r => r >= 0.85 ? 'hi' : r >= 0.6 ? 'mid' : 'lo';
const pct = r => Math.round(r * 100) + '%';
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
  : '<a class="dl" href="https://github.com/MaliceDevelops/lsc4-fleet/releases/latest" target="_blank" rel="noopener noreferrer">Download the PC app</a>';
const DL_NOTE = SOON_DL ? (SOON_SIGNIN ? 'The PC app and sign-in open here soon.' : 'The download opens here soon. Already running lsc4-fleet from its GitHub repo? Turn on <b>Show my board on the LSC4 map</b> on its settings page, then sign in here and pair it.')
  : 'Opens the newest release on GitHub: under Assets, pick <b>Source code (zip)</b>.';
const SIGNIN = SOON_SIGNIN ? `disabled title="Sign-in opens here soon">${GH}Sign in coming soon`   // (the rest of a sign-in button)
  : `title="Sign in with your GitHub account to see your own board">${GH}Sign in with GitHub`;
const BOARD =`<div id="bg" aria-hidden="true"></div>
<header class="top">
  <div class="wrap top-in">
    <div class="brand"><span class="dot" id="pulse"></span> LSC4 <span>Fleet</span></div>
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

  <section class="hero" id="pre">
    <div class="card team">
      <div class="sec-h"><h1>Team progress</h1><span class="age" data-at="feed"></span></div>
      <p class="muted sub" id="team-sub"></p>
      <div id="team-bars"></div>
      <div class="bar-row"><div class="bar-top"><b>Rust, by state</b></div>
        <div class="stack" id="team-stack" aria-label="Every function by its Rust state, the map's colours"></div>
        <div class="legend" id="team-legend"></div></div>
      <div id="team-cpp"></div>
    </div>
    <div class="card join" id="join">
      <div class="sec-h"><h2>What this is</h2></div>
      <p>Signed in, this tab is your own board for <b>lsc4-fleet</b>, a small program on your PC that hands map work to the AI you
        already use (Claude, Codex, or a local model). It shows your agents, their batches, your pull requests and usage, and its
        buttons start and stop the fleet on your PC. Only you see it.</p>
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

  <!-- signed in: the fleet portal's Agents page (portal/agents.html), from what your PC's report.py sends -->
  <div class="agents-hero pc-sec"><h1>Agents <span id="mode"></span></h1><div id="headline"></div><p id="notice" aria-live="polite"></p></div>
  <div class="ws pc-sec">
    <div class="col">
      <div id="progress" aria-label="Batch progress"></div>
      <section class="pcard standing" id="standing" aria-labelledby="standingTitle">
        <h2 id="standingTitle">Matched so far <small id="standingAge"></small></h2>
        <p class="wait" id="standingWait"></p>
        <div class="stTiles" id="stTiles"></div>
        <div class="sizeHead"><h3>By function size</h3><div class="sizeLegend" id="sizeLegend"></div></div>
        <div id="sizeRows"></div>
        <details class="sizeTable"><summary>Show as a table</summary><div class="scroll" id="sizeTable"></div></details>
      </section>
      <section class="pcard jobs" id="functions">
        <div class="queueTitle"><h2>Functions</h2><span id="w-count"></span></div>
        <p class="wait" id="w-none" hidden></p>
        <div id="w-all">
          <div class="w-bar">
            <div class="w-tabs" id="w-states" role="group" aria-label="Filter functions by status"></div>
            <select id="w-agent" aria-label="Agent"><option value="">All agents</option></select>
            <input id="w-find" type="search" placeholder="Find an address" aria-label="Find an address" autocomplete="off">
          </div>
          <div class="w-wrap"><table class="sizes w-rows"><thead><tr id="w-head"></tr></thead><tbody id="w-body"></tbody></table></div>
          <div class="foot" id="w-note"></div>
        </div>
      </section>
    </div>
    <aside class="col">
      <section class="pcard heldCard" id="held" aria-labelledby="heldTitle" hidden>
        <h2 id="heldTitle">Needs a fix <small>your open PRs a comment holds</small></h2>
        <ol class="heldList" id="heldList"></ol>
      </section>
      <section class="pcard now" id="now" aria-labelledby="nowTitle">
        <h2 id="nowTitle">Models now <small id="nowMachine"></small></h2>
        <p class="wait" id="nowWait" hidden></p>
        <div class="nowKpis" id="nowKpis"></div><div id="nowAgents"></div><div class="foot" id="nowFoot"></div>
      </section>
      <section class="pcard" id="prs-card" aria-labelledby="prsTitle">
        <h2 id="prsTitle">Pull requests <small class="age" data-at="prs"></small></h2>
        <ol class="nearList prList" id="prList"></ol>
      </section>
      <section class="pcard usageCard" id="usage" aria-labelledby="usageTitle">
        <h2 id="usageTitle">Subscription usage <small>remaining on your plan</small></h2>
        <div id="usageList"></div>
        <div class="foot" id="usageFoot">Cutoffs stop work before the next call at or below the saved remaining percent. Change them on your PC's own Agents page.</div>
      </section>
      <section class="pcard nearCard" id="near-card" aria-labelledby="nearTitle">
        <h2 id="nearTitle">Closest misses <small class="age" data-at="near"></small></h2>
        <ol class="nearList" id="near"></ol>
      </section>
      <section class="pcard log" aria-labelledby="logTitle"><h2 id="logTitle">Recent activity <small>local time</small></h2>
        <ol id="events"></ol></section>
    </aside>
  </div>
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
function readWalls() {   // signed in only: the sign-in and the preview keep a plain background
  if (walls || !token) return;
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

function drawTeam(F) {   // the signed-out preview
  if (!F) return;
  const T = F.team;
  $('#team-sub').textContent = `${num(T.functions)} functions · ${kb(T.bytes)} of game code · from the live page's feed, generated ${ago(F.generated_at)}`;
  const rows = [['Written in Rust', T.rust, 'rust'], ['Proven', T.proven, 'proven'], ['Matched in C++', T.cpp, 'cpp']].map(([name, v, k]) =>
    `<div class="bar-row ${k}"><div class="bar-top"><b>${name}</b><span class="num">${num(v[0])} fns · <b>${v[1]}%</b> of functions · <b>${v[2]}%</b> of code</span></div>
     <div class="track"><div class="fill" style="width:${+v[1]}%"></div><div class="fill code" style="width:${+v[2]}%" title="${+v[2]}% of the code"></div></div></div>`);
  const bytes = `<dl class="kv team-bytes">
      <dt>Whole game</dt><dd><b>${num(T.bytes)}</b> bytes <span class="muted">(${kb(T.bytes)})</span></dd>
      <dt>Matched in C++, whole team</dt><dd><b>${num(T.cpp[3])}</b> bytes <span class="muted">(${+T.cpp[2]}%)</span></dd>
    </dl>`;
  $('#team-bars').innerHTML = bytes;   // the bytes, then the Rust bar by state, then C++ (billy 12-17: no separate Written/Proven bars)
  $('#team-cpp').innerHTML = rows[2];
  $('#team-stack').innerHTML = T.groups.map((g, i) => `<i style="width:${100 * g[1] / T.functions}%;background:var(--g${i})" title="${esc(g[0])}: ${num(g[1])} functions, ${kb(g[2])}"></i>`).join('');
  $('#team-legend').innerHTML = T.groups.map((g, i) => `<span style="--c:var(--g${i})">${esc(g[0])} <b class="num">${num(g[1])}</b></span>`).join('');
}

const spinner = '<span class="spinner"><span class="double-bounce1"></span><span class="double-bounce2"></span></span>';

// ---- the fleet portal's Agents page (portal/agents.html, portal-src/agents/*.ts), drawn from what your PC's report.py
//      sends: its /api/workers part (each row as a short list in the order 'cols' gives, never a failed call's message;
//      past the mailbox's 64 KB the PC sends fewer rows ('cut') and each agent's totals ('tot') still count them all)
//      and its /api/state part (sizes, mycpp, prs, usage, near, alerts). ----
const dur = s => s == null || !isFinite(s) ? '–' : s < 60 ? Math.round(s) + ' s' : s < 3600 ? `${Math.floor(s / 60)} min` : `${Math.floor(s / 3600)} h ${Math.floor(s % 3600 / 60)} min`;
const many = (n, one, more) => `${num(n)} ${+n === 1 ? one : more || one + 's'}`;
const hhmm = (t, day) => new Date(ms(t)).toLocaleString([], day ? { weekday: 'short', hour: '2-digit', minute: '2-digit' } : { hour: '2-digit', minute: '2-digit' });
const pctOf = (a, b) => +b ? (100 * (+a || 0) / +b).toFixed(1) + '%' : '—';
const bytesText = n => (n = +n || 0) >= 1e6 ? (n / 1e6).toFixed(2) + ' MB' : n >= 1e3 ? Math.round(n / 1e3) + ' KB' : num(n) + ' B';
// the portal's row status (fleet-view.ts) and its Functions tabs (function-table.ts)
const STATUS = { running: 'Active', stopped: 'Stopped', queued: 'Queued', handoff: 'Handoff', exact: 'Exact', missed: 'Miss', error: 'Retry', released: 'Released' };
const status = r => own(STATUS, r.state) || 'Queued';
const OPEN = ['Active', 'Queued', 'Handoff', 'Retry', 'Stopped'];
const inTab = (r, t) => t === 'All' || (t === 'Remaining' ? OPEN.includes(status(r)) : status(r) === t || (t === 'Active' && status(r) === 'Stopped'));
const FTABS = [['Active', 'Running'], ['Queued', 'Queue'], ['Exact', 'Exact'], ['Miss', 'Missed'], ['Retry', 'Failed, will retry'],
  ['Released', 'Handed back'], ['Remaining', 'Remaining'], ['All', 'All']];
const TAB_NOTE = { Remaining: 'All unfinished functions, including retries.', All: 'All claimed functions of the current batches.',
  Active: 'Running and interrupted attempts. Click a row for details, a column to sort by it.', Queued: 'Claimed and waiting for a worker or for the fleet to resume.',
  Retry: 'The worker failed. The batch will try again.', Exact: 'Every instruction matched in the row check. Publication is tracked separately.',
  Miss: 'The worker finished without an exact match. The release is pending.', Released: 'Returned to the issue, including misses and untried functions.' };
// what a running row's worker does now: the last thing its call log or its events said
const W_PHASE = { ask: ['Thinking', 'cop', 'Waiting for the model’s reply'], reply: ['Compiling', 'ok', 'Compiling the reply and comparing it with the game'],
  failed: ['Retrying', 'amber', 'The last call failed; it waits, then asks again'], line: ['In line', '', 'Waits for another call of this key to end: the limit follows what the provider keeps up with'],
  hold: ['Spending limit', 'amber', 'Waiting until the last hour cost less than the limit'], quiet: ['Quiet', 'bad', 'Nothing logged for 20 minutes'], '': ['Working', 'cop', 'Between two logged steps'] };
const W_STATE = { stopped: ['Stopped', 'bad', 'The fleet of this agent does not run'], queued: ['Queued', '', 'Waits for a free worker'],
  exact: ['Exact', 'ok', ''], missed: ['Missed', 'bad', ''], error: ['Failed', 'amber', 'Its model call failed for good; the batch tries it again'],
  released: ['Handed back', '', 'Back on its issue for others'], handoff: ['Handoff', 'cop', 'The next agent in the route is taking over'] };
const wPhase = r => (r.state === 'running' ? own(W_PHASE, r.phase || '') || W_PHASE[''] : own(W_STATE, r.state)) || ['?', '', ''];
const wRatio = r => Array.isArray(r.best) && +r.best[1] ? +r.best[0] / +r.best[1] : -1;
const wTok = r => (+r.tok?.[0] || 0) + (+r.tok?.[1] || 0);
let WS, WD = null, wTab = 'Active', wSort = 'compiles', wDir = -1, wOpen = '';   // the PC's part as sent, and read back as the page's rows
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
  if (!r.start && !r.replies) out.push(r.state === 'queued' ? 'No worker has started yet.' : 'No steps recorded.');
  if (wTok(r)) out.push(`${num(t[0])} tokens in, ${num(t[1])} out.`);
  const n = [r.restarts && many(r.restarts, 'fresh start'), r.listings && many(r.listings, 'different listing'),
    r.local && many(r.local, 'compiler-barrier try', 'compiler-barrier tries') + ' without the model', r.empty && many(r.empty, 'empty reply', 'empty replies')].filter(Boolean);
  if (n.length) out.push(n.join(' · '));
  if (r.start) out.push('This try began at ' + new Date(ms(r.start)).toLocaleTimeString() + '.');
  out.push(`${r.agent} · batch ${r.batch ?? '?'}${r.issue ? ', issue #' + r.issue : ''}.`);
  return out;
}

// the PC's part back as the page's rows, each with its agent's batch and issue
function readWorkers(W) {
  if (W === WS) return;
  WS = W;
  const ag = new Map((W?.agents || []).map(a => [a.name, a])), cols = Array.isArray(W?.cols) ? W.cols : [];
  WD = W && Array.isArray(W.rows) ? { ...W, agents: Array.isArray(W.agents) ? W.agents : [], rows: W.rows.filter(Array.isArray).map(x => {
    const r = Object.fromEntries(cols.map((k, i) => [k, x[i]]));
    return { ...r, batch: ag.get(r.agent)?.batch, issue: ag.get(r.agent)?.issue };
  }) } : null;
}
const tots = a => own(WD?.tot || {}, a) || {};   // an agent's totals: every row, sent or not
const totOf = (a, ...k) => k.reduce((n, x) => n + (+tots(a)[x] || 0), 0);

// "Agents Running" and the line under it (main.ts renderFleet)
function drawHero(S) {
  const U = S.setup, A = WD?.agents || [], up = A.filter(a => a.up), names = A.map(a => a.name);
  const act = names.reduce((n, a) => n + totOf(a, 'running'), 0), q = names.reduce((n, a) => n + totOf(a, 'queued'), 0);
  const finishing = U?.draining && (up.length || U.running.length);
  $('#mode').textContent = !WD && !U ? '' : finishing ? 'Finishing' : up.length || U?.running?.length ? 'Running' : 'Stopped';
  $('#headline').textContent = !WD ? (S.pc ? "Your PC's board has no worker view this time." : '')
    : !A.length && !U?.agents?.length ? 'Add an agent in Settings to get started.'
    : !up.length ? 'Saved batches appear below. Start the fleet when ready.'
    : `${up.length} of ${A.length} agents running · ${num(act)} active · ${num(q)} queued`;
}

// one card per batch (batch-progress.ts): how far it got, its outcomes (each opens those rows in Functions), its PR
const OUTCOMES = [['Remaining', 'Remaining'], ['Exact', 'Exact matches'], ['Released', 'Returned'], ['Miss', 'Misses']];
const expanded = new Set();
const progressPct = (part, whole) => !whole ? '—' : part === whole ? '100%' : part && part / whole < 0.0005 ? '<0.1%' : Math.min(99.9, Math.round(part * 1000 / whole) / 10) + '%';
const sumBytes = rows => rows.reduce((n, r) => n + (+r.bytes || 0), 0);
function drawProgress(S) {
  const repo = S.setup?.repos?.cpp_repo, okRepo = typeof repo === 'string' && /^[\w.-]+\/[\w.-]+$/.test(repo);
  const cards = (WD?.agents || []).filter(a => a.batch || Object.keys(tots(a.name)).length).map(a => {
    const rows = WD.rows.filter(r => r.agent === a.name), pick = t => rows.filter(r => inTab(r, t)), key = esc(a.name);
    const total = totOf(a.name, 'running', 'stopped', 'error', 'exact', 'missed', 'queued', 'released', 'handoff') || rows.length;
    const left = totOf(a.name, 'running', 'stopped', 'error', 'queued', 'handoff'), done = total - left;
    const count = { Remaining: left, Exact: totOf(a.name, 'exact'), Released: totOf(a.name, 'released'), Miss: totOf(a.name, 'missed') };
    const bytes = sumBytes(rows), processed = bytes - sumBytes(pick('Remaining')), exact = sumBytes(pick('Exact'));
    const timed = rows.filter(r => !OPEN.includes(status(r)) && wTime(r) != null), secs = timed.reduce((n, r) => n + wTime(r), 0);
    const facts = [['Bytes processed', `${num(processed)} / ${num(bytes)} B (${progressPct(processed, bytes)})`], ['Exact bytes', `${num(exact)} B (${progressPct(exact, bytes)})`],
      ['Functions exact', progressPct(count.Exact, total)], ['Model turns', num(totOf(a.name, 'replies'))], ['Candidate builds', num(totOf(a.name, 'compiles'))],
      ['Avg. work time', timed.length ? dur(secs / timed.length) : '—'], ['Workers', `${num(totOf(a.name, 'running'))} of ${num(a.slots)} busy`]];
    const state = !a.up ? 'Last snapshot' : !left ? 'Finishing publication' : 'In progress', open = expanded.has(a.name);
    const pr = Number.isInteger(+a.pr) && +a.pr > 0 ? +a.pr : 0;
    return `<section class="pcard batchCard"><div class="batchTitle"><h2>${key} · Batch ${esc(a.batch ?? '?')}</h2><span>${state}</span>` +
      (pr ? okRepo ? `<a class="link" target="_blank" rel="noopener noreferrer" href="https://github.com/${esc(repo)}/pull/${pr}">PR #${pr} ↗</a>` : `<span>PR #${pr}</span>` : '') + '</div>' +
      (Array.isArray(a.activity) && a.activity[0] ? `<p class="refill">${esc(a.activity[0])}</p>` : '') +
      `<div class="scales"><div class="total"><b>${num(done)}</b> of ${num(total)} functions processed<strong>${progressPct(done, total)}</strong></div>` +
      `<progress value="${done}" max="${total || 1}" aria-label="Functions processed in ${key}'s batch"></progress></div>` +
      `<div class="outcomes">${OUTCOMES.filter(([t]) => t !== 'Miss' || count.Miss).map(([t, label]) => `<button class="outcome o${t}" data-agent-tab="${t}" data-scope="${key}">` +
        `<span>${label}</span><b>${num(count[t])}</b><small>${num(sumBytes(pick(t)))} B</small></button>`).join('')}</div>` +
      `<div class="batchFoot"><span>Processed includes functions returned without a match.</span><button data-stats="${key}" aria-expanded="${open}">${open ? 'Hide details −' : 'Batch details +'}</button></div>` +
      (open ? '<dl class="facts">' + facts.map(([n, v]) => `<div><dt>${n}</dt><dd>${esc(v)}</dd></div>`).join('') + '</dl>' : '') + '</section>';
  });
  $('#progress').innerHTML = cards.join('') || `<section class="pcard noBatch">${WD ? 'No batch to display yet. New claims will appear here.' : 'Waiting for your PC’s worker view.'}</section>`;
}

// Matched so far (matched-so-far.ts): your matches, the project's, by size
const PARTS = [['matched', 'Matched', 'Matched on C++ main'], ['sdk', 'SDK or linker', 'No C++ to write: the SDK libraries or the linker supply it (sdk_supplied.csv)'],
  ['yours', 'Yours now', 'In your queue, claims or open PRs'], ['open', 'Open to you', 'Unheld C++ work. The automatic picker skips exclusions listed in the C++ README.'],
  ['others', 'Held by others', "Another contributor's live claim, open PR or hand-out"]];
const heldN = (h, ...k) => k.reduce((n, x) => n + (+h?.[x] || 0), 0);
const partsOf = s => !s.held ? { matched: +s.matched || 0, sdk: +s.sdk || 0 }
  : { matched: +s.matched || 0, sdk: +s.sdk || 0, yours: heldN(s.held, 'yours'), open: heldN(s.held, 'open', 'network', 'not_out'), others: heldN(s.held, 'handout', 'claimed', 'pr') };
const doneSize = s => +s.total > 0 && +s.total === (+s.matched || 0) + (+s.sdk || 0);
function allSizes(Z) {
  const sum = f => Z.reduce((n, s) => n + (+f(s) || 0), 0), kinds = [...new Set(Z.flatMap(s => Object.keys(s.held || {})))];
  return { label: 'All sizes', total: sum(s => s.total), bytes: sum(s => s.bytes), matched: sum(s => s.matched), matched_bytes: sum(s => s.matched_bytes),
    sdk: sum(s => s.sdk), held: Z.every(s => s.held) ? Object.fromEntries(kinds.map(k => [k, sum(s => s.held?.[k])])) : null };
}
function sizeRow(s, all) {
  const p = partsOf(s), rest = Math.max(0, s.total - Object.values(p).reduce((n, v) => n + v, 0));
  const segs = PARTS.map(([k, n]) => [k, n, p[k] || 0]).filter(x => x[2] > 0);
  if (rest) segs.push(['rest', s.held ? 'Not sorted' : 'Who holds these is still loading', rest]);
  const done = !all && doneSize(s);
  return `<div class="sizeRow${all ? ' all' : done ? ' completed' : ''}"${done ? ' title="all functions matched"' : ''}><b>${esc(s.label)}</b>` +
    `<div class="segbar" role="img" aria-label="${esc(s.label + ': ' + segs.map(([, n, c]) => n + ' ' + num(c)).join(', '))}">` +
    segs.map(([k, n, c]) => `<i class="seg s-${k}" style="flex-grow:${c}" title="${esc(`${n}: ${num(c)} of ${num(s.total)} (${pctOf(c, s.total)})`)}"></i>`).join('') + '</div>' +
    `<span class="pctv">${pctOf(s.matched, s.total)}</span><span class="sub">${num(s.total - s.matched - s.sdk)} left${s.held ? ` · <b>${num(p.open)}</b> open to you` : ''}</span></div>`;
}
const SIZE_TABLE = [['Matched', s => pctOf(s.matched, s.total)], ['Done', s => num(s.matched)], ['SDK or linker', s => num(s.sdk)], ['Left', s => num(s.total - s.matched - s.sdk)],
  ['Open to you', s => s.held ? `<b>${num(partsOf(s).open)}</b>` : '…'], ['Yours now', s => s.held ? num(s.held.yours) : '…'], ['Held by others', s => s.held ? num(partsOf(s).others) : '…'],
  ['Total', s => num(s.total)], ['Code matched', s => `${bytesText(s.matched_bytes)} of ${bytesText(s.bytes)}`]];
const stTile = (label, v, under, g) => `<div class="stTile"><span>${label}</span><b>${v}</b><small>${under}</small>${g || ''}</div>`;
const stGauge = (v, max, label) => `<div class="stGauge" role="meter" aria-valuemin="0" aria-valuemax="${+max}" aria-valuenow="${+v}" aria-label="${label}"><i style="width:${+max ? 100 * v / max : 0}%"></i></div>`;
const readAge = (S, k) => S.err?.[k] ? 'could not read: ' + S.err[k].slice(0, 90) : S.at?.[k] ? `read ${Math.max(0, Math.round((S.now - S.at[k]) / 60))}m ago` : 'reading…';
function drawMatched(S) {
  const Z = (Array.isArray(S.sizes) ? S.sizes : []).filter(s => s && typeof s === 'object'), mine = S.mycpp, wait = $('#standingWait');
  const none = !(Z.length || mine);
  wait.hidden = !none;
  for (const id of ['#stTiles', '#sizeRows']) $(id).hidden = none;
  root.querySelector('#standing .sizeHead').hidden = root.querySelector('#standing .sizeTable').hidden = none || !Z.length;
  if (none) { const why = S.err?.mycpp || S.err?.sizes; wait.textContent = why ? `No numbers yet: ${why}.` : "Counting matches on the C++ repo's main…"; wait.classList.toggle('failed', !!why); return; }
  const all = allSizes(Z), { total, matched, bytes, matched_bytes: mb } = all, has = Z.length > 0;
  $('#standingAge').textContent = `Sizes ${readAge(S, 'sizes')} · yours ${readAge(S, 'mycpp')}`;
  $('#stTiles').innerHTML = stTile('Your matches', mine ? num(mine.fns) : '…', mine ? bytesText(mine.bytes) + ' of code' + (matched ? ` · ${pctOf(mine.fns, matched)} of all matches` : '') : 'reading…',
      mine && matched ? stGauge(+mine.fns || 0, matched, 'Your share of all matched functions') : '') +
    stTile('Project functions matched', has ? pctOf(matched, total) : '…', has ? `${num(matched)} of ${num(total)} functions` : 'reading…', has ? stGauge(matched, total, 'Functions matched') : '') +
    stTile('Project code matched', has ? pctOf(mb, bytes) : '…', has ? `${bytesText(mb)} of ${bytesText(bytes)}` : 'reading…', has ? stGauge(mb, bytes, 'Code matched') : '');
  $('#sizeLegend').innerHTML = PARTS.map(([k, n, m]) => `<span title="${esc(m)}"><i class="sw s-${k}"></i>${n}</span>`).join('');
  $('#sizeRows').innerHTML = has ? Z.map(s => sizeRow(s)).join('') + sizeRow(all, true) : '';
  $('#sizeTable').innerHTML = has ? `<table><thead><tr><th>Size</th>${SIZE_TABLE.map(([n]) => `<th>${n}</th>`).join('')}</tr></thead><tbody>` +
    [...Z, all].map(s => `<tr${doneSize(s) ? ' class="completed"' : ''}><th>${esc(s.label)}</th>${SIZE_TABLE.map(([, c]) => `<td>${c(s)}</td>`).join('')}</tr>`).join('') + '</tbody></table>' : '';
}

// Functions (function-table.ts, the same columns): every row of the batches in hand, by tab
function drawWorkers() {
  $('#w-none').hidden = !!WD;
  $('#w-all').hidden = !WD;
  if (!WD) {
    $('#w-count').textContent = '';
    $('#w-none').textContent = WS === undefined ? "Your PC's lsc4-fleet is older than this card: update it and restart its portal."
      : WS === false ? "Too much for the board this time (it holds 64 KB): your PC's own Agents page has it all."
      : "Your PC couldn't read its worker view this time; it tries again with its next board.";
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
  const rows = WD.rows.filter(r => (!who || r.agent === who) && (!q || String(r.addr).toUpperCase().includes(q)));
  $('#w-states').innerHTML = FTABS.map(([t, n]) => [t, n, rows.filter(r => inTab(r, t)).length]).filter(([t, , c]) => c || t === wTab || t !== 'Retry')
    .map(([t, n, c]) => `<button data-tab="${t}" aria-pressed="${t === wTab}">${n} <i>${num(c)}</i></button>`).join('');
  const val = W_COLS.find(c => c[0] === wSort)[2];
  const list = rows.filter(r => inTab(r, wTab)).sort((a, b) => {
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
  }).join('') || `<tr><td class="muted w-none" colspan="${W_COLS.length}">No functions in this view.</td></tr>`;
  if (focus) root.querySelector(`[data-row="${window.CSS.escape(focus)}"]`)?.focus({ preventScroll: true });
  $('#w-count').textContent = many(list.length, 'function') + ' shown';
  $('#w-note').textContent = (own(TAB_NOTE, wTab) || '') + (+WD.cut ? ` Your PC sent ${num(WD.rows.length)} of its ${num(WD.rows.length + +WD.cut)} rows (the board holds 64 KB); its own Agents page has them all.` : '');
}

// Models now (workers-now.ts): totals for the rows in hand, then how each agent's model answers
function drawNow() {
  $('#nowWait').hidden = !!WD;
  $('#nowWait').textContent = WD ? '' : 'Waiting for your PC’s worker view.';
  if (!WD) { $('#nowKpis').innerHTML = $('#nowAgents').innerHTML = $('#nowFoot').textContent = $('#nowMachine').textContent = ''; return; }
  const T = Object.values(WD.tot || {}), sum = k => T.reduce((n, t) => n + (+t?.[k] || 0), 0), exact = sum('exact'), fin = exact + sum('missed');
  const slots = WD.agents.filter(a => a.up).reduce((n, a) => n + (+a.slots || 0), 0);
  const tile = (label, big, under) => `<div><b>${big}</b><small>${esc(label)}${under ? ' · ' + under : ''}</small></div>`;
  $('#nowKpis').innerHTML = tile('workers busy', `${num(sum('running'))} / ${num(slots)}`, num(sum('queued') + sum('handoff') + sum('error')) + ' waiting') +
    tile('exact', num(exact), fin ? `${Math.round(100 * exact / fin)}% of ${num(fin)}` : 'none finished') +
    tile('compiles', num(sum('compiles')), num(sum('replies')) + ' replies') +
    tile('tokens', tok(sum('tin') + sum('tout')), T.some(t => t?.known) ? num(sum('failed')) + ' failed calls' : '');
  $('#nowAgents').innerHTML = WD.agents.map(a => {
    const p = a.provider || {}, bad = Object.entries(p.codes || {}), s = a.spending, pace = Array.isArray(a.pace) ? a.pace : [];
    const facts = !a.up ? ['not running'] : [`${num(p.rpm)} replies/min`, many(p.compiles || 0, 'compile'),
      p.median != null && `${dur(+p.median)} a reply`, p.out_tpm != null && `${tok(p.out_tpm)} tokens out/min`,
      ...pace.map((x, i) => `${pace.length > 1 ? `key ${i + 1}: ` : ''}${num(x?.running)} of at most ${num(x?.limit)} calls at once`),
      p.empty && `<span class="nowWait">${many(p.empty, 'empty reply', 'empty replies')}</span>`,
      bad.length ? `<span class="nowWait">failed: ${bad.map(([c, n]) => `${num(n)} × ${esc(c)}`).join(', ')}</span>` : p.known && 'no failed calls',
      s && (s.at ? `$${(+s.usd || 0).toFixed(2)} of $${num(s.limit)} in the last hour` : `limit $${num(s.limit)} an hour`)];
    return `<div class="nowAgent"><strong><span class="dot ${a.up ? 'on' : 'off'}"></span>${esc(a.name)}</strong>` +
      `<small>${esc(a.model || '')}${a.batch ? ' · batch ' + esc(a.batch) : ''}${a.loop === 'search' ? ' · search loop' : ''}</small><p>${facts.filter(Boolean).join(' · ')}</p>` +
      (Array.isArray(a.activity) && a.activity[0] ? `<p class="muted">${esc(a.activity[0])}</p>` : '') + '</div>';
  }).join('') || '<p class="muted">No agent has a batch yet.</p>';
  const m = WD.machine;
  $('#nowMachine').textContent = !m ? '' : (m.cpu == null ? '' : `CPU ${num(m.cpu)}% · `) + `${num(m.free)} GB RAM free`;
  $('#nowFoot').textContent = `Replies and failed calls over the last ${num((+WD.span || 300) / 60)} minutes. Your PC read this ${ago(WD.now)}.`;
}

// Needs a fix (held-prs.ts), and your PRs: the open ones, then the newest merged or closed
function drawPRs(P) {
  const all = Object.entries(P || {}).flatMap(([k, R]) => (Array.isArray(R?.prs) ? R.prs : []).map(p => ({ ...p, key: k })));
  const name = p => `${own(REPO, p.key) || esc(p.key)} #${esc(p.number)}`;
  const held = all.filter(p => p.state === 'OPEN' && p.held);
  $('#held').hidden = !held.length;
  $('#heldList').innerHTML = held.map(p => {
    const text = String(p.held?.text || ''), first = text.split('\n')[0], short = first.length > 300 ? first.slice(0, 300) + '…' : first;
    return `<li><a class="link" target="_blank" rel="noopener noreferrer" href="${link(p.url)}">${name(p)}</a> ${esc(p.title)}` +
      `<small>Needs a fix before it can merge (<a target="_blank" rel="noopener noreferrer" href="${link(p.held?.url || p.url)}">on GitHub</a>):</small>` +
      `<div class="heldText">${esc(short)}</div>` + (short === text ? '' : `<details class="heldMore"><summary>Show the whole comment</summary><div class="heldText">${esc(text)}</div></details>`) + '</li>';
  }).join('');
  const open = all.filter(p => p.state === 'OPEN'), when = p => p.mergedAt || p.closedAt || '';
  const past = all.filter(p => p.state !== 'OPEN').sort((a, b) => when(b) > when(a) ? 1 : -1).slice(0, 5);
  $('#prList').innerHTML = !P ? '<li class="none">Waiting for your PC to read your PRs.</li>' : [...open, ...past].map(p => `<li><span class="tag ${esc(p.state)}">${p.isDraft ? 'draft' : esc(String(p.state).toLowerCase())}</span>` +
    `<a target="_blank" rel="noopener noreferrer" href="${link(p.url)}">${name(p)} ${esc(p.title)}</a><span class="muted">${p.state === 'OPEN' ? (p.held ? '<b class="bad">needs a fix</b>' : p.createdAt ? 'open ' + ago(p.createdAt) : '') : ago(when(p))}</span></li>`).join('')
    || '<li class="none">No pull requests yet.</li>';
}

// Subscription usage (usage.ts): what is left on each plan; its stop cutoffs only shown (they are set on your PC)
function drawUsage(U) {
  const subs = Array.isArray(U?.subscriptions) ? U.subscriptions : null;
  const win = w => {
    const unknown = w.left == null || w.stale, width = unknown ? 0 : Math.max(0, Math.min(100, +w.left)), cut = +w.cutoff || 0;
    return `<div class="usageWindow"><div class="usageTop"><span>${esc(w.label)}</span><b>${unknown ? 'Unknown' : Math.round(+w.left * 10) / 10 + '% left'}</b>` +
      (w.limited ? '<span class="usageFlag">limit reached</span>' : w.stale ? '<span class="usageFlag">waiting for a new reading</span>' : '') + '</div>' +
      `<div class="usageMeter${unknown ? ' unknown' : ''}"><i style="width:${width}%"></i>${cut ? `<i class="cutoffMark" style="left:${Math.min(100, cut)}%" title="Stops at ${cut}% remaining"></i>` : ''}</div>` +
      `<div class="usageMeta"><small>${+w.resets > 0 ? 'Resets ' + hhmm(+w.resets, true) : ''}</small><small>${cut ? `stops at ${cut}%` : 'stops only when used up'}</small></div></div>`;
  };
  $('#usageList').innerHTML = !subs ? `<p class="usageNote">${U ? "Your PC's lsc4-fleet is older than this card: update it and restart its portal." : 'Waiting for the subscription usage collector.'}</p>`
    : !subs.length ? '<p class="usageNote">No subscription CLI agents are configured yet. Add one in Settings to see its usage.</p>'
    : subs.map(s => `<div class="subUsage"><div class="usageHead"><strong>${esc(s.name)}</strong><small>${[s.plan, s.src].filter(Boolean).map(esc).join(' · ')}</small></div>` +
      ((Array.isArray(s.windows) ? s.windows : []).map(win).join('') || '<p class="usageNote">No usage windows reported.</p>') +
      (s.error ? `<p class="usageNote failed">${esc(s.error)}</p>` : s.paused ? `<p class="usageNote paused">${esc(s.paused)}</p>` : '') + '</div>').join('');
}

// Recent activity (main.ts renderEvents, fleet-view.ts fleetEvents), and the PR merges and closes your PC saw
function drawEvents(S) {
  const ev = [];
  for (const a of WD?.agents || []) if (Array.isArray(a.activity) && a.activity[0]) ev.push([+a.activity[1] || 0, a.name, '', String(a.activity[0])]);
  for (const r of WD?.rows || []) {
    if (r.last && ['exact', 'missed', 'error'].includes(r.state)) ev.push([+r.last, r.worker || r.agent, r.addr, r.state === 'exact' ? 'Exact match' : r.state === 'missed' ? 'Finished without a match' : 'Worker error']);
    if (r.start) ev.push([+r.start, r.worker || r.agent, r.addr, 'Started work']);
  }
  for (const a of S.alerts || []) ev.push([ms(a.t) / 1000, own(REPO, a.repo) || '', a.n ? '#' + a.n : '', `PR ${a.kind === 'merged' ? 'merged' : 'closed'}: ${a.title || ''}`]);
  $('#events').innerHTML = ev.filter(e => e[0] > 0).sort((a, b) => b[0] - a[0]).slice(0, 50).map(([t, who, addr, msg]) =>
    `<li><small>${hhmm(t)} ${esc([who, addr].filter(Boolean).join(' · '))}</small>${esc(msg)}</li>`).join('') || '<li class="none">Waiting for the first event.</li>';
}

function drawNear(N) {
  $('#near').innerHTML = !Array.isArray(N) ? '<li class="none">Waiting for your PC to read them.</li>' : N.map(r => `<li><span class="addr">0x${esc(r[0])}</span>
    <div class="track slim"><div class="fill ${band(r[1])}" style="width:${Math.min(100, Math.max(0, 100 * r[1]))}%"></div></div><b class="${band(r[1])}">${pct(r[1])}</b>
    <small>${esc(r[2])} · ${esc(r[3])}${r[4] && r[4] !== '-' ? ' · row ' + esc(r[4]) : ''}</small></li>`).join('') || '<li class="none">None right now.</li>';
}

// one styled tooltip for the whole board, from each element's title
const TIP = $('#tip');
function tipFor(el) {
  if (el.hasAttribute('title')) { el.dataset.title = el.title; el.removeAttribute('title'); }  // keeps the browser's own tooltip away
  return el.dataset.title ? esc(el.dataset.title) : null;
}
$('#view').addEventListener('mouseover', e => {
  const el = e.target.closest?.('[title],[data-title]'), h = el && tipFor(el);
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

function drawWarnings(S, w) {
  for (const [k, R] of Object.entries(S.prs || {})) {
    const all = (R?.prs || []).filter(p => p.state === 'OPEN'), open = all.length - (all.some(p => p.isDraft) ? 1 : 0);
    if (open >= 3) w.push(`${own(REPO, k) || k} repo: all 3 PR slots are full. No new PR there until one merges.`);
  }
  for (const s of S.usage?.subscriptions || []) for (const x of s.windows || []) if (x.limited) w.push(`${s.name}: its ${String(x.label).toLowerCase()} usage limit is reached${+x.resets > 0 ? '; it resets ' + hhmm(+x.resets, true) : ''}.`);
  if (S.setup?.draining) w.push('Finishing the batches in hand: your fleet claims no more and stops when they are done. Start fleet takes this away.');
  if (S.pc && !S.setup?.pub) w.push({ html: "Your PC's lsc4-fleet is older than this board: <a href=\"https://github.com/MaliceDevelops/lsc4-fleet/releases/latest\" target=\"_blank\" rel=\"noopener noreferrer\">download the newest release</a> (Source code (zip), unzip it over your copy) and run start.cmd again. From 1.1.0 on, Settings \u2192 Update on your PC does this for you. If this board is days old, your PC is signed out of the map: <button type=\"button\" data-pair>Pair a PC</button> and type the code on your PC's Settings page. <span class=\"paircode\">" + pairText() + "</span>" });
  if (S.setup?.agents && !S.setup.agents.length) w.push('No agents set up yet: press Settings, then Add an agent.');
  $('#warn').hidden = !w.length;
  $('#warn').innerHTML = w.map(x => `<div>${x.html ?? esc(x)}</div>`).join('');   // {html} only for our own fixed text
}

// ---- commands: a button posts one to the mailbox; your PC picks it up (every 3 s for a minute after) and answers ----
const CMD = { start: 'Start fleet', stop: 'Stop fleet', drain: 'Finish batches', alerts: 'Test alerts', restart: 'Restart', set: 'Save',
  add: 'Add an agent', remove: 'Remove', key: 'Add key', dropkey: 'Remove key', files: 'Save repos, port and PR limit', path: 'Set a path', browse: 'Browse on your PC',
  update: 'Update your PC' };
const JOBN = { check: 'Check setup', setup: 'Set up repos', test: 'Test', dryrun: 'Dry-run claim' };
const SURE = {
  start: () => 'Start your fleet?\n\nIt claims rows on GitHub in your name and works through them until you stop it.',
  stop: () => 'Stop your fleet now?\n\nEvery agent stops at once; the rows in progress go back in its queue for next time.',
  restart: a => `Restart ${a.agent}?\n\nIt stops ${a.agent}, then starts the fleet again: any agent that isn't running starts too, and claims rows on GitHub in your name.`,
  remove: a => `Remove ${a.agent}?\n\nIts keys stay in keys.json on your PC until you remove them.`,
  dropkey: a => `Remove ${a.key} from ${a.agent}?\n\nIt goes from keys.json on your PC too.`,
  update: () => `Update your PC's lsc4-fleet to ${last?.data?.setup?.version?.newest || 'the newest version'}? Its workers stop and restart.`,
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
    pressedAt = Date.now();
    await load();   // shows it as sent, then reads every FAST s until your PC answers, and a minute after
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
      : k === 'update' ? c.command === 'update' : c.args?.agent === name && c.command !== 'restart' && c.command !== 'update');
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
// Your PC's lsc4-fleet against the newest on its update channel (its Settings \u2192 Update), and Update your PC when
// there is something newer. A PC that doesn't send its version can't run the update command: it gets the releases link.
const UPDATE_CH = { stable: 'Stable, releases', beta: 'Beta, latest main' };
function versionField(V) {
  if (!V) return `<div class="f"><span>lsc4-fleet on your PC</span><div class="value muted">version not sent: your PC's lsc4-fleet is older than this board's Update button</div>
    <small><a href="https://github.com/MaliceDevelops/lsc4-fleet/releases/latest" target="_blank" rel="noopener noreferrer">Download the newest release</a>, or use Settings \u2192 Update on your PC (from 1.1.0).</small></div>`;
  const state = V.available ? `newest: <b class="mono">${esc(V.newest)}</b>` : V.newest ? 'up to date' : esc(V.note || 'newest: not known yet');
  return `<div class="f"><span>lsc4-fleet on your PC</span><div class="value btns"><span>Your PC: <b class="mono">${esc(V.current)}</b>, ${state}</span>
      ${V.available ? `<button type="button" data-cmd="update" ${CAN ? '' : 'disabled'}>Update your PC</button>` : ''}</div>
    <small>Channel: ${esc(own(UPDATE_CH, V.channel) || V.channel || '')} (change it on your PC's Settings \u2192 Update). Checked every 10 minutes at most. Updating stops its workers, updates lsc4-fleet from its own GitHub repo and starts it all again.</small>
    <div class="cstat" data-cstat="update:"></div></div>`;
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
  const k = JSON.stringify(U && [U.me, U.agents, U.presets, U.files, U.repos, U.pub?.kid, U.wait, U.version, CAN, PIN?.fp, PIN?.ok, PAIR]);
  const editing = root.querySelector('#set-sec .dirty') || [...root.querySelectorAll('#set-sec .newkey')].some(i => i.value);
  if (k !== setDrawn && !editing) {
    setDrawn = k;
    if (!U) {
      $('#files').innerHTML = $('#repos').innerHTML = '';
      $('#set-agents').innerHTML = `<p class="muted">${S.pc ? "Your PC's lsc4-fleet is older than these settings: update it and restart its portal." : 'Nothing from your PC yet.'}</p>`;
    } else {
      $('#files').innerHTML = `<div class="f"><span>GitHub account</span><div class="value">${U.me ? `<span class="dot on"></span> ${esc(U.me)}` : '<span class="found bad">not signed in: run <span class="mono">gh auth login</span> on your PC</span>'}</div><small>Every claim, commit and PR is made as you, from <span class="mono">gh auth login</span> on your PC.</small></div>` +
        versionField(U.version) +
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
      tick = setInterval(() => {   // the clock ticks between reads
        underBar();   // a new look can change the bar's height
        $('#clock').textContent = new Date().toLocaleTimeString();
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
let fast = false, pressedAt = 0;
const quick = () => isOpen() && (busy() || Date.now() - pressedAt < 60e3);
function schedule() {
  clearInterval(timer);
  fast = quick();
  if (isOpen() || (token && notifyOn())) timer = setInterval(() => { if (!document.hidden || notifyOn()) load(); }, (fast ? FAST : POLL) * 1000);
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
  const b = tab.firstChild, W = last?.data?.workers, working = (Array.isArray(W?.agents) ? W.agents : []).filter(a => a.up).length;
  b.innerHTML = token ? `<img class="fi" src="${avatar(48)}" alt="">Fleet<i class="fdot${working ? ' on' : ''}"></i>`
    : `${GH.replace('<svg', '<svg class="fi"')}Fleet`;
  b.style.setProperty('--i-flow', `url("${token ? avatar(96) : GHI}")`);   // the picture the looks with pictures on their tabs show
  b.title = token ? `Signed in as ${me.login}: your own lsc4-fleet board (${working ? working + ' agents running' : 'no agent running'})`
    : SOON_SIGNIN ? "The team's progress; your own lsc4-fleet board opens here soon" : "The team's progress; sign in with GitHub there to see your own lsc4-fleet board";
  b.onclick = () => setOpen(true);
}

function draw() {
  drawButton();
  if (!isOpen()) return;
  // signed out: a preview with the team's progress from the map's public feed and how to join; nothing from the Worker
  const out = !token;
  for (const el of [broot.querySelector('.seg'), $('#btn-set'), $('#av'), $('#btn-notify'), $('#btn-alerts'), $('#out'), $('#pulse')]) el.hidden = out;
  $('#pre').hidden = !out;   // Team progress and How to join: the signed-out preview only
  $('#bg').hidden = out;   // no wallpaper before sign-in
  if (!out) readWalls();
  for (const el of [$('#av-gh'), $('#join'), ...root.querySelectorAll('.signin'), ...broot.querySelectorAll('.signin')]) el.hidden = !out;
  $('#menu').querySelector('summary').title = (out ? (SOON_SIGNIN ? 'Sign-in coming soon' : 'Sign in with GitHub') : 'Notifications, Test alerts, Sign out')
    + (walls?.length ? ', Wallpaper' : '');
  if (out) {
    for (const el of root.querySelectorAll('#set-sec, .pc-sec, #nothing, #warn, #pin, #toolsnote, #cmds')) el.hidden = true;
    $('#menu-who').textContent = "Not signed in. This is a preview: the team's progress, from the map's public feed.";
    $('#pulse').className = 'dot'; $('#pulse').title = '';
    $('#wake').textContent = $('#fleet-st').textContent = '';
    const S = state();
    for (const f of [() => drawAges(S), () => drawTeam(S.feed)]) try { f(); } catch (e) { console.error(e); }
    $('#foot').textContent = SOON_SIGNIN ? "Team progress comes from the map's public feed. Sign-in and the PC app open here soon."
      : "Not signed in. Team progress comes from the map's public feed. Sign in with GitHub (the menu at the top right) to see your own lsc4-fleet board here.";
    return;
  }
  // open, your PC posts every 15 s; it notices the board within 30 s of it opening (it looks that often while closed)
  const S = state(), L = last || {}, sent = L.updated_at, age = sent ? Date.now() / 1000 - sent : 1e9, late = sent && age > 60 && Date.now() - openedAt > 60e3;
  $('#av').src = avatar(48);
  $('#av').title = 'Signed in as ' + me.login;
  $('#menu-who').textContent = `Signed in as ${me.login}`;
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
  const U = S.setup, on = !!(U?.running?.length || WS?.agents?.some?.(a => a.up));
  for (const [c, show] of [['start', !on || U?.draining], ['drain', on && !U?.draining], ['stop', on]]) broot.querySelector(`[data-cmd="${c}"]`).hidden = !!U && !show;
  $('#fleet-st').textContent = !U ? '' : U.draining ? 'finishing batches' : U.running.length ? 'running' : 'stopped';
  $('#fleet-st').className = 'seg-st ' + (!U ? '' : U.draining ? 'mid' : U.running.length ? 'ok' : 'muted');
  const w = [];
  if (L.err) w.push(`Couldn't read your board: ${L.err}. Trying again in ${fast ? FAST : POLL} s.`);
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
  readWorkers(S.workers);
  const panels = [() => drawAges(S), () => drawHero(S), () => drawProgress(S), () => drawMatched(S), drawWorkers, drawNow, () => drawPRs(S.prs),
    () => drawUsage(S.usage), () => drawNear(S.near), () => drawEvents(S), () => drawWarnings(S, w), drawCmds, () => drawSet(S)];
  for (const f of panels) try { f(); } catch (e) { console.error(e); }  // one broken panel never blanks the rest
  $('#foot').textContent = `Signed in as ${me.login}. ${sent ? `Your PC sent this board ${ago(sent)}; it sends every 15 s while this board is open.` : 'Nothing from your PC yet.'}` +
    ` This board reads it again every ${POLL} s. Only you can see it. The buttons send a command to your PC: it picks one up` +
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
  if (fast !== quick()) schedule();
}

document.addEventListener('click', e => { if (!e.composedPath().includes($('#menu'))) $('#menu').open = false; });
broot.querySelector('.inbar').append(root.querySelector('header.top'));   // into the site's own bar: one bar, not two
$('#out').onclick = () => signOut(true);
$('#w-states').onclick = e => { const b = e.target.closest('button'); if (b) { wTab = b.dataset.tab; wOpen = ''; drawWorkers(); } };
// a batch card: its details open and close; an outcome shows those rows in Functions
$('#progress').onclick = e => {
  const b = e.target.closest('button');
  if (!b) return;
  if (b.dataset.stats) { expanded.has(b.dataset.stats) ? expanded.delete(b.dataset.stats) : expanded.add(b.dataset.stats); drawProgress(state()); }
  if (b.dataset.agentTab) {
    wTab = b.dataset.agentTab; wOpen = ''; $('#w-agent').value = b.dataset.scope; drawWorkers();
    $('#functions').scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }
};
$('#w-head').onclick = e => { const k = e.target.closest('button')?.dataset.sort; if (k) { wDir = k === wSort ? -wDir : ['addr', 'worker', 'phase', 'start', 'last'].includes(k) ? 1 : -1; wSort = k; drawWorkers(); } };
$('#w-body').onclick = e => { const id = e.target.closest('tr')?.dataset.row; if (id) { wOpen = wOpen === id ? '' : id; drawWorkers(); } };
$('#w-body').onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); e.target.click(); } };
$('#w-find').oninput = $('#w-agent').onchange = () => drawWorkers();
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
