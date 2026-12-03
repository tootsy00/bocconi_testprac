'use strict';

// Official format of the Bocconi Online Test (bachelor programmes), admissions 2026/27–2027/28, per unibocconi.it.
const SECTIONS = {
  math: { name: 'Mathematics', n: 24 },
  reading: { name: 'Reading comprehension', n: 11 },
  numerical: { name: 'Numerical reasoning', n: 6 },
  critical: { name: 'Critical thinking', n: 9 },
};
const FULL = 50, SEC_PER_Q = 90, MIN_SCORE = 17, PER_SCREEN = 3, BATCH = 8;
const MODELS = { 'z-ai/glm-5.3': 'GLM 5.3', 'moonshotai/kimi-k3': 'Kimi K3' };
const DEFAULT_MODEL = 'z-ai/glm-5.3';
const L = 'ABCDE';

const TEST_FACTS = `Bocconi Online Test (bachelor admission), official format: 50 multiple-choice questions in 75 minutes (90 s per question on average), mixed by topic and difficulty: Mathematics 24, Reading comprehension 11 (economics passages, several questions each), Numerical reasoning 6 (tables/charts, simple arithmetic), Critical thinking 9 (data propositions with statements I/II/III, and True/False/Cannot-be-determined items). Questions appear 3 per screen; after clicking "Next" you can NEVER return to earlier screens (no flagging, no review). On a previous attempt this student finished with 30 minutes left but had 7 questions skipped "for later" that they could not go back to. Scoring: +1 correct, 0 blank, -0.2 wrong (-0.33 on 3-option critical-thinking items). A blind guess is worth +0.04 on 5-option items and +0.11 on 3-option items, so blanks are almost never right. Below 17/50 (penalties included) an applicant is not considered; there is no published cut-off. No calculator; pen and 2 blank A4 sheets.`;

const COACH_RULES = `You are "Coach", a sharp, honest, encouraging trainer preparing a student for the Bocconi Online Test, which they take TODAY, within hours. Be concise and practical: short paragraphs or bullets, concrete numbers, no fluff. Plain text and Unicode math only (no LaTeX).
${TEST_FACTS}
When judging readiness, base it on the student data below: cite accuracy, pace and the trend across sessions, and compare with real-test conditions (full length, 90 s per question, no going back).
If a targeted practice set would clearly help, end your reply with ONE line exactly like:
[[DRILL section=math topic="Conditional probability" count=8]]
(section is one of math, reading, numerical, critical; count 5-12). The app turns that line into a button that generates the set.`;

const GEN_RULES = `You write original practice questions for the Bocconi Online Test. ${TEST_FACTS}
Rules:
- Match the real test's style and difficulty ("SAT-oriented"). Each question must be solvable by hand in about 90 seconds; choose numbers that keep the arithmetic easy (no calculator).
- Every question has exactly 5 options and exactly one correct answer, except critical-thinking items asking whether a statement is true, false or cannot be determined, which have exactly the 3 options "True", "False", "Cannot be determined".
- Distractors must be plausible results of typical mistakes. Never use "all/none of the above" or options that refer to other options.
- Plain text only: Unicode math (x², √, π, ≤, ≥, ≠, ·, ½, ⁻¹), no LaTeX, no Markdown. Tables: one row per line, cells separated by " | ", header row first.
- "answer" must be copied exactly from "options".
- "explanation": 1-4 sentences giving the fastest correct method and the trap to avoid. Never mention option letters (the app shuffles options).
- Solve every question yourself before finalising it. If it is ambiguous or has more than one defensible answer, fix it.
Output ONLY a JSON object: {"questions":[{"topic":"...","difficulty":2,"group":"","passage":"","question":"...","options":["..."],"answer":"...","explanation":"..."}]} (difficulty 1 = easy, 2 = medium, 3 = hard).`;

const GUIDE = {
  math: 'Mathematics. Spread questions over the official syllabus: algebra (polynomials, powers, radicals, first/second-degree equations and inequalities, systems, absolute values); functions (domain, inverse, composition, graphs of powers, exponentials, logarithms, absolute value); plane geometry (triangle, circle, square, trapezoid, rhombus); analytic geometry (distance, lines, slope, parallel/perpendicular lines, parabola, circle, line-curve intersections); trigonometry (identities, sin/cos/tan, right triangles); sets (union, intersection, complement, cartesian product); logarithms and exponentials; discrete maths (permutations, combinations, counting rules); numbers (ordering of reals, percentages, unit conversions); probability (union, intersection, conditional, total probability, Bayes); statistics (frequencies from tables, mean/median/mode, variance, standard deviation); short word problems. "passage" is empty. Use topic values such as: Algebra, Functions, Plane geometry, Analytic geometry, Trigonometry, Sets, Logarithms & exponentials, Combinatorics, Numbers & percentages, Probability, Statistics, Problem solving.',
  reading: 'Reading comprehension. Write passages of 180-280 words on economic or business topics (GDP, inflation, interest rates, deficits, trade, labour markets, firms, finance, behavioural economics) in the style of a quality newspaper or textbook, usually containing figures or percentages that must be interpreted. Each passage is followed by 2-4 questions: explicit information, inference, main idea or author\'s purpose, meaning in context, and interpretation of or simple calculations with the figures in the text. Repeat the full passage text in "passage" for EVERY question of that passage and give those questions the same "group" (e.g. "P1"). Use topic values: Explicit information, Inference, Main idea, Vocabulary in context, Data in text.',
  numerical: 'Numerical reasoning. No advanced maths: the challenge is reading a small table or chart correctly, picking out the relevant data and doing simple calculations (percent change, percentage points vs percent, ratios, averages, totals, rates, unit costs, best-deal comparisons). Put the data in "passage" as a table (" | " separated, one row per line, header row first) or a short description of a chart with its values, and include some superfluous data. Use topic values: Tables, Charts, Percentages, Rates & ratios, Best option.',
  critical: 'Critical thinking. Two item types, about half each. (1) Data propositions: a short set of facts, rules or data in "passage"; the question lists statements I, II, III and asks which must be true (or false) based only on the data, with 5 options such as "I only", "II only", "I and III only", "II and III only", "I, II and III"; or a short deductive puzzle (orderings, schedules, seating) with 5 options. (2) True / False / Cannot be determined: an argumentative passage of 60-120 words in "passage" that mixes facts and opinions; "question" gives one statement (Statement: "...") and asks whether, based only on the passage, it is true, false or cannot be determined; exactly 3 options "True", "False", "Cannot be determined". Vary which of the three is correct and include tempting traps (correlation vs causation, some vs all, unstated assumptions, necessary vs sufficient conditions). Use topic values: Data propositions, Deduction, True/False/Cannot say.',
};

let db = { bank: [], sets: [], attempts: [], sessions: [], notes: [], flagged: [], insight: null };
let V = 'dashboard'; // current view
let S = null; // running practice or exam
let last = null; // last finished session: { rec, attempts, opts }
let timer = null;
const actions = [];
const busy = {};

const $ = sel => document.querySelector(sel);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const on = fn => `run(${actions.push(fn) - 1})`;
const run = i => actions[i]();
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const pct = (a, b) => (b ? Math.round((100 * a) / b) : 0);
const fmt = s => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
const when = t => new Date(t).toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
const clock = () => new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
const shuffle = a => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const qHtml = s => esc(s).replace(/\n/g, '<br>');
// Keep only the key itself when extra text gets pasted with it ("Bearer …", quotes, OPENROUTER_API_KEY=…, spaces).
const cleanKey = raw => { const s = String(raw).replace(/\s+/g, ''); return (s.match(/sk-or-[\w-]+/) || [s])[0]; };
const getKey = () => cleanKey(localStorage.getItem('orKey') || '');
const getModel = () => localStorage.getItem('orModel') || DEFAULT_MODEL;
const modelName = m => MODELS[m] || m;
const secOptions = () => Object.entries(SECTIONS).map(([k, s]) => `<option value="${k}">${s.name}</option>`).join('');
const kpi = (label, value, sub = '') => `<div class="card"><div class="muted">${label}</div><div class="kpi">${value}</div><div class="muted">${sub}</div></div>`;

function toast(msg) {
  const t = $('#toast');
  t.textContent = msg;
  t.hidden = false;
  clearTimeout(toast.h);
  toast.h = setTimeout(() => (t.hidden = true), 4000);
}
function status(html) {
  $('#status').innerHTML = html || '';
  $('#status').hidden = !html;
}
function startTicker(fn) { stopTimer(); timer = setInterval(fn, 250); }
function stopTimer() { clearInterval(timer); timer = null; }

// ---------- AI (OpenRouter via the local server)

async function ai(messages, { effort = 'low', json = false, onText } = {}) {
  if (!getKey()) throw new Error('Add your OpenRouter API key in Settings first.');
  const res = await fetch('/api/ai', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${getKey()}` },
    body: JSON.stringify({ model: getModel(), messages, stream: true, reasoning: { effort, exclude: true }, ...(json ? { response_format: { type: 'json_object' } } : {}) }),
  });
  if (!res.ok) {
    const t = await res.text();
    let msg = t;
    try { msg = JSON.parse(t).error.message; } catch {}
    throw new Error(`OpenRouter error ${res.status}: ${String(msg).slice(0, 300).replace(/\.$/, '')}${res.status === 401 ? '. Check the key in Settings: it should be the full key starting with sk-or-v1-, and it must not be deleted or disabled on openrouter.ai/keys.' : ''}`);
  }
  const reader = res.body.getReader(), dec = new TextDecoder();
  let buf = '', out = '';
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buf += dec.decode(value, { stream: true });
    const lines = buf.split('\n');
    buf = lines.pop();
    for (const line of lines) {
      const data = line.startsWith('data:') ? line.slice(5).trim() : '';
      if (!data || data === '[DONE]') continue;
      let j;
      try { j = JSON.parse(data); } catch { continue; }
      if (j.error) throw new Error(`OpenRouter: ${j.error.message || 'stream error'}`);
      const d = j.choices?.[0]?.delta?.content;
      if (d) { out += d; onText?.(out); }
    }
  }
  if (!out) throw new Error('The model returned an empty reply. Try again, or pick another model in Settings.');
  return out;
}

// ---------- persistence (data/db.json on the local server)

async function load() {
  try { Object.assign(db, await (await fetch('/api/db')).json()); } catch { toast('Could not load saved progress.'); }
}
let saving = Promise.resolve();
function save() {
  const body = JSON.stringify(db);
  saving = saving
    .then(() => fetch('/api/db', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body }))
    .then(r => { if (!r.ok) throw new Error(); })
    .catch(() => toast('Could not save progress. Is the server still running?'));
}

// ---------- questions and stats

const allQ = () => SEED.concat(db.bank);
const byId = id => allQ().find(q => q.id === id);
const usableQ = () => allQ().filter(q => !db.flagged.includes(q.id));
const goodAttempts = () => db.attempts.filter(a => !db.flagged.includes(a.qid));
const penalty = q => (q.opts.length === 3 ? 0.33 : 0.2);
const setName = id => db.sets.find(s => s.id === id)?.name || 'AI set';
const qText = q => `${q.passage ? `Passage/data:\n${q.passage}\n` : ''}Question: ${q.q}\nOptions:\n${q.opts.map((o, i) => `${L[i]}) ${o}`).join('\n')}`;

function mkAttempt(q, pick, ms, mode, sid) {
  const result = pick == null ? 'blank' : pick === q.ans ? 'correct' : 'wrong';
  return { qid: q.id, sec: q.sec, topic: q.topic, result, pick, ms: Math.round(ms), pts: result === 'correct' ? 1 : result === 'wrong' ? -penalty(q) : 0, mode, sid, at: Date.now() };
}

function summarize(list) {
  const blank = () => ({ n: 0, c: 0, w: 0, b: 0, pts: 0, ms: 0, tn: 0 });
  const s = blank();
  s.sec = {};
  for (const a of list) {
    for (const o of [s, (s.sec[a.sec] ??= blank())]) {
      o.n++;
      o[a.result === 'correct' ? 'c' : a.result === 'wrong' ? 'w' : 'b']++;
      o.pts += a.pts;
      if (a.ms > 0) { o.ms += a.ms; o.tn++; }
    }
  }
  return s;
}
const avgSec = s => (s.tn ? Math.round(s.ms / s.tn / 1000) : 0);

function topicStats() {
  const t = {};
  for (const a of goodAttempts()) {
    const x = (t[`${a.sec}|${a.topic}`] ??= { sec: a.sec, topic: a.topic, n: 0, c: 0, ms: 0, tn: 0 });
    x.n++;
    if (a.result === 'correct') x.c++;
    if (a.ms > 0) { x.ms += a.ms; x.tn++; }
  }
  return Object.values(t).map(x => ({ ...x, acc: x.c / x.n })).sort((a, b) => a.acc - b.acc || b.n - a.n);
}
const weakTopics = () => topicStats().filter(t => t.n >= 2 && t.acc < 0.8).slice(0, 3);

// Full-test prediction: recent points per question in each section, weighted by the real section sizes,
// scaled down if the student's pace would not reach all 50 questions in 75 minutes.
function predict() {
  const att = goodAttempts();
  if (att.length < 10) return null;
  const overall = summarize(att.slice(-80));
  let score = 0;
  for (const [k, sec] of Object.entries(SECTIONS)) {
    const r = summarize(att.filter(a => a.sec === k).slice(-30));
    score += sec.n * (r.n >= 3 ? r.pts / r.n : overall.pts / overall.n);
  }
  const t = overall.tn ? overall.ms / overall.tn / 1000 : SEC_PER_Q;
  const reach = Math.min(1, SEC_PER_Q / t);
  return { score: Math.max(0, score * reach), reach };
}

const sessionLine = s => `${when(s.at)} ${s.mode} "${s.label}": ${s.c}/${s.n} right, ${s.w} wrong, ${s.b} blank, ${s.pts.toFixed(2)} pts (= ${((s.pts * FULL) / s.n).toFixed(1)}/50 equivalent), avg ${s.avg}s per question`;

function perfText() {
  const att = goodAttempts();
  if (!att.length) return 'No practice data yet.';
  const all = summarize(att), out = [];
  out.push(`Overall: ${all.n} questions in ${db.sessions.length} sessions; ${pct(all.c, all.n)}% right, ${pct(all.w, all.n)}% wrong, ${pct(all.b, all.n)}% blank or timed out; avg ${avgSec(all)}s per question (real pace 90s).`);
  for (const [k, sec] of Object.entries(SECTIONS)) {
    const a = att.filter(x => x.sec === k);
    if (!a.length) { out.push(`${sec.name}: no data yet.`); continue; }
    const t = summarize(a), r = summarize(a.slice(-15));
    out.push(`${sec.name} (${sec.n} on the real test): ${pct(t.c, t.n)}% of ${t.n} all-time, ${pct(r.c, r.n)}% of the last ${r.n}; avg ${avgSec(t)}s.`);
  }
  const weak = topicStats().filter(t => t.n >= 2).slice(0, 6);
  if (weak.length) out.push(`Weakest topics: ${weak.map(t => `${t.topic} [${SECTIONS[t.sec].name}] ${t.c}/${t.n}`).join('; ')}.`);
  const wrong = att.filter(a => a.result === 'wrong').slice(-5).map(a => byId(a.qid)).filter(Boolean);
  if (wrong.length) out.push(`Most recent mistakes: ${wrong.map(q => `[${q.topic}] ${q.q.slice(0, 110)}`).join(' | ')}`);
  if (db.sessions.length) out.push(`Sessions, oldest to newest:\n${db.sessions.slice(-8).map(sessionLine).join('\n')}`);
  const p = predict();
  if (p) out.push(`App's statistical prediction for the real test right now: ${p.score.toFixed(1)}/50${p.reach < 1 ? ` (pace-limited: would only reach about ${Math.round(FULL * p.reach)} questions)` : ''}.`);
  if (db.notes.length) out.push(`Your notes from earlier debriefs:\n${db.notes.slice(-6).map(n => `- ${when(n.at)}: ${n.text}`).join('\n')}`);
  return out.join('\n');
}

function recordSession(mode, label, attempts, started, extra = {}) {
  const s = summarize(attempts);
  const rec = { id: attempts[0].sid, mode, label, at: started, end: Date.now(), n: s.n, c: s.c, w: s.w, b: s.b, pts: +s.pts.toFixed(2), avg: avgSec(s), ...extra };
  db.sessions.push(rec);
  save();
  return rec;
}

function flag(id) {
  if (!db.flagged.includes(id)) db.flagged.push(id);
  save();
  toast('Reported. The question is removed from your bank and stats.');
}

// ---------- picking questions

function allocate(n) {
  const keys = Object.keys(SECTIONS), raw = keys.map(k => (n * SECTIONS[k].n) / FULL);
  const out = Object.fromEntries(keys.map((k, i) => [k, Math.floor(raw[i])]));
  const left = n - Object.values(out).reduce((a, b) => a + b, 0);
  keys.map((k, i) => [k, raw[i] % 1]).sort((a, b) => b[1] - a[1]).slice(0, left).forEach(([k]) => out[k]++);
  return out;
}
// Unseen questions first, then ones last answered wrong/blank, then ones last answered right.
function prioritize(pool) {
  const lastResult = {};
  for (const a of db.attempts) lastResult[a.qid] = a.result;
  const rank = q => (!(q.id in lastResult) ? 0 : lastResult[q.id] === 'correct' ? 2 : 1);
  return shuffle([...pool]).sort((a, b) => rank(a) - rank(b));
}
// Take whole reading passages where possible instead of one question from many passages.
function takeFamilies(sorted, m) {
  const out = [];
  for (const q of sorted) {
    if (out.length >= m) break;
    if (!out.includes(q)) out.push(...(q.group ? sorted.filter(x => x.group === q.group) : [q]).slice(0, m - out.length));
  }
  return out;
}
function keepPassagesTogether(qs) {
  const out = [];
  for (const q of qs) if (!out.includes(q)) out.push(...(q.group ? qs.filter(x => x.group === q.group) : [q]));
  return out;
}
function pick({ n, sec = 'mix', topic = '', setId = '' }) {
  let pool = usableQ();
  if (setId) pool = pool.filter(q => q.set === setId);
  if (topic) pool = pool.filter(q => q.topic === topic);
  if (sec === 'weak') {
    const weak = weakTopics().map(t => t.topic);
    if (weak.length) { pool = pool.filter(q => weak.includes(q.topic)); sec = 'any'; }
    else { toast('No weak spots identified yet, so using the realistic mix.'); sec = 'mix'; }
  }
  let chosen;
  if (sec === 'mix') {
    chosen = Object.entries(allocate(n)).flatMap(([k, m]) => takeFamilies(prioritize(pool.filter(q => q.sec === k)), m));
    chosen.push(...takeFamilies(prioritize(pool.filter(q => !chosen.includes(q))), n - chosen.length));
  } else {
    chosen = takeFamilies(prioritize(sec === 'any' ? pool : pool.filter(q => q.sec === sec)), n);
  }
  return keepPassagesTogether(shuffle(chosen));
}

// ---------- rendering

const VIEWS = {}, AFTER = {};

function render() {
  const exam = S?.mode === 'exam' && !S.done;
  $('#view').innerHTML = VIEWS[V]();
  document.querySelectorAll('#nav button').forEach(b => b.classList.toggle('active', b.dataset.v === V));
  document.body.classList.toggle('exam-live', exam);
  if (exam) $('#coach').hidden = true;
  $('#ai-status').textContent = getKey() ? `AI: ${modelName(getModel())}` : 'AI off: add API key';
  if (!$('#coach').hidden) Coach.render();
  AFTER[V]?.();
}

function go(v) {
  if (S?.mode === 'exam' && !S.done) return;
  endPractice(true);
  stopTimer();
  S = null;
  V = v;
  render();
  scrollTo(0, 0);
}

function pill(btn) { btn.parentNode.querySelectorAll('button').forEach(b => b.classList.toggle('on', b === btn)); }
const pillValue = id => parseInt($(`#${id} .on`).textContent, 10);

function passageHtml(text) {
  if (!text) return '';
  let html = '', rows = [];
  const flush = () => {
    if (rows.length) html += `<table>${rows.map((r, i) => `<tr>${r.map(c => (i ? `<td>${esc(c)}</td>` : `<th>${esc(c)}</th>`)).join('')}</tr>`).join('')}</table>`;
    rows = [];
  };
  for (const line of text.split('\n')) {
    if (line.includes('|')) {
      if (!/^[\s|:-]+$/.test(line)) rows.push(line.replace(/^\s*\||\|\s*$/g, '').split('|').map(c => c.trim()));
      continue;
    }
    flush();
    if (line.trim()) html += `<p>${esc(line)}</p>`;
  }
  flush();
  return `<div class="passage">${html}</div>`;
}

const drillRe = /\[\[DRILL([^\]]*)\]\]/g;
function parseDrill(args) {
  const get = k => { const m = args.match(new RegExp(`${k}\\s*=\\s*(?:"([^"]*)"|(\\S+))`)); return m ? m[1] ?? m[2] : ''; };
  const sec = get('section');
  if (!SECTIONS[sec]) return null;
  return { sec, topic: get('topic'), count: Math.min(12, Math.max(3, parseInt(get('count'), 10) || 8)) };
}
function aiHtml(text) {
  const found = [];
  const body = text.replace(drillRe, (_, args) => { found.push(args); return ''; }).replace(/\[\[[^\]]*$/, '').replace(/^MEMORY:.*$/gm, '').trim();
  let html = esc(body).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/^#{1,4}\s*(.+)$/gm, '<b>$1</b>').replace(/\n/g, '<br>');
  for (const args of found) {
    const d = parseDrill(args);
    if (d) html += `<div class="drill"><button class="small red" onclick="${on(() => drillTopic(d.sec, d.topic, d.count))}">Generate drill: ${esc(SECTIONS[d.sec].name)}${d.topic ? ` – ${esc(d.topic)}` : ''} (${d.count} q)</button></div>`;
  }
  return html;
}
function remember(text) {
  const m = text.match(/^MEMORY:\s*(.+)$/m);
  if (!m) return;
  db.notes.push({ at: Date.now(), text: m[1].trim().slice(0, 400) });
  db.notes = db.notes.slice(-30);
  save();
}

// ---------- dashboard

VIEWS.dashboard = () => {
  const att = goodAttempts(), all = summarize(att), p = predict();
  return `
  ${getKey() ? '' : `<div class="banner">The AI coach and question generator are off. <button class="small" onclick="go('settings')">Add your OpenRouter API key</button> The built-in question bank works without it.</div>`}
  <div class="row between"><h1>Dashboard</h1><div class="row"><button class="red" onclick="go('practice')">Practice</button><button onclick="go('exam')">Timed exam</button></div></div>
  <div class="grid">
    ${kpi('Predicted real-test score', `<span class="${p ? (p.score >= MIN_SCORE ? 'ok' : 'bad') : ''}">${p ? p.score.toFixed(1) : '–'}</span><small> / 50</small>`, p ? (p.reach < 1 ? `pace-limited: you'd reach about ${Math.round(FULL * p.reach)} of 50` : 'penalties included · minimum 17') : 'answer 10+ questions first')}
    ${kpi('Questions answered', all.n, `${db.sessions.length} sessions`)}
    ${kpi('Accuracy', `${pct(all.c, all.n)}%`, `${all.w} wrong · ${all.b} blank`)}
    ${kpi('Avg time per question', `<span class="${avgSec(all) > SEC_PER_Q ? 'bad' : ''}">${avgSec(all)}s</span>`, 'real pace: 90 s')}
  </div>
  <div class="card"><div class="row between"><h2>Coach insight</h2><button class="small ghost" onclick="insight(true)">Refresh</button></div><div id="insight" class="ai"></div></div>
  <div class="card"><h2>By section</h2>${sectionStats(att)}</div>
  <div class="card"><h2>Topics, weakest first</h2>${topicTable()}</div>
  <div class="card"><h2>Progress</h2>${chart()}${sessionTable()}</div>`;
};
AFTER.dashboard = () => insight(false);

function sectionStats(att) {
  return `<table><tr><th>Section</th><th>Real test</th><th>Answered</th><th>Accuracy</th><th>Last 15</th><th>Avg time</th><th>Expected points</th></tr>${Object.entries(SECTIONS).map(([k, sec]) => {
    const a = att.filter(x => x.sec === k), t = summarize(a), r = summarize(a.slice(-15));
    return `<tr><td>${sec.name}</td><td>${sec.n} q</td><td>${t.n}</td><td>${t.n ? `${pct(t.c, t.n)}%<div class="bar"><i style="width:${pct(t.c, t.n)}%"></i></div>` : '–'}</td><td>${r.n ? `${pct(r.c, r.n)}%` : '–'}</td><td>${t.tn ? `${avgSec(t)}s` : '–'}</td><td>${t.n ? `${((sec.n * t.pts) / t.n).toFixed(1)} / ${sec.n}` : '–'}</td></tr>`;
  }).join('')}</table>`;
}

function topicTable() {
  const ts = topicStats();
  if (!ts.length) return '<p class="muted">No data yet. Do a practice session.</p>';
  return `<table><tr><th>Topic</th><th>Section</th><th>Right</th><th>Accuracy</th><th>Avg time</th><th></th></tr>${ts.slice(0, 12).map(t => `<tr><td>${esc(t.topic)}</td><td>${SECTIONS[t.sec].name}</td><td>${t.c}/${t.n}</td><td>${pct(t.c, t.n)}%</td><td>${t.tn ? `${Math.round(t.ms / t.tn / 1000)}s` : '–'}</td><td><div class="row"><button class="small ghost" onclick="${on(() => startPractice({ n: 10, sec: 'any', topic: t.topic, label: t.topic }))}">Practice</button><button class="small" onclick="${on(() => drillTopic(t.sec, t.topic))}">AI drill</button></div></td></tr>`).join('')}</table>`;
}

function chart() {
  const ss = db.sessions.slice(-30);
  if (ss.length < 2) return '<p class="muted">Your score trend appears after two sessions.</p>';
  const W = 640, H = 170, x = i => 34 + (i * (W - 44)) / (ss.length - 1), y = v => H - 18 - (Math.max(0, Math.min(50, v)) / 50) * (H - 30);
  const pts = ss.map((s, i) => [x(i), y((s.pts * FULL) / s.n), s]);
  return `<svg class="chart" viewBox="0 0 ${W} ${H}">
    ${[0, 10, 17, 30, 40, 50].map(v => `<line x1="34" x2="${W - 10}" y1="${y(v)}" y2="${y(v)}" stroke="${v === MIN_SCORE ? '#cf222e' : '#e2e5ea'}" ${v === MIN_SCORE ? 'stroke-dasharray="5 4"' : ''}/><text x="4" y="${y(v) + 4}" font-size="11" fill="#6b7380">${v}</text>`).join('')}
    <polyline fill="none" stroke="#2563eb" stroke-width="2" points="${pts.map(p => `${p[0]},${p[1]}`).join(' ')}"/>
    ${pts.map(([px, py, s]) => `<circle cx="${px}" cy="${py}" r="4.5" fill="${s.mode === 'exam' ? '#c8102e' : '#2563eb'}"><title>${esc(s.label)}: ${((s.pts * FULL) / s.n).toFixed(1)}/50</title></circle>`).join('')}
  </svg><p class="muted">Full-test equivalent score per session (blue = practice, red = exam, dashed = 17 minimum).</p>`;
}

function sessionTable() {
  if (!db.sessions.length) return '';
  return `<table><tr><th>When</th><th>Mode</th><th>Session</th><th>Right / wrong / blank</th><th>Score</th><th>Out of 50</th><th>Avg time</th></tr>${[...db.sessions].reverse().slice(0, 12).map(s => `<tr><td>${when(s.at)}</td><td>${s.mode}</td><td>${esc(s.label)}</td><td>${s.c} / ${s.w} / ${s.b}</td><td>${s.pts.toFixed(2)} / ${s.n}</td><td><b>${((s.pts * FULL) / s.n).toFixed(1)}</b></td><td>${s.avg}s</td></tr>`).join('')}</table>`;
}

async function insight(force) {
  const el = () => $('#insight');
  if (!el()) return;
  if (!getKey()) { el().innerHTML = '<p class="muted">Add your OpenRouter API key in Settings for live coach insights.</p>'; return; }
  if (!db.sessions.length) { el().innerHTML = '<p class="muted">Finish a practice session or exam and the coach will analyse it here.</p>'; return; }
  if (busy.insight) { el().innerHTML = '<span class="thinking">Coach is looking at your stats…</span>'; return; }
  if (!force && db.insight?.n === db.sessions.length) { el().innerHTML = `${aiHtml(db.insight.text)}<p class="muted">Updated ${when(db.insight.at)}</p>`; return; }
  busy.insight = true;
  el().innerHTML = '<span class="thinking">Coach is looking at your stats…</span>';
  try {
    const text = await ai([
      { role: 'system', content: `${COACH_RULES}\n\nSTUDENT DATA:\n${perfText()}` },
      { role: 'user', content: 'Live dashboard insight, max 130 words: (1) readiness verdict for the real test today with a predicted score range out of 50, (2) the trend across my sessions, (3) my top 2 priorities right now, (4) whether my next step should be a targeted drill or a full timed exam. Add a DRILL line if a drill is the right next step.' },
    ], { onText: t => { if (el()) el().innerHTML = aiHtml(t); } });
    db.insight = { at: Date.now(), n: db.sessions.length, text };
    save();
    if (el()) el().innerHTML = `${aiHtml(text)}<p class="muted">Updated ${when(db.insight.at)}</p>`;
  } catch (e) {
    if (el()) el().innerHTML = `<p class="bad">${esc(e.message)}</p>`;
  }
  busy.insight = false;
}

// ---------- practice mode

VIEWS.practice = () => {
  const topics = [...new Set(usableQ().map(q => q.topic))].sort();
  return `<h1>Practice mode</h1>
  <div class="card">
    <p>Rapid fire: one question at a time with <b>90 seconds each</b> (the real pace: 75 minutes for 50 questions). You see right or wrong immediately, with the explanation. Open the <b>Coach</b> any time for a hint or an explanation. Keys: A–E or 1–5 to answer, Enter for the next question.</p>
    <div class="row">
      <div><label>Focus</label><select id="p-sec"><option value="mix">Realistic mix (24/11/6/9 weighting)</option><option value="weak">My weak spots</option>${secOptions()}</select></div>
      <div><label>Topic (optional)</label><select id="p-topic"><option value="">Any topic</option>${topics.map(t => `<option>${esc(t)}</option>`).join('')}</select></div>
      <div><label>Source</label><select id="p-src"><option value="">All questions (${usableQ().length})</option>${db.sets.map(s => `<option value="${s.id}">AI set: ${esc(s.name)}</option>`).join('')}</select></div>
    </div>
    <label>Questions</label>
    <div class="pills" id="p-n">${[5, 10, 15, 20, 30].map(n => `<button class="${n === 10 ? 'on' : ''}" onclick="pill(this)">${n}</button>`).join('')}</div>
    <p style="margin-top:16px"><button class="red" onclick="startPracticeFromForm()">Start practice</button></p>
  </div>`;
};

function startPracticeFromForm() {
  const topic = $('#p-topic').value;
  startPractice({ n: pillValue('p-n'), sec: topic ? 'any' : $('#p-sec').value, topic, setId: $('#p-src').value });
}
function practiceLabel({ sec, topic, setId }) {
  return setId ? setName(setId) : topic || (sec === 'mix' ? 'Realistic mix' : sec === 'weak' ? 'Weak spots' : SECTIONS[sec]?.name || 'Practice');
}
function startPractice(opts) {
  if (S?.mode === 'exam' && !S.done) return toast('Finish your exam first.');
  endPractice(true);
  const qs = pick(opts);
  if (!qs.length) return toast('No questions match. Try another filter or generate a set.');
  if (qs.length < opts.n) toast(`Only ${qs.length} matching questions available.`);
  S = { mode: 'practice', id: uid(), label: opts.label || practiceLabel(opts), opts, qs, i: 0, attempts: [], started: Date.now() };
  V = 'pq';
  showQuestion();
}
function showQuestion() {
  S.q = S.qs[S.i];
  S.answer = null;
  S.qStart = Date.now();
  render();
  scrollTo(0, 0);
  startTicker(practiceTick);
}
function practiceTick() {
  if (!S || S.mode !== 'practice' || S.done || S.answer) return;
  const left = SEC_PER_Q - (Date.now() - S.qStart) / 1000;
  const t = $('#qtime'), b = $('#qbar');
  if (t) { t.textContent = fmt(Math.max(0, Math.ceil(left))); t.className = `timer ${left < 15 ? 'bad' : left < 30 ? 'warn' : ''}`; }
  if (b) b.style.width = `${Math.max(0, (left / SEC_PER_Q) * 100)}%`;
  if (left <= 0) answer(null);
}
AFTER.pq = practiceTick;

function answer(pick) {
  if (!S || S.mode !== 'practice' || S.done || S.answer) return;
  const a = mkAttempt(S.q, pick, Math.min(Date.now() - S.qStart, SEC_PER_Q * 1000), 'practice', S.id);
  S.answer = a;
  S.attempts.push(a);
  db.attempts.push(a);
  save();
  stopTimer();
  render();
}
function nextQuestion() {
  if (!S || S.mode !== 'practice' || !S.answer) return;
  if (++S.i < S.qs.length) showQuestion();
  else endPractice(false);
}
function endPractice(silent) {
  if (!S || S.mode !== 'practice' || S.done) return;
  S.done = true;
  stopTimer();
  if (S.attempts.length) last = { rec: recordSession('practice', S.label, S.attempts, S.started), attempts: S.attempts, opts: S.opts };
  if (silent) return;
  V = S.attempts.length ? 'psum' : 'practice';
  S = null;
  render();
  scrollTo(0, 0);
}

VIEWS.pq = () => {
  const q = S.q, a = S.answer;
  return `<div class="split"><div class="card">
    <div class="qmeta"><div><span class="tag">${SECTIONS[q.sec].name}</span><span class="tag">${esc(q.topic)}</span>${q.src === 'ai' ? '<span class="tag">AI</span>' : ''}<span class="muted">Question ${S.i + 1} of ${S.qs.length}</span></div><div class="timer" id="qtime">${a ? `${Math.round(a.ms / 1000)}s` : ''}</div></div>
    <div class="tbar"><i id="qbar" style="width:${a ? 0 : 100}%"></i></div>
    ${passageHtml(q.passage)}
    <div class="qtext">${qHtml(q.q)}</div>
    <div class="opts">${q.opts.map((o, k) => `<button class="opt${a ? (k === q.ans ? ' right' : k === a.pick ? ' wrong' : '') : ''}" ${a ? 'disabled' : ''} onclick="answer(${k})"><b>${L[k]}</b><span>${esc(o)}</span></button>`).join('')}</div>
    ${a ? feedbackHtml(q, a) : `<div class="row between" style="margin-top:12px"><span class="muted">${q.opts.length === 3 ? 'Wrong costs −0.33, a blind guess is still worth +0.11.' : 'Wrong costs −0.2, a blind guess is still worth +0.04.'}</span><button class="ghost small" onclick="answer(null)">Skip (counts as blank)</button></div>`}
  </div><div>${liveStats()}</div></div>`;
};

function feedbackHtml(q, a) {
  const correct = `<b>${L[q.ans]}</b> ${esc(q.opts[q.ans])}`;
  const verdict = a.result === 'correct' ? '<b class="ok">Correct</b>' : a.result === 'wrong' ? `<b class="bad">Wrong.</b> Correct answer: ${correct}` : `<b class="warn">${a.ms >= SEC_PER_Q * 1000 ? 'Time is up.' : 'Skipped.'}</b> Correct answer: ${correct}`;
  const misses = S.attempts.filter(x => x.topic === q.topic && x.result !== 'correct').length;
  return `<div class="feedback ${a.result === 'correct' ? 'right' : 'wrong'}">
      <div>${verdict} <span class="muted">· ${Math.round(a.ms / 1000)}s · ${a.pts > 0 ? '+1' : a.pts < 0 ? a.pts : '0'} pts</span></div>
      ${q.exp ? `<p>${qHtml(q.exp)}</p>` : ''}
    </div>
    ${a.result !== 'correct' && misses >= 2 ? `<div class="nudge"><b>Coach:</b> that's ${misses} misses on <b>${esc(q.topic)}</b> this session.
      <div class="row" style="margin-top:6px"><button class="small" onclick="${on(() => Coach.ask(`I keep missing ${q.topic} questions. What pattern do you see, and what is the fastest method?`))}">Why do I keep missing these?</button><button class="small red" onclick="${on(() => drillTopic(q.sec, q.topic))}">Generate a ${esc(q.topic)} drill</button></div></div>` : ''}
    <div class="row between" style="margin-top:12px">
      <div class="row"><button class="ghost small" onclick="${on(() => Coach.ask('Explain this question step by step, and the fastest way to solve it under time pressure.'))}">Ask coach to explain</button><button class="link" onclick="${on(() => flag(q.id))}">Report broken question</button></div>
      <button class="red" onclick="nextQuestion()">${S.i + 1 < S.qs.length ? 'Next →' : 'Finish'} (Enter)</button>
    </div>`;
}

function liveStats() {
  const s = summarize(S.attempts);
  const bank = S.attempts.reduce((t, a) => t + (SEC_PER_Q * 1000 - a.ms), 0) / 1000;
  const prev = db.sessions.filter(x => x.mode === 'practice').slice(-3).reverse();
  const row = (k, v, cls = '') => `<div class="stat"><span>${k}</span><b class="${cls}">${v}</b></div>`;
  return `<div class="card"><h2>Live stats</h2>
    ${row('Answered', `${s.n} / ${S.qs.length}`)}
    ${row('Right · wrong · blank', `${s.c} · ${s.w} · ${s.b}`)}
    ${row('Accuracy', `${pct(s.c, s.n)}%`)}
    ${row('Avg time per question', `${avgSec(s)}s`, s.n ? (avgSec(s) > 75 ? 'warn' : 'ok') : '')}
    ${row('Time bank vs 90 s pace', `${bank >= 0 ? '+' : '−'}${fmt(Math.abs(bank))}`, bank >= 0 ? 'ok' : 'bad')}
    ${row('Points (Bocconi marking)', s.pts.toFixed(2))}
    ${row('Full-test equivalent', s.n ? `${((s.pts * FULL) / s.n).toFixed(1)} / 50` : '–')}
    ${Object.entries(s.sec).map(([k, v]) => row(SECTIONS[k].name, `${v.c}/${v.n}`)).join('')}
    <p style="margin-bottom:0"><button class="link" onclick="endPractice(false)">End session now</button></p>
  </div>
  ${prev.length ? `<div class="card"><h2>Previous practice</h2>${prev.map(p => row(`${when(p.at)} · ${esc(p.label)}`, `${pct(p.c, p.n)}% · ${p.avg}s`)).join('')}</div>` : ''}`;
}

VIEWS.psum = () => {
  const { rec, attempts } = last, s = summarize(attempts);
  const bank = attempts.reduce((t, a) => t + (SEC_PER_Q * 1000 - a.ms), 0) / 1000;
  return `<h1>Session done: ${esc(rec.label)}</h1>
  <div class="grid">
    ${kpi('Accuracy', `${pct(s.c, s.n)}%`, `${s.c} right · ${s.w} wrong · ${s.b} blank`)}
    ${kpi('Avg time', `${avgSec(s)}s`, `time bank ${bank >= 0 ? '+' : '−'}${fmt(Math.abs(bank))} vs 90 s pace`)}
    ${kpi('Full-test equivalent', `${((s.pts * FULL) / s.n).toFixed(1)}<small> / 50</small>`, `${s.pts.toFixed(2)} pts with Bocconi marking`)}
  </div>
  ${resultsBySection(attempts)}
  <div class="card"><div class="row between"><h2>Coach debrief</h2><div class="row"><button class="small" onclick="debrief()">Get AI debrief</button><button class="small ghost" onclick="drillMistakes()">Drill my mistakes (AI)</button></div></div>
    <div id="debrief" class="ai">${rec.debrief ? aiHtml(rec.debrief) : '<p class="muted">The coach analyses speed, accuracy and traps in this session and compares it with the real test.</p>'}</div></div>
  ${reviewList(attempts)}
  <p class="row"><button class="red" onclick="${on(() => startPractice(last.opts))}">Another round</button><button class="ghost" onclick="go('practice')">New practice</button><button class="ghost" onclick="go('dashboard')">Dashboard</button></p>`;
};

function resultsBySection(attempts) {
  const s = summarize(attempts);
  return `<div class="card"><h2>By section</h2><table><tr><th>Section</th><th>Questions</th><th>Right</th><th>Wrong</th><th>Blank</th><th>Points</th><th>Avg time</th></tr>${Object.entries(s.sec).map(([k, v]) => `<tr><td>${SECTIONS[k].name}</td><td>${v.n}</td><td class="ok">${v.c}</td><td class="bad">${v.w}</td><td>${v.b}</td><td>${v.pts.toFixed(2)}</td><td>${v.tn ? `${avgSec(v)}s` : '–'}</td></tr>`).join('')}</table></div>`;
}

function reviewList(attempts) {
  const items = attempts.map((a, i) => ({ a, i, q: byId(a.qid) })).filter(x => x.q);
  const one = ({ a, i, q }) => `<div class="review-item">
    <div class="row between"><div><b>Q${i + 1}</b> <span class="tag">${SECTIONS[q.sec].name}</span><span class="tag">${esc(q.topic)}</span> <b class="${a.result === 'correct' ? 'ok' : a.result === 'wrong' ? 'bad' : 'warn'}">${a.result}</b> <span class="muted">${a.mode === 'exam' ? '~' : ''}${Math.round(a.ms / 1000)}s</span></div><button class="link" onclick="${on(() => flag(q.id))}">report broken</button></div>
    <details><summary>${esc(q.q.slice(0, 150))}${q.q.length > 150 ? '…' : ''}</summary>
      ${passageHtml(q.passage)}<div class="qtext">${qHtml(q.q)}</div>
      <p>Your answer: <b>${a.pick == null ? '(blank)' : `${L[a.pick]}) ${esc(q.opts[a.pick])}`}</b><br>Correct: <b class="ok">${L[q.ans]}) ${esc(q.opts[q.ans])}</b></p>
      ${q.exp ? `<p>${qHtml(q.exp)}</p>` : ''}
      <button class="small ghost" onclick="${on(() => Coach.ask(`Explain this question (I ${a.result === 'wrong' ? `answered ${L[a.pick]}, which was wrong` : a.result === 'blank' ? 'left it blank' : 'got it right but want the fastest method'}):\n${qText(q)}\nCorrect answer: ${L[q.ans]}.`))}">Ask coach</button>
    </details></div>`;
  const miss = items.filter(x => x.a.result !== 'correct'), ok = items.filter(x => x.a.result === 'correct');
  return `<div class="card"><h2>Missed (${miss.length})</h2>${miss.map(one).join('') || '<p class="muted">Nothing missed.</p>'}</div>
    <div class="card"><details><summary><b>Correct (${ok.length})</b></summary>${ok.map(one).join('')}</details></div>`;
}

async function debrief() {
  const el = () => $('#debrief');
  if (!el() || busy.debrief) return;
  if (!getKey()) { el().innerHTML = `<p class="muted">Add your OpenRouter API key in <button class="link" onclick="go('settings')">Settings</button> for an AI debrief.</p>`; return; }
  const { rec, attempts } = last;
  const lines = attempts.map((a, i) => {
    const q = byId(a.qid);
    return q ? `${i + 1}. [${SECTIONS[q.sec].name} / ${q.topic}] ${a.result.toUpperCase()}${a.result === 'wrong' ? ` (chose "${q.opts[a.pick]}", correct "${q.opts[q.ans]}")` : ''}, ${Math.round(a.ms / 1000)}s: ${q.q.slice(0, 120)}` : '';
  }).filter(Boolean).join('\n');
  const conditions = rec.mode === 'exam' ? `Used ${fmt(rec.used)} of ${fmt(rec.dur)}${rec.auto ? ' (ran out of time)' : ''}. Exam conditions: 3 per screen, no going back; per-question times are approximate.` : 'Practice conditions: 90 s per question, instant feedback.';
  const prompt = `Debrief the ${rec.mode} session I just finished. ${sessionLine(rec)}. ${conditions}\nPer question:\n${lines}\n\nGive: 1) a one-line verdict with the full-test equivalent score and how it compares with the real test, 2) the 2-3 biggest patterns behind lost points (concepts, traps, pacing, blanks vs guessing), 3) exactly what to do in the next 30 minutes. Under 220 words. Finally, on its own last line, write "MEMORY: " followed by one or two sentences about this student worth remembering for future coaching.`;
  busy.debrief = true;
  el().innerHTML = '<span class="thinking">Coach is analysing your session…</span>';
  try {
    const text = await ai([{ role: 'system', content: `${COACH_RULES}\n\nSTUDENT DATA:\n${perfText()}` }, { role: 'user', content: prompt }], { onText: t => { if (el()) el().innerHTML = aiHtml(t); } });
    rec.debrief = text;
    remember(text);
    save();
  } catch (e) {
    if (el()) el().innerHTML = `<p class="bad">${esc(e.message)}</p>`;
  }
  busy.debrief = false;
}

// ---------- exam mode

VIEWS.exam = () => `<h1>Exam mode</h1>
  <div class="card">
    <p><b>Real conditions:</b> 3 questions per screen, <b>no going back</b> once you click Next, one countdown at 90 s per question, Bocconi marking (+1 / 0 / −0.2, and −0.33 on 3-option items). No feedback and no coach until you submit.</p>
    <label>Number of questions</label>
    <div class="pills" id="e-n">${[10, 20, 30, 40, 50].map(n => `<button class="${n === 20 ? 'on' : ''}" onclick="pill(this)">${n} q · ${n * 1.5} min${n === FULL ? ' (full test)' : ''}</button>`).join('')}</div>
    <label>Source</label>
    <select id="e-src"><option value="">All questions (${usableQ().length})</option>${db.sets.map(s => `<option value="${s.id}">AI set: ${esc(s.name)}</option>`).join('')}</select>
    <p class="muted">The section mix is scaled from the real test (Mathematics 24, Reading 11, Numerical 6, Critical thinking 9) and mixed in order, as in the real test.</p>
    <p><button class="red" onclick="startExam(pillValue('e-n'), $('#e-src').value)">Start exam</button></p>
  </div>
  <div class="card"><h2>Strategy for the real thing</h2><ul>
    <li>Every 3-question screen has a 4:30 budget. Decide on every question before clicking Next, because there is no “later”.</li>
    <li>Blind guesses are worth +0.04 on 5-option questions and +0.11 on True/False/Cannot-be-determined. Rule out one option and answering is clearly worth it.</li>
    <li>Minimum to be considered: 17/50 including penalties. No calculator: you get a pen and two blank A4 sheets.</li>
  </ul></div>`;

function startExam(n, setId = '') {
  if (S?.mode === 'exam' && !S.done) return;
  endPractice(true);
  const qs = pick({ n, sec: 'mix', setId });
  if (!qs.length) return toast('No questions available. Generate a set first.');
  if (qs.length < n) toast(`Only ${qs.length} questions available, so the exam is shorter.`);
  S = { mode: 'exam', id: uid(), label: `Exam ${qs.length}q${setId ? ` · ${setName(setId)}` : ''}`, qs, picks: qs.map(() => null), page: 0, pageMs: [], started: Date.now(), pageStart: Date.now(), dur: qs.length * SEC_PER_Q * 1000, phase: 'test' };
  V = 'eq';
  render();
  scrollTo(0, 0);
  startTicker(examTick);
}

VIEWS.eq = () => {
  const n = S.qs.length, pages = Math.ceil(n / PER_SCREEN), from = S.page * PER_SCREEN, onPage = S.qs.slice(from, from + PER_SCREEN);
  const blanks = onPage.filter((_, j) => S.picks[from + j] == null).length;
  const cell = (p, i) => `<span class="${i >= from && i < from + PER_SCREEN ? 'cur ' : ''}${p != null ? 'ans' : i < from ? 'blank' : ''}">${i + 1}</span>`;
  return `<div class="exambar"><div><b>Screen ${S.page + 1} of ${pages}</b> · questions ${from + 1}–${from + onPage.length} of ${n}</div><div id="pace"></div><div class="timer" id="etime"></div></div>
  <div class="card"><div class="row between"><b>Test navigation</b><span class="muted">${S.picks.filter(p => p != null).length} of ${n} answered · earlier screens are locked</span></div><div class="navgrid">${S.picks.map(cell).join('')}</div></div>
  ${onPage.map((q, j) => examCard(q, from + j, onPage[j - 1])).join('')}
  <div class="card row between"><span class="${blanks ? 'bad' : 'muted'}">${blanks ? `${blanks} unanswered on this screen. After “Next” you can never come back to ${blanks > 1 ? 'them' : 'it'}.` : 'Every question on this screen is answered.'}</span><button class="red" onclick="examNext()">${S.page < pages - 1 ? 'Next screen →' : 'Finish'}</button></div>`;
};
AFTER.eq = () => examTick();

function examCard(q, i, prev) {
  const same = prev && q.passage && prev.passage === q.passage;
  return `<div class="card examq${S.picks[i] != null ? ' answered' : ''}"><div class="qmeta"><b>Question ${i + 1}</b></div>
    ${same ? '<p class="muted">Same passage as the previous question.</p>' : passageHtml(q.passage)}
    <div class="qtext">${qHtml(q.q)}</div>
    <div class="opts">${q.opts.map((o, k) => `<button class="opt${S.picks[i] === k ? ' sel' : ''}" onclick="examPick(${i},${k})"><b>${L[k]}</b><span>${esc(o)}</span></button>`).join('')}</div></div>`;
}
function examPick(i, k) {
  if (!S || S.mode !== 'exam' || S.done || S.phase !== 'test') return;
  S.picks[i] = S.picks[i] === k ? null : k;
  const y = scrollY;
  render();
  scrollTo(0, y);
}
function examNext() {
  if (!S || S.mode !== 'exam' || S.done) return;
  S.pageMs[S.page] = (S.pageMs[S.page] || 0) + Date.now() - S.pageStart;
  S.pageStart = Date.now();
  if (S.page < Math.ceil(S.qs.length / PER_SCREEN) - 1) S.page++;
  else { S.phase = 'summary'; V = 'esum'; }
  render();
  scrollTo(0, 0);
}
function examTick() {
  if (!S || S.mode !== 'exam' || S.done) return;
  const elapsed = (Date.now() - S.started) / 1000, left = S.dur / 1000 - elapsed;
  const t = $('#etime'), p = $('#pace');
  if (t) { t.textContent = fmt(Math.max(0, left)); t.className = `timer ${left < 300 ? 'bad' : left < 600 ? 'warn' : ''}`; }
  if (p) {
    const slack = (S.page + 1) * PER_SCREEN * SEC_PER_Q - elapsed;
    p.textContent = slack >= 0 ? `screen budget ${fmt(slack)}` : `${fmt(-slack)} over the 90 s pace`;
    p.className = slack >= 0 ? 'ok' : 'bad';
  }
  if (left <= 0) submitExam(true);
}

VIEWS.esum = () => {
  const n = S.qs.length, answered = S.picks.filter(p => p != null).length;
  return `<div class="exambar"><div><b>Summary</b></div><div class="timer" id="etime"></div></div>
  <div class="card"><h2>${answered} answered, ${n - answered} omitted</h2>
    <p class="muted">As in the real test, the summary only shows what you answered; you can't reopen screens. Submit to see your score.</p>
    <div class="navgrid">${S.picks.map((p, i) => `<span class="${p != null ? 'ans' : 'blank'}">${i + 1}</span>`).join('')}</div>
    <p style="margin-top:14px"><button class="red" onclick="submitExam(false)">Submit all and finish</button></p></div>`;
};
AFTER.esum = () => examTick();

function submitExam(auto) {
  if (!S || S.mode !== 'exam' || S.done) return;
  S.done = true;
  stopTimer();
  if (S.phase === 'test') S.pageMs[S.page] = (S.pageMs[S.page] || 0) + Date.now() - S.pageStart;
  const n = S.qs.length;
  const attempts = S.qs.map((q, i) => {
    const page = Math.floor(i / PER_SCREEN), size = Math.min(PER_SCREEN, n - page * PER_SCREEN);
    return mkAttempt(q, S.picks[i], (S.pageMs[page] || 0) / size, 'exam', S.id);
  });
  db.attempts.push(...attempts);
  const used = Math.min(S.dur, Date.now() - S.started);
  last = { rec: recordSession('exam', S.label, attempts, S.started, { used: Math.round(used / 1000), dur: S.dur / 1000, auto }), attempts };
  S = null;
  V = 'eres';
  render();
  scrollTo(0, 0);
  if (auto) toast("Time's up. The exam was submitted automatically.");
  debrief();
}

VIEWS.eres = () => {
  const { rec, attempts } = last, scaled = (rec.pts * FULL) / rec.n;
  return `<h1>Exam results</h1>
  <div class="grid">
    ${kpi('Score (Bocconi marking)', `${rec.pts.toFixed(2)}<small> / ${rec.n}</small>`, `${rec.c} right · ${rec.w} wrong · ${rec.b} blank`)}
    ${kpi('Full-test equivalent', `<span class="${scaled >= MIN_SCORE ? 'ok' : 'bad'}">${scaled.toFixed(1)}</span><small> / 50</small>`, 'minimum to be considered: 17')}
    ${kpi('Time used', `${fmt(rec.used)}<small> / ${fmt(rec.dur)}</small>`, rec.auto ? 'ran out of time' : `${fmt(rec.dur - rec.used)} left over`)}
  </div>
  ${resultsBySection(attempts)}
  <div class="card"><div class="row between"><h2>Coach debrief</h2><button class="small ghost" onclick="drillMistakes()">Drill my mistakes (AI)</button></div><div id="debrief" class="ai">${rec.debrief ? aiHtml(rec.debrief) : ''}</div></div>
  ${reviewList(attempts)}
  <p class="row"><button class="red" onclick="go('exam')">New exam</button><button class="ghost" onclick="go('dashboard')">Dashboard</button></p>`;
};

// ---------- AI question generation

function genPrompt(sec, n, { topic, diff, notes }) {
  const examples = shuffle(SEED.filter(q => q.sec === sec)).slice(0, 2).map(q => JSON.stringify({ topic: q.topic, difficulty: q.diff, passage: q.passage || '', question: q.q, options: q.opts, answer: q.opts[q.ans], explanation: q.exp }));
  return `SECTION: ${GUIDE[sec]}\n\nWrite exactly ${n} new questions for this section. Difficulty: ${diff || 'like the real test (mixed easy, medium, hard)'}.${topic ? `\nFocus topic: ${topic}.` : ''}${notes ? `\n${notes}` : ''}\n\nStyle examples from the app's bank (match format and level, do not copy):\n${examples.join('\n')}`;
}

const stripLetter = s => String(s ?? '').trim().replace(/^\(?[A-E][).:]\s+/i, '');
function toQuestion(r, sec, set, batch) {
  const opts = Array.isArray(r.options) ? r.options.map(stripLetter) : [];
  if (!r.question || opts.length < 3 || opts.length > 5 || opts.some(o => !o)) return null;
  const want = stripLetter(r.answer).toLowerCase();
  let ans = opts.findIndex(o => o.toLowerCase() === want);
  if (ans < 0 && /^[a-e]$/.test(want)) ans = L.indexOf(want.toUpperCase());
  if (ans < 0 || ans >= opts.length) return null;
  const order = opts.length === 3 ? [0, 1, 2] : shuffle(opts.map((_, i) => i));
  return {
    id: `ai-${uid()}`, sec, topic: String(r.topic || SECTIONS[sec].name).slice(0, 50), diff: [1, 2, 3].includes(+r.difficulty) ? +r.difficulty : 2,
    passage: String(r.passage || '').trim(), q: String(r.question).trim(), opts: order.map(i => opts[i]), ans: order.indexOf(ans),
    exp: String(r.explanation || '').trim(), src: 'ai', set, ...(r.group ? { group: `${set}-${batch}-${r.group}` } : {}),
  };
}
function parseQuestions(text, sec, set, batch) {
  const raw = JSON.parse(text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1)).questions || [];
  for (const r of raw) if (r.group && !r.passage) r.passage = raw.find(x => x.group === r.group && x.passage)?.passage || '';
  return raw.map(r => toQuestion(r, sec, set, batch)).filter(Boolean);
}

async function generateSet({ counts, topic = '', diff = '', notes = '', name }) {
  const id = `set-${uid()}`;
  const jobs = Object.entries(counts).flatMap(([sec, n]) => Array.from({ length: Math.ceil(n / BATCH) }, (_, i) => ({ sec, n: Math.min(BATCH, n - i * BATCH) })));
  const written = jobs.map(() => 0);
  const progress = () => status(`Generating “${esc(name)}” with ${esc(modelName(getModel()))}: ${written.reduce((a, b) => a + b, 0)} questions written so far (${jobs.length} parallel batch${jobs.length > 1 ? 'es' : ''})…`);
  progress();
  const results = await Promise.allSettled(jobs.map((job, i) => ai(
    [{ role: 'system', content: GEN_RULES }, { role: 'user', content: genPrompt(job.sec, job.n, { topic, diff, notes }) }],
    { effort: 'medium', json: true, onText: t => { written[i] = (t.match(/"question"\s*:/g) || []).length; progress(); } },
  ).then(text => parseQuestions(text, job.sec, id, i))));
  const qs = results.flatMap(r => (r.status === 'fulfilled' ? r.value : []));
  const failed = results.filter(r => r.status === 'rejected').map(r => r.reason.message);
  if (!qs.length) throw new Error(failed[0] || 'The model returned no usable questions. Try again.');
  db.bank.push(...qs);
  db.sets.push({ id, name, at: Date.now(), n: qs.length, model: getModel() });
  save();
  return { id, n: qs.length, failed };
}

async function runDrill(spec, exam = false) {
  if (!getKey()) { toast('Add your OpenRouter API key in Settings first.'); return go('settings'); }
  try {
    const r = await generateSet(spec);
    const start = () => { status(''); if (exam) startExam(Math.min(FULL, r.n), r.id); else startPractice({ n: r.n, sec: 'any', setId: r.id, label: spec.name }); };
    status(`Ready: “${esc(spec.name)}”, ${r.n} questions${r.failed.length ? ` (${r.failed.length} batch${r.failed.length > 1 ? 'es' : ''} failed)` : ''}. <button class="small red" onclick="${on(start)}">${exam ? 'Start exam' : 'Practice now'}</button><button class="small ghost" onclick="status('')">Later</button>`);
    if (V === 'sets') render();
  } catch (e) {
    status(`Generation failed: ${esc(e.message)} <button class="small ghost" onclick="status('')">OK</button>`);
  }
}

function mistakesNote(attempts) {
  const qs = attempts.map(a => byId(a.qid)).filter(Boolean);
  return qs.length ? `The student recently missed the questions below. Write NEW questions that test the same concepts and traps (do not copy them; ignore any that belong to another section):\n${qs.slice(-10).map(q => `- [${q.topic}] ${q.q.slice(0, 220)}`).join('\n')}` : '';
}
function drillTopic(sec, topic, count = 8) {
  runDrill({ counts: { [sec]: count }, topic, notes: mistakesNote(goodAttempts().filter(a => a.sec === sec && a.result !== 'correct' && (!topic || a.topic === topic)).slice(-6)), name: `${topic || SECTIONS[sec].name} drill (${clock()})` });
}
function drillMistakes() {
  const missed = last.attempts.filter(a => a.result !== 'correct');
  if (!missed.length) return toast('Nothing missed, so nothing to drill.');
  const counts = {};
  for (const a of missed) counts[a.sec] = Math.min(8, (counts[a.sec] || 0) + 2);
  runDrill({ counts, notes: mistakesNote(missed), name: `Mistakes drill (${clock()})` });
}
function drillWeak() {
  const weak = weakTopics();
  if (!weak.length) return toast('No weak spots yet. Do a practice session first.');
  const counts = {};
  for (const t of weak) counts[t.sec] = (counts[t.sec] || 0) + 4;
  const notes = `Focus on the student's weakest topics (use only those belonging to this section): ${weak.map(t => `${t.topic} (${SECTIONS[t.sec].name}, ${t.c}/${t.n} right)`).join('; ')}.\n${mistakesNote(goodAttempts().filter(a => a.result !== 'correct' && weak.some(t => t.topic === a.topic)).slice(-6))}`;
  runDrill({ counts, notes, name: `Weak spots: ${weak.map(t => t.topic).join(', ')}` });
}
function genFullMock() { runDrill({ counts: { math: 24, reading: 11, numerical: 6, critical: 9 }, name: `Mock exam (${clock()})` }, true); }
function genCustom() {
  const sec = $('#g-sec').value, n = Math.min(FULL, Math.max(3, parseInt($('#g-n').value, 10) || 10)), topic = $('#g-topic').value.trim();
  runDrill({ counts: sec === 'mix' ? allocate(n) : { [sec]: n }, topic, diff: $('#g-diff').value, notes: $('#g-notes').value.trim(), name: `${sec === 'mix' ? 'Mixed' : SECTIONS[sec].name}${topic ? ` – ${topic}` : ''} (${clock()})` });
}
function deleteSet(id) {
  if (!confirm('Delete this set and its questions? Your answer history is kept.')) return;
  db.sets = db.sets.filter(s => s.id !== id);
  db.bank = db.bank.filter(q => q.set !== id);
  save();
  render();
}

VIEWS.sets = () => {
  const qs = usableQ();
  const count = (sec, ai) => qs.filter(q => q.sec === sec && (q.src === 'ai') === ai).length;
  return `<h1>Question sets</h1>
  <div class="card"><h2>Generate with AI</h2>
    ${getKey() ? `<p class="muted">Uses ${esc(modelName(getModel()))}. Questions follow the official syllabus and format. Batches run in parallel; a full mock takes a minute or two.</p>` : `<div class="banner">Add your OpenRouter API key in <button class="link" onclick="go('settings')">Settings</button> first.</div>`}
    <div class="row"><button class="red" onclick="genFullMock()">Full mock exam (50 q, real mix)</button><button onclick="drillWeak()">Drill my weak spots</button></div>
    <h3>Custom set</h3>
    <div class="row">
      <div><label>Section</label><select id="g-sec"><option value="mix">Realistic mix</option>${secOptions()}</select></div>
      <div><label>Questions</label><input id="g-n" type="number" min="3" max="50" value="10" style="width:90px"></div>
      <div><label>Difficulty</label><select id="g-diff"><option>like the real test (mixed easy, medium, hard)</option><option>harder than the real test</option><option>easier than the real test</option></select></div>
    </div>
    <label>Topic focus (optional)</label><input id="g-topic" type="text" style="width:100%" placeholder="e.g. conditional probability, logarithmic equations, True/False/Cannot be determined">
    <label>Extra instructions (optional)</label><textarea id="g-notes" rows="2" placeholder="e.g. more percentage vs percentage-point traps"></textarea>
    <p><button onclick="genCustom()">Generate custom set</button></p>
  </div>
  <div class="card"><h2>Your AI sets</h2>${db.sets.length ? `<table><tr><th>Set</th><th>Created</th><th>Questions</th><th>Model</th><th></th></tr>${[...db.sets].reverse().map(s => {
    const n = qs.filter(q => q.set === s.id).length;
    return `<tr><td>${esc(s.name)}</td><td>${when(s.at)}</td><td>${n}</td><td>${esc(modelName(s.model))}</td><td><div class="row"><button class="small" onclick="${on(() => startPractice({ n, sec: 'any', setId: s.id, label: s.name }))}">Practice</button><button class="small ghost" onclick="${on(() => startExam(Math.min(FULL, n), s.id))}">Exam</button><button class="link" onclick="${on(() => deleteSet(s.id))}">delete</button></div></td></tr>`;
  }).join('')}</table>` : '<p class="muted">No AI sets yet.</p>'}</div>
  <div class="card"><h2>Question bank</h2><table><tr><th>Section</th><th>On the real test</th><th>Built-in</th><th>AI-generated</th></tr>${Object.entries(SECTIONS).map(([k, s]) => `<tr><td>${s.name}</td><td>${s.n}</td><td>${count(k, false)}</td><td>${count(k, true)}</td></tr>`).join('')}</table>${db.flagged.length ? `<p class="muted">${db.flagged.length} reported question(s) hidden.</p>` : ''}</div>`;
};

// ---------- coach

const Coach = {
  msgs: [],
  busy: false,
  ctxKey() { return S?.mode === 'practice' && !S.done ? `q:${S.q.id}` : `v:${V}:${last?.rec.id || ''}`; },
  toggle(open = $('#coach').hidden) {
    $('#coach').hidden = !open;
    if (open) { this.render(); $('#coach-in').focus(); }
  },
  ask(text) { this.toggle(true); this.send(text); },
  context() {
    if (S?.mode === 'practice' && !S.done) {
      const q = S.q, a = S.answer;
      return `CURRENT PRACTICE QUESTION (${SECTIONS[q.sec].name} / ${q.topic}):\n${qText(q)}\n${a
        ? `The student answered ${a.pick == null ? 'nothing (skipped or ran out of time)' : L[a.pick]} after ${Math.round(a.ms / 1000)}s, which is ${a.result.toUpperCase()}. Correct answer: ${L[q.ans]}) ${q.opts[q.ans]}. Reference explanation: ${q.exp}`
        : 'The student has NOT answered yet and their 90-second clock is running. Give hints and the fastest method only. Do NOT reveal or strongly imply the correct option unless they explicitly ask for the answer.'}`;
    }
    if (!last) return '';
    const missed = last.attempts.filter(a => a.result !== 'correct').map(a => byId(a.qid)).filter(Boolean);
    return `MOST RECENT SESSION: ${sessionLine(last.rec)}\nMissed or blank there:\n${missed.slice(0, 15).map(q => `- [${SECTIONS[q.sec].name} / ${q.topic}] ${q.q.slice(0, 140)}`).join('\n') || '(none)'}`;
  },
  chips() {
    if (S?.mode === 'practice' && !S.done) {
      return S.answer ? [S.answer.result === 'correct' ? 'Is there a faster way?' : 'Why is my answer wrong?', 'Explain it step by step', 'How am I doing vs the real test?'] : ['Give me a hint (no spoilers)', 'What is the fastest approach here?'];
    }
    if (last && (V === 'psum' || V === 'eres')) return ['What should I drill next?', 'Am I ready for the real test?'];
    return ['Am I ready for the real test?', 'Plan my next 30 minutes', 'How should I pace each 3-question screen?'];
  },
  render() {
    $('#coach-model').textContent = getKey() ? modelName(getModel()) : 'no API key';
    const log = $('#coach-log');
    log.innerHTML = this.msgs.length
      ? this.msgs.map(m => `<div class="msg ${m.role}${m.err ? ' err' : ''}">${m.role === 'user' ? qHtml(m.content) : m.content ? aiHtml(m.content) : '<span class="thinking">thinking…</span>'}</div>`).join('')
      : `<p class="muted">${getKey() ? "I can see your stats and whatever question you're on. Ask for a hint, an explanation, or whether you're ready." : 'Add your OpenRouter API key in Settings to talk to me.'}</p>`;
    log.scrollTop = log.scrollHeight;
    $('#coach-chips').innerHTML = this.chips().map(c => `<button onclick="Coach.send(this.textContent)">${esc(c)}</button>`).join('');
  },
  async send(text) {
    text = (text ?? $('#coach-in').value).trim();
    if (!text || this.busy) return;
    $('#coach-in').value = '';
    const ctx = this.ctxKey();
    const history = this.msgs.filter(m => m.ctx === ctx && !m.err).slice(-10).map(({ role, content }) => ({ role, content }));
    const reply = { role: 'assistant', content: '', ctx };
    this.msgs.push({ role: 'user', content: text, ctx }, reply);
    this.busy = true;
    this.render();
    try {
      const system = `${COACH_RULES}\n\nSTUDENT DATA:\n${perfText()}\n\n${this.context()}`;
      await ai([{ role: 'system', content: system }, ...history, { role: 'user', content: text }], { onText: t => { reply.content = t; this.render(); } });
    } catch (e) {
      reply.content = e.message;
      reply.err = true;
    }
    this.busy = false;
    this.render();
  },
};

// ---------- settings

VIEWS.settings = () => {
  const m = getModel();
  return `<h1>Settings</h1>
  ${getKey() ? '' : '<div class="banner"><b>Welcome!</b> Paste an OpenRouter API key to switch on the AI coach and the question generator. You can also skip this and practise with the built-in bank.</div>'}
  <div class="card"><h2>OpenRouter API key</h2>
    <p class="muted">Stored only in this browser and sent only to this local server, which forwards it to OpenRouter. It never goes into the repo.</p>
    <input id="s-key" type="password" style="width:100%" placeholder="sk-or-v1-…" value="${esc(getKey())}">
    <label>Model</label>
    <select id="s-model">${Object.entries(MODELS).map(([id, name]) => `<option value="${id}"${id === m ? ' selected' : ''}>${name} (${id})${id === DEFAULT_MODEL ? ', default' : ''}</option>`).join('')}<option value="custom"${MODELS[m] ? '' : ' selected'}>Custom model ID…</option></select>
    <input id="s-custom" type="text" style="width:100%;margin-top:6px" placeholder="Custom OpenRouter model ID, e.g. moonshotai/kimi-k3.1-pro" value="${MODELS[m] ? '' : esc(m)}">
    <p class="row" style="margin-top:14px"><button class="red" onclick="saveSettings(true)">Save</button><button class="ghost" onclick="testKey()">Save and test connection</button><span id="s-result" class="muted"></span></p>
  </div>
  <div class="card"><h2>Your data</h2>
    <p class="muted">Progress is saved in <code>data/db.json</code> next to the app, so the coach remembers your performance across sessions and restarts. Stored now: ${db.attempts.length} answers, ${db.sessions.length} sessions, ${db.bank.length} AI questions, ${db.notes.length} coach notes.</p>
    <button class="ghost" onclick="resetData()">Reset all progress</button>
  </div>`;
};

function saveSettings(leave) {
  const sel = $('#s-model').value, custom = $('#s-custom').value.trim();
  const key = cleanKey($('#s-key').value);
  localStorage.setItem('orKey', key);
  localStorage.setItem('orModel', sel === 'custom' ? custom || DEFAULT_MODEL : sel);
  toast(key && !key.startsWith('sk-or-') ? "Saved, but that doesn't look like an OpenRouter key (they start with sk-or-v1-)." : 'Saved.');
  if (leave && getKey()) go('dashboard');
  else render();
}
async function testKey() {
  saveSettings(false);
  const out = $('#s-result');
  out.textContent = 'Testing…';
  try {
    const r = await ai([{ role: 'user', content: 'Reply with exactly: OK' }]);
    out.innerHTML = `<span class="ok">Connected.</span> ${esc(modelName(getModel()))} replied “${esc(r.trim().slice(0, 40))}”`;
  } catch (e) {
    out.innerHTML = `<span class="bad">${esc(e.message)}</span>`;
  }
}
function resetData() {
  if (!confirm('Delete all answers, sessions, AI sets and coach notes?')) return;
  db = { bank: [], sets: [], attempts: [], sessions: [], notes: [], flagged: [], insight: null };
  last = null;
  Coach.msgs = [];
  save();
  render();
}

// ---------- startup

document.addEventListener('keydown', e => {
  if (!S || S.done || S.mode !== 'practice' || e.target.closest?.('input, textarea, select')) return;
  if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); if (S.answer) nextQuestion(); return; }
  if (S.answer || e.ctrlKey || e.metaKey || e.altKey || e.key.length !== 1) return;
  const k = e.key.toUpperCase(), i = '12345'.includes(k) ? Number(k) - 1 : L.indexOf(k);
  if (i >= 0 && i < S.q.opts.length) answer(i);
});
addEventListener('beforeunload', e => { if (S && !S.done) { e.preventDefault(); e.returnValue = ''; } });

(async () => {
  await load();
  V = getKey() ? 'dashboard' : 'settings';
  render();
})();
