/*
  Stickies sync + AI step helper (Google Apps Script)

  What this does:
  - Saves the tasks from the Stickies app in this Google Sheet, so a phone and a computer stay in sync.
  - If you add a Claude API key, it suggests smaller steps for each task.
    Without a key, the app uses its own built-in suggestions.

  Your keys live only in this script's Script Properties. They never go into the app or onto GitHub.
  Script Properties used:
    APP_KEY            made for you by setup(); part of the connect code
    ANTHROPIC_API_KEY  your Claude API key (optional; turns on AI steps)
*/

var MODEL = 'claude-haiku-5-5';
var SHEET_NAME = 'notes';

var SYSTEM_PROMPT = [
  'You help someone who works best with small, concrete to-do steps.',
  'Break the task you are given into 2 to 6 steps, in the order she would do them.',
  'Each step is one physical action she can finish in about 15 minutes or less.',
  'Start each step with a verb, keep it under 10 words, and write it in plain, friendly language.',
  'Use anything she shared about the task: things to get first, people involved, and what done looks like.',
  'Do not number the steps, do not repeat the task as a step, and do not add advice or extra commentary.'
].join(' ');

function setup() {
  var props = PropertiesService.getScriptProperties();
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  props.setProperty('SHEET_ID', ss.getId());
  if (!ss.getSheetByName(SHEET_NAME)) ss.insertSheet(SHEET_NAME).appendRow(['id', 'note']);
  var key = props.getProperty('APP_KEY');
  if (!key) {
    key = Utilities.getUuid().replace(/-/g, '') + Utilities.getUuid().replace(/-/g, '');
    props.setProperty('APP_KEY', key);
  }
  Logger.log('Setup is done. Your app key is: ' + key);
  Logger.log('Your connect code is your Web app URL, then #, then the app key above.');
}

function testAI() {
  Logger.log(JSON.stringify(breakDown('Apply to the video editor job at Netflix', 'Job Search')));
}

function doGet() {
  return ContentService.createTextOutput('Stickies sync is running.');
}

function doPost(e) {
  try {
    var req = JSON.parse(e.postData.contents);
    var appKey = PropertiesService.getScriptProperties().getProperty('APP_KEY');
    if (!appKey || req.key !== appKey) return reply_({ ok: false, code: 'bad_key', error: 'This device is not connected.' });
    var fns = { saveNote: saveNote, listNotes: listNotes, deleteNote: deleteNote, hasHelper: hasHelper, breakDown: breakDown };
    var fn = fns[req.fn];
    if (!fn) return reply_({ ok: false, error: 'Unknown request.' });
    return reply_({ ok: true, result: fn.apply(null, req.args || []) });
  } catch (err) {
    return reply_({ ok: false, error: String((err && err.message) || err) });
  }
}

function reply_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

function sheet_() {
  var id = PropertiesService.getScriptProperties().getProperty('SHEET_ID');
  var ss = id ? SpreadsheetApp.openById(id) : SpreadsheetApp.getActiveSpreadsheet();
  var sh = ss.getSheetByName(SHEET_NAME);
  if (!sh) { sh = ss.insertSheet(SHEET_NAME); sh.appendRow(['id', 'note']); }
  return sh;
}

function rowOf_(sh, id) {
  var last = sh.getLastRow();
  if (last < 2) return 0;
  var ids = sh.getRange(2, 1, last - 1, 1).getValues();
  for (var i = 0; i < ids.length; i++) if (String(ids[i][0]) === String(id)) return i + 2;
  return 0;
}

function saveNote(note) {
  if (!note || !note.id) throw new Error('A task needs an id.');
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var sh = sheet_();
    var row = rowOf_(sh, note.id);
    var json = JSON.stringify(note);
    if (row) sh.getRange(row, 2).setValue(json);
    else sh.appendRow([String(note.id), json]);
    return true;
  } finally {
    lock.releaseLock();
  }
}

function listNotes() {
  var sh = sheet_();
  var last = sh.getLastRow();
  if (last < 2) return [];
  return sh.getRange(2, 2, last - 1, 1).getValues().map(function (r) {
    try { return JSON.parse(r[0]); } catch (e) { return null; }
  }).filter(function (n) { return n && n.id; });
}

function deleteNote(id) {
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var sh = sheet_();
    var row = rowOf_(sh, id);
    if (row) sh.deleteRow(row);
    return true;
  } finally {
    lock.releaseLock();
  }
}

function hasHelper() {
  return !!PropertiesService.getScriptProperties().getProperty('ANTHROPIC_API_KEY');
}

function breakDown(text, tag) {
  var apiKey = PropertiesService.getScriptProperties().getProperty('ANTHROPIC_API_KEY');
  if (!apiKey) throw new Error('AI steps are not set up.');
  var task = String(text || '').slice(0, 2000).trim();
  if (!task) throw new Error('There is no task to break down.');
  var body = {
    model: MODEL,
    max_tokens: 800,
    thinking: { type: 'disabled' },
    output_config: {
      effort: 'low',
      format: {
        type: 'json_schema',
        schema: {
          type: 'object',
          properties: { steps: { type: 'array', items: { type: 'string' } } },
          required: ['steps'],
          additionalProperties: false
        }
      }
    },
    system: SYSTEM_PROMPT,
    messages: [{ role: 'user', content: (tag ? 'Area of life: ' + String(tag).slice(0, 40) + '\n' : '') + 'Task: ' + task }]
  };
  var res = UrlFetchApp.fetch('https://api.anthropic.com/v1/messages', {
    method: 'post',
    contentType: 'application/json',
    headers: { 'x-api-key': apiKey, 'anthropic-version': '2026-10-21' },
    payload: JSON.stringify(body),
    muteHttpExceptions: true
  });
  var status = res.getResponseCode();
  var data = {};
  try { data = JSON.parse(res.getContentText()); } catch (e) {}
  if (status !== 200) {
    var msg = (data.error && data.error.message) || ('The AI service answered ' + status + '.');
    if (status === 401) msg = 'The Claude API key is not right. Check ANTHROPIC_API_KEY in Script Properties.';
    else if (/credit balance/i.test(msg)) msg = 'AI steps are paused: the Claude API account is out of credit.';
    throw new Error(msg);
  }
  if (data.stop_reason === 'refusal') throw new Error('No AI steps for this one.');
  var out = (data.content || []).filter(function (b) { return b.type === 'text'; }).map(function (b) { return b.text; }).join('');
  var steps = JSON.parse(out).steps || [];
  return steps.map(function (s) { return String(s || '').trim(); }).filter(Boolean).slice(0, 6);
}
