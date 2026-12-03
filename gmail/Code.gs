/**
 * Runs inside your own Google account (script.google.com).
 * Script properties needed: APP_URL (https://your-site.vercel.app) and INGEST_SECRET.
 * Run install() once. It only reads mail; it never changes or sends any.
 */
const JOB_WORDS = /\b(appl(y|ied|ying|ication|ications|icant)|candidate|recruit\w*|interview\w*|assessments?|vacancy|roles?|positions?|hiring|talent|graduate|internship|offer|(online|coding|aptitude) (tests?|challenge)|next (steps?|stages?)|careers?)\b/i;
const MAX_PER_RUN = 10;

function install() {
  ScriptApp.getProjectTriggers().forEach((t) => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger('sync').timeBased().everyMinutes(5).create();
  sync();
}

function sync() {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(1000)) return;
  try {
    run_();
  } finally {
    lock.releaseLock();
  }
}

function call_(method, payload) {
  const props = PropertiesService.getScriptProperties();
  const options = {
    method: method,
    contentType: 'application/json',
    headers: { Authorization: 'Bearer ' + props.getProperty('INGEST_SECRET') },
    muteHttpExceptions: true,
    followRedirects: false,
  };
  if (payload) options.payload = JSON.stringify(payload);
  return UrlFetchApp.fetch(props.getProperty('APP_URL').replace(/\/$/, '') + '/api/ingest', options);
}

function run_() {
  const props = PropertiesService.getScriptProperties();
  const started = Date.now();
  const res = call_('get');
  if (res.getResponseCode() !== 200) throw new Error('Tracker returned ' + res.getResponseCode());
  const config = JSON.parse(res.getContentText());
  if (!config.terms.length) return;

  // Re-scan a few days back: a job may be added after its confirmation email arrived.
  // LAST_COMPLETE only advances after a full pass, so an outage loses nothing.
  if (!props.getProperty('LAST_COMPLETE')) props.setProperty('LAST_COMPLETE', String(started));
  const last = Number(props.getProperty('LAST_COMPLETE'));
  const after = Math.max(config.since, last - config.lookbackDays * 86400000);

  const wanted = config.terms.map((t) => '"' + t.replace(/["{}()]/g, ' ').trim() + '"')
    .concat(config.domains.map((d) => 'from:' + d));
  const found = {};
  for (let i = 0; i < wanted.length; i += 15) {
    const query = 'after:' + Math.floor(after / 1000) + ' -in:sent -in:drafts -in:chats {' + wanted.slice(i, i + 15).join(' ') + '}';
    for (let start = 0; start < 500; start += 100) {
      const threads = GmailApp.search(query, start, 100);
      threads.forEach((t) => { found[t.getId()] = t; });
      if (threads.length < 100) break;
    }
  }

  // Message ids already dealt with: 1 = used, 0 = ignored (tried again when jobs are added).
  const cache = JSON.parse(props.getProperty('CACHE') || '{"version":"","ids":{}}');
  if (cache.version !== config.version) {
    Object.keys(cache.ids).forEach((id) => { if (cache.ids[id] === 0) delete cache.ids[id]; });
    cache.version = config.version;
  }

  const me = Session.getEffectiveUser().getEmail().toLowerCase();
  const queue = [];
  Object.keys(found).forEach((tid) => {
    if (found[tid].getLastMessageDate().getTime() < after) return;
    found[tid].getMessages().forEach((m) => {
      if (m.getDate().getTime() >= after && !m.isDraft() && !(('m' + m.getId()) in cache.ids)) queue.push(m);
    });
  });
  queue.sort((a, b) => a.getDate() - b.getDate());

  let complete = true;
  let sent = 0;
  try {
    for (const m of queue) {
      if (m.getFrom().toLowerCase().indexOf(me) !== -1) continue;
      const body = m.getPlainBody() || '';
      if (!JOB_WORDS.test(m.getSubject() + ' ' + body)) continue;
      if (sent >= MAX_PER_RUN || Date.now() - started > 240000) { complete = false; break; }
      sent++;
      const r = call_('post', {
        id: m.getId(), threadId: m.getThread().getId(), from: m.getFrom().slice(0, 1000),
        subject: (m.getSubject() || '').slice(0, 2000), body: body.slice(0, 20000), receivedAt: m.getDate().toISOString(),
      });
      const code = r.getResponseCode();
      if (code !== 200) {
        // Not cached, so it is retried next run.
        console.warn('Tracker returned ' + code);
        complete = false;
        if (code === 503) break;
        continue;
      }
      // The "m" prefix keeps insertion order even for all-digit ids.
      cache.ids['m' + m.getId()] = JSON.parse(r.getContentText()).result === 'ignored' ? 0 : 1;
      Utilities.sleep(8000); // be gentle with the free LLM's per-minute limit
    }
  } finally {
    // A script property holds 9 KB; the server also rejects duplicates.
    const kept = {};
    Object.keys(cache.ids).slice(-350).forEach((id) => { kept[id] = cache.ids[id]; });
    props.setProperty('CACHE', JSON.stringify({ version: cache.version, ids: kept }));
    if (complete) props.setProperty('LAST_COMPLETE', String(started));
  }
}
