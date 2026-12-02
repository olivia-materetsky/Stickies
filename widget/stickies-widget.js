// Stickies home-screen widget for Scriptable (iPhone).
// Shows the cards on the Stickies board: the task, its next unchecked step, and when it's due.
//
// Setup: paste this whole file into a new Scriptable script named "Stickies", run it once,
// and paste your Stickies connect code when it asks. The code stays in this phone's Keychain.
// Widget parameter (optional): "fun", "business" or "have to" shows one color only.

const SITE = 'https://olivia-materetsky.github.io/Stickies/';
const KEY = 'stickies.connect';
const CACHE = 'stickies-widget-cache.json';

const TAGS = {
  fun: { name: 'Fun stuff', hex: '#ffb5d2' },
  biz: { name: 'Business', hex: '#a3d2ff' },
  chore: { name: 'Have to', hex: '#aee6b4' }
};
const ORDER = ['fun', 'biz', 'chore'];
const OLD_TAG = { seeya: 'biz', job: 'biz', household: 'chore', misc: 'chore' };
// Same starting words the app uses to guess a color when a card has none saved.
const WORDS = {
  fun: ['music', 'song', 'demo', 'record', 'recording', 'release', 'album', 'single', 'lyrics', 'guitar', 'piano', 'sing', 'singing', 'craft', 'crafts', 'crafting', 'paint', 'painting', 'draw', 'drawing', 'sketch', 'knit', 'crochet', 'sew', 'sewing', 'embroidery', 'pottery', 'art', 'creative', 'passion project', 'dance', 'poem', 'poetry', 'journal', 'bake', 'baking', 'photography', 'hobby'],
  biz: ['see ya', 'seeya', 'sia', 'business', 'company', 'client', 'customer', 'invoice', 'order', 'shop', 'product', 'instagram', 'tiktok', 'social media', 'content', 'brand', 'website', 'etsy', 'depop', 'poshmark', 'sell', 'selling', 'listing', 'shipping', 'inventory', 'marketing', 'newsletter', 'launch', 'collab', 'photoshoot', 'caption', 'promo', 'job', 'resume', 'cv', 'cover letter', 'apply', 'application', 'interview', 'linkedin', 'recruiter', 'hiring', 'portfolio', 'networking', 'career'],
  chore: ['clean', 'cleaning', 'laundry', 'dishes', 'dishwasher', 'vacuum', 'mop', 'wipe', 'dust', 'trash', 'garbage', 'recycling', 'groceries', 'grocery', 'meal prep', 'kitchen', 'bathroom', 'toilet', 'bedroom', 'fridge', 'rent', 'bill', 'utilities', 'landlord', 'plumber', 'repair', 'apartment', 'furniture', 'plants', 'dry cleaner', 'dry cleaning', 'package', 'pharmacy', 'prescription', 'oil change', 'vet', 'sheets', 'towels', 'closet', 'declutter', 'organize', 'wash', 'makeup brushes', 'dentist', 'doctor', 'appointment', 'taxes', 'errand', 'errands']
};

const INK = new Color('#1b2236');
const MUTED = new Color('#1b2236', 0.62);
const LATE = new Color('#c62f24');
const CORK = Color.dynamic(new Color('#c9a47c'), new Color('#5b4430'));
const LABEL = Color.dynamic(new Color('#3d2a17'), new Color('#f3e6d4'));

// ---------- connect code ----------
function parseCode(code) {
  const m = String(code || '').trim().match(/^(https:\/\/script\.google(?:usercontent)?\.com\/[^\s#]+)#([A-Za-z0-9]{20,})$/);
  return m ? { url: m[1], key: m[2], code: m[0] } : null;
}
function savedConf() { return Keychain.contains(KEY) ? parseCode(Keychain.get(KEY)) : null; }
async function askForCode(again) {
  const a = new Alert();
  a.title = 'Connect Stickies';
  a.message = again
    ? 'That doesn\'t look like a connect code. It starts with https://script.google.com and has a # in it.'
    : 'Paste the connect code you use in Stickies (Settings, then Sync). It stays on this phone.';
  a.addTextField('https://script.google.com/macros/s/…/exec#…', '');
  a.addAction('Save');
  a.addCancelAction('Cancel');
  if (await a.present() === -1) return null;
  const conf = parseCode(a.textFieldValue(0));
  if (!conf) return askForCode(true);
  Keychain.set(KEY, conf.code);
  return conf;
}

// ---------- tasks ----------
function norm(s) { return ' ' + String(s || '').toLowerCase().replace(/[’‘]/g, "'").replace(/[^a-z0-9'éè ]+/g, ' ').replace(/\s+/g, ' ').trim() + ' '; }
function guessTag(text) {
  const t = norm(text); let best = 'chore', bestScore = 0;
  ORDER.forEach(k => {
    let s = 0;
    WORDS[k].forEach(w => { if (t.includes(' ' + w + ' ') || t.includes(' ' + w + 's ') || t.includes(' ' + w + 'es ')) s += w.includes(' ') ? 1.5 : 1; });
    if (s > bestScore) { bestScore = s; best = k; }
  });
  return best;
}
function tagOf(n) { return TAGS[n.tag] ? n.tag : OLD_TAG[n.tag] || guessTag(n.text); }
function daysUntil(iso) {
  const p = String(iso).split('-').map(Number);
  const due = new Date(p[0], p[1] - 1, p[2]);
  const now = new Date(); const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.round((due - today) / 86400000);
}
function dueLabel(n) {
  if (!n.due) return 'Someday';
  const d = daysUntil(n.due);
  if (d < 0) return 'Late';
  if (d === 0) return 'Today';
  if (d === 1) return 'Tomorrow';
  const p = n.due.split('-').map(Number), date = new Date(p[0], p[1] - 1, p[2]);
  if (d < 7) return date.toLocaleDateString(undefined, { weekday: 'short' });
  return date.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}
function sortCards(a, b) {
  const ad = a.due ? daysUntil(a.due) : 1e6, bd = b.due ? daysUntil(b.due) : 1e6;
  return ad !== bd ? ad - bd : (b.created || 0) - (a.created || 0);
}
function pickTag(param) {
  const p = String(param || '').trim().toLowerCase();
  if (!p) return null;
  if (/fun|pink/.test(p)) return 'fun';
  if (/bus|biz|blue/.test(p)) return 'biz';
  if (/have|chore|green/.test(p)) return 'chore';
  return null;
}

async function loadNotes(conf) {
  const fm = FileManager.local();
  const path = fm.joinPath(fm.cacheDirectory(), CACHE);
  try {
    const r = new Request(conf.url);
    r.method = 'POST';
    r.headers = { 'Content-Type': 'text/plain;charset=utf-8' };
    r.body = JSON.stringify({ key: conf.key, fn: 'listNotes', args: [] });
    r.timeoutInterval = 20;
    const j = await r.loadJSON();
    if (!j || !j.ok) throw new Error(j && j.code === 'bad_key' ? 'bad_key' : 'server');
    fm.writeString(path, JSON.stringify({ at: Date.now(), notes: j.result }));
    return { notes: j.result, at: Date.now(), fresh: true };
  } catch (e) {
    if (String(e && e.message) === 'bad_key') return { error: 'bad_key' };
    if (fm.fileExists(path)) {
      try { const c = JSON.parse(fm.readString(path)); return { notes: c.notes, at: c.at, fresh: false }; } catch (e2) {}
    }
    return { error: 'offline' };
  }
}

// ---------- drawing ----------
function addText(stack, str, font, color, lines) {
  const t = stack.addText(str);
  t.font = font; t.textColor = color; if (lines) t.lineLimit = lines;
  return t;
}
function card(parent, n, w, h, big) {
  const tag = tagOf(n);
  const c = parent.addStack();
  c.layoutVertically();
  c.size = new Size(w, h);
  c.backgroundColor = new Color(TAGS[tag].hex);
  c.cornerRadius = 6;
  c.setPadding(8, 9, 8, 9);
  const late = n.due && daysUntil(n.due) < 0;
  addText(c, n.text, Font.semiboldSystemFont(big ? 14 : 13), INK, 2);
  c.addSpacer(3);
  const next = (n.steps || []).find(s => !s.done);
  if (next) {
    const row = c.addStack(); row.layoutHorizontally(); row.spacing = 4;
    addText(row, '☐', Font.systemFont(11), MUTED, 1);
    addText(row, next.text, Font.systemFont(11), INK, 2);
  }
  c.addSpacer();
  const steps = n.steps || [], doneN = steps.filter(s => s.done).length;
  const foot = c.addStack(); foot.layoutHorizontally();
  addText(foot, late ? 'LATE' : dueLabel(n), Font.boldSystemFont(10), late ? LATE : MUTED, 1);
  foot.addSpacer();
  if (steps.length) addText(foot, doneN + '/' + steps.length, Font.mediumSystemFont(10), MUTED, 1);
  return c;
}
function message(w, big, small) {
  w.addSpacer();
  const note = w.addStack(); note.layoutVertically();
  note.backgroundColor = new Color('#fffdf6'); note.cornerRadius = 6; note.setPadding(10, 12, 10, 12);
  addText(note, big, Font.semiboldSystemFont(14), INK, 3);
  if (small) { note.addSpacer(3); addText(note, small, Font.systemFont(11), MUTED, 4); }
  w.addSpacer();
}

// Rough widget sizes in points, by screen width. Scriptable doesn't report the real size.
function widgetSize(family) {
  const sw = Math.min(Device.screenSize().width, Device.screenSize().height);
  const t = sw >= 428 ? [170, 364, 382] : sw >= 414 ? [169, 360, 379] : sw >= 390 ? [158, 338, 354] : sw >= 375 ? [155, 329, 345] : [141, 292, 311];
  if (family === 'small') return [t[0], t[0]];
  if (family === 'medium') return [t[1], t[0]];
  if (family === 'extraLarge') return [t[1] * 2, t[2]];
  return [t[1], t[2]];
}

function build(family, data, only, conf) {
  const w = new ListWidget();
  w.backgroundColor = CORK;
  // Tapping opens Stickies; the code in the link connects Safari's copy the first time.
  w.url = conf ? SITE + '#' + encodeURIComponent(conf.code) : SITE;
  w.refreshAfterDate = new Date(Date.now() + 15 * 60 * 1000);
  const pad = family === 'small' ? 10 : 12;
  w.setPadding(pad, pad, pad, pad);

  const head = w.addStack(); head.layoutHorizontally(); head.centerAlignContent();
  addText(head, only ? TAGS[only].name : 'Stickies', Font.heavySystemFont(family === 'small' ? 12 : 13), LABEL, 1);
  head.addSpacer();

  if (!data || data.error) {
    w.addSpacer(6);
    if (!data) message(w, 'Not connected yet', 'Open Scriptable and tap Stickies to paste your connect code.');
    else if (data.error === 'bad_key') message(w, 'The connect code changed', 'Open Scriptable, tap Stickies, and paste the new code.');
    else message(w, 'Can\'t reach Stickies right now', 'It will try again soon.');
    return w;
  }

  let open = (data.notes || []).filter(n => n && n.id && !n.done);
  if (only) open = open.filter(n => tagOf(n) === only);
  open.sort(sortCards);

  const layout = { small: [1, 1], medium: [2, 1], large: [2, 3], extraLarge: [4, 3] }[family] || [2, 3];
  const cols = layout[0], rows = layout[1], max = cols * rows;
  const shown = open.slice(0, max);
  const more = open.length - shown.length;
  addText(head, String(open.length) + (more > 0 ? ' · ' + more + ' more' : ''), Font.mediumSystemFont(11), LABEL, 1);
  w.addSpacer(6);

  if (!open.length) {
    message(w, only ? 'Nothing here right now.' : 'Nothing pinned. Enjoy it.', 'Tap to open Stickies.');
    return w;
  }

  const ws = widgetSize(family);
  const size = [Math.floor((ws[0] - 2 * pad - (cols - 1) * 8) / cols), Math.floor((ws[1] - 2 * pad - 24 - (rows - 1) * 8 - (data.fresh ? 0 : 12)) / rows)];
  const grid = w.addStack(); grid.layoutVertically(); grid.spacing = 8;
  for (let r = 0; r < rows; r++) {
    const part = shown.slice(r * cols, r * cols + cols);
    if (!part.length) break;
    const row = grid.addStack(); row.layoutHorizontally(); row.spacing = 8;
    part.forEach(n => card(row, n, size[0], size[1], rows === 1));
  }
  w.addSpacer();
  if (!data.fresh && data.at) {
    const mins = Math.round((Date.now() - data.at) / 60000);
    addText(w, 'Offline, from ' + (mins < 60 ? mins + ' min' : Math.round(mins / 60) + ' hr') + ' ago', Font.systemFont(9), LABEL, 1);
  }
  return w;
}

// ---------- run ----------
async function main() {
  let conf = savedConf();
  if (!config.runsInWidget) {
    if (conf) {
      const a = new Alert();
      a.title = 'Stickies widget';
      a.message = 'Connected. What would you like to do?';
      a.addAction('Show the widget');
      a.addAction('Change the connect code');
      a.addCancelAction('Close');
      const i = await a.present();
      if (i === -1) return;
      if (i === 1) conf = await askForCode(false) || conf;
    } else {
      conf = await askForCode(false);
    }
  }
  const data = conf ? await loadNotes(conf) : null;
  const family = config.widgetFamily || 'large';
  const widget = build(family, data, pickTag(args.widgetParameter), conf);
  if (config.runsInWidget) Script.setWidget(widget);
  else await widget.presentLarge();
}
await main();
Script.complete();
