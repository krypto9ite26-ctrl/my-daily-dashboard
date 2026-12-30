const crypto = require('crypto');
const SHEET_ID = process.env.GOOGLE_SHEET_ID;
const APP_PASSKEY = process.env.APP_PASSKEY;
let cachedToken = null;
let cachedTokenExp = 0;
function cors(res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET,POST,OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, x-app-passkey');
}
function send(res, status, obj) { cors(res); res.status(status).json(obj); }
function base64url(input) {
  return Buffer.from(input).toString('base64').replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_');
}
async function googleToken() {
  if (cachedToken && Date.now() < cachedTokenExp - 60000) return cachedToken;
  const email = process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL;
  const key = (process.env.GOOGLE_PRIVATE_KEY || '').replace(/\\n/g, '\n');
  if (!email || !key || !SHEET_ID) throw new Error('Vercel env vars missing hain');
  const now = Math.floor(Date.now() / 1000);
  const header = base64url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const claim = base64url(JSON.stringify({
    iss: email,
    scope: 'https://www.googleapis.com/auth/spreadsheets',
    aud: 'https://oauth2.googleapis.com/token',
    exp: now + 3600,
    iat: now
  }));
  const unsigned = header + '.' + claim;
  const signer = crypto.createSign('RSA-SHA256');
  signer.update(unsigned);
  signer.end();
  const signature = signer.sign(key).toString('base64').replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_');
  const assertion = unsigned + '.' + signature;
  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion })
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.access_token) throw new Error('Google auth fail: ' + (data.error_description || data.error || res.status));
  cachedToken = data.access_token;
  cachedTokenExp = Date.now() + (data.expires_in || 3600) * 1000;
  return cachedToken;
}
async function sheets(path, options) {
  const token = await googleToken();
  const res = await fetch('https://sheets.googleapis.com/v4/spreadsheets/' + SHEET_ID + path, {
    ...options,
    headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json', ...((options && options.headers) || {}) }
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data && data.error && data.error.message ? data.error.message : ('Sheets API error ' + res.status));
  return data;
}
function q(range) { return encodeURIComponent(range); }
const TABS = ['README','Reminders','QuickNotes','Events','CalendarNotes','Spanish','Expenses','FocusTasks','Habits','Links','Notepad','Settings','AppState'];
async function ensureTabs() {
  const meta = await sheets('?fields=sheets.properties.title', { method: 'GET' });
  const existing = new Set((meta.sheets || []).map(s => s.properties.title));
  const missing = TABS.filter(t => !existing.has(t));
  if (missing.length) {
    await sheets(':batchUpdate', { method: 'POST', body: JSON.stringify({ requests: missing.map(title => ({ addSheet: { properties: { title } } })) }) });
  }
}
async function loadState() {
  await ensureTabs();
  const data = await sheets('/values/' + q('AppState!A1:A1000'), { method: 'GET' });
  const rows = data.values || [];
  if (rows.length < 2) return { ok: true, empty: true, updatedAt: 0, state: null };
  const updatedAt = Number(rows[0][0] || 0);
  const json = rows.slice(1).map(r => r[0] || '').join('');
  if (!json) return { ok: true, empty: true, updatedAt: 0, state: null };
  const state = JSON.parse(json);
  return { ok: true, empty: false, updatedAt: state.updatedAt || updatedAt || 0, state };
}
function cleanRows(rows) { return rows.map(row => row.map(v => v === undefined || v === null ? '' : v)); }
function table(name, headers, rows) { return { range: name + '!A1', values: cleanRows([headers].concat(rows || [])) }; }
function mirrorData(state) {
  const today = new Date().toISOString().slice(0, 10);
  const cal = state.calendarNotes || {};
  const log = (state.habitLog && state.habitLog[today]) || {};
  const st = state.settings || {};
  const links = []
    .concat((state.customLinks || []).map(l => [l.id, l.name || l.title || '', l.url || l.link || '', l.cat || l.category || '', 'Custom']))
    .concat((state.storeLinks || []).map(l => [l.id, l.name || l.title || '', l.url || l.link || '', l.cat || l.category || '', 'Store']))
    .concat((state.accountLinks || []).map(l => [l.id, l.name || l.title || '', l.url || l.link || '', l.cat || l.category || '', 'Account']));
  return [
    table('README', ['Field','Value'], [
      ['App','My Daily Dashboard'],
      ['Database','Google Drive Sheet via Vercel API'],
      ['Last Updated', new Date().toISOString()],
      ['Note','App ka data auto yaha save hota hai. Full state AppState tab me hai, use edit mat karo.']
    ]),
    table('Reminders', ['ID','Date','Time','Reminder','Done'], (state.reminders || []).map(r => [r.id, r.date, r.time, r.text, !!r.done])),
    table('QuickNotes', ['ID','Note','Pinned','CreatedAt'], (state.notes || []).map(n => [n.id, n.text, !!n.pinned, n.createdAt || ''])),
    table('Events', ['ID','Date','Event'], (state.events || []).map(e => [e.id, e.date, e.title])),
    table('CalendarNotes', ['Date','Day','Note'], Object.keys(cal).sort().filter(d => cal[d]).map(d => {
      const p = d.split('-').map(Number);
      const day = new Date(p[0], p[1] - 1, p[2]).toLocaleDateString('en-IN', { weekday: 'long' });
      return [d, day, cal[d]];
    })),
    table('Spanish', ['ID','Spanish','English','PracticedDate'], (state.spanish || []).map(s => [s.id, s.spanish, s.english, s.practicedDate || ''])),
    table('Expenses', ['ID','Expense','Category','Amount','Type','Date'], (state.expenses || []).map(x => [x.id, x.name, x.category || '', x.amount, x.type || 'expense', x.date || ''])),
    table('FocusTasks', ['ID','Date','Task','Done'], (state.focusTasks || []).map(t => [t.id, t.date, t.text, !!t.done])),
    table('Habits', ['ID','Habit','DoneToday'], (state.habits || []).map(h => [h.id, h.name, !!log[h.id]])),
    table('Links', ['ID','Name','URL','Category','Type'], links),
    table('Notepad', ['Notepad'], [[state.notepad || '']]),
    table('Settings', ['Key','Value'], [
      ['budget', state.budget || 0],
      ['savingsGoal', state.savingsGoal || 0],
      ['name', st.name || ''],
      ['accent', st.accent || ''],
      ['density', st.density || ''],
      ['updatedAt', state.updatedAt || 0],
      ['practiceDates', (state.practiceDates || []).join(', ')]
    ])
  ];
}
async function saveState(state) {
  await ensureTabs();
  const json = JSON.stringify(state);
  const chunks = [];
  for (let i = 0; i < json.length; i += 40000) chunks.push([json.slice(i, i + 40000)]);
  const clearRanges = TABS.map(t => t + '!A1:Z1000');
  await sheets('/values:batchClear', { method: 'POST', body: JSON.stringify({ ranges: clearRanges }) });
  const data = [{ range: 'AppState!A1', values: [[String(state.updatedAt || Date.now())]].concat(chunks) }].concat(mirrorData(state));
  await sheets('/values:batchUpdate', { method: 'POST', body: JSON.stringify({ valueInputOption: 'RAW', data }) });
  return { ok: true, updatedAt: state.updatedAt || 0, savedAt: new Date().toISOString() };
}
module.exports = async (req, res) => {
  if (req.method === 'OPTIONS') { cors(res); return res.status(204).end(); }
  try {
    if (!APP_PASSKEY) return send(res, 500, { ok: false, error: 'APP_PASSKEY env var missing hai' });
    const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {});
    const passkey = req.headers['x-app-passkey'] || body.token || (req.query && req.query.token);
    if (passkey !== APP_PASSKEY) return send(res, 401, { ok: false, error: 'Passkey galat hai' });
    if (req.method === 'GET') return send(res, 200, await loadState());
    if (req.method === 'POST') {
      if (!body.state) return send(res, 400, { ok: false, error: 'State missing hai' });
      return send(res, 200, await saveState(body.state));
    }
    return send(res, 405, { ok: false, error: 'Method not allowed' });
  } catch (err) {
    return send(res, 500, { ok: false, error: String(err && err.message ? err.message : err) });
  }
};
