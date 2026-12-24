let cv, templates = [], profiles = [], profile, meta;
const form = document.querySelector('#form'), preview = document.querySelector('#preview'), status = document.querySelector('#status'), problem = document.querySelector('#problem'), notice = document.querySelector('#notice'), sheet = document.querySelector('.sheet');
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const json = body => ({method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify(body)});

function ok(message) { status.textContent = message; problem.classList.remove('show'); }
function fail(message) { problem.textContent = message; problem.classList.add('show'); status.textContent = ''; }
function tell(html) { notice.innerHTML = html; notice.classList.add('show'); }
function hush() { notice.classList.remove('show'); }

const fid = path => 'f-' + path.replace(/[^a-z0-9]+/gi, '-');
function field(label, value, path, area = false) {
  return `<label for="${fid(path)}">${label}</label>${area ? `<textarea id="${fid(path)}" data-path="${path}">${esc(value)}</textarea>` : `<input id="${fid(path)}" data-path="${path}" value="${esc(value)}">`}`;
}
// Repeated controls are icons and one-word labels, which is all a screen reader would announce. Every one
// of them carries the name of the item it acts on, and the card says that name in visible text too.
const nameOf = item => item.title || item.label || item.value || '';
function visible(item, path, name) {
  return `<label class="toggle"><input type="checkbox" data-path="${path}.visible" aria-label="Show ${esc(name)}" ${item.visible === false ? '' : 'checked'}> Show this</label>`;
}
function pageBreak(item, path, name) {
  return `<label class="toggle"><input type="checkbox" data-path="${path}.page_break_before" aria-label="Start ${esc(name)} on a new page" ${item.page_break_before ? 'checked' : ''}> Start on a new page</label>`;
}
// Every card starts with one control strip that names what the buttons act on, so a whole section and
// one entry inside it can no longer be mistaken for each other, and then says the item's own name.
function controls(scope, path, i, n, name, remove = true) {
  const what = esc(name);
  return `<div class="controls"><span class="scope">${scope}</span><button class="secondary" data-move="${path},${i},-1" ${i === 0 ? 'disabled' : ''} aria-label="Move ${what} up" title="Move this ${scope.toLowerCase()} up">▲ Up</button><button class="secondary" data-move="${path},${i},1" ${i === n - 1 ? 'disabled' : ''} aria-label="Move ${what} down" title="Move this ${scope.toLowerCase()} down">▼ Down</button>${remove ? `<button class="remove" data-remove="${path}.${i}" aria-label="Remove ${what}">Remove</button>` : ''}</div><h3 class="card-title">${what}</h3>`;
}
function entry(e, path, i, n) {
  const name = nameOf(e) || `Entry ${i + 1}`;
  return `<div class="card">${controls('Entry', path.replace(/\.\d+$/, ''), i, n, name)}${visible(e, path, name)}${pageBreak(e, path, name)}${field('Title', e.title, path + '.title')}${field('Organisation / school', e.organisation, path + '.organisation')}<div class="row"><div>${field('Dates', e.dates, path + '.dates')}</div><div>${field('Location', e.location, path + '.location')}</div></div>${field('Description', e.description, path + '.description', true)}<label for="${fid(path + '.bullets')}">Achievement bullets (one per line)</label><textarea id="${fid(path + '.bullets')}" data-bullets="${path}">${esc((e.bullets || []).join('\n'))}</textarea></div>`;
}
function profileOptions() {
  return profiles.map(p => `<option value="${esc(p.id)}" ${p.id === profile ? 'selected' : ''}>${p.error ? '⚠ ' : ''}${esc(p.label)}${p.error ? ' — cannot be opened' : ''}</option>`).join('');
}
function renderProfiles() {
  const select = form.querySelector('[data-profile]');
  if (select) select.innerHTML = profileOptions();
}
function render() {
  const options = templates.map(t => `<option value="${t.id}" ${t.id === cv.template ? 'selected' : ''}>${t.label}</option>`).join('');
  const isSample = profile === 'sample';
  form.innerHTML = `<h2>Which CV</h2><label for="f-profile">Open CV</label><select id="f-profile" data-profile>${profileOptions()}</select>
<p class="hint">${isSample ? 'This is the example. Your edits are saved as <b>My CV</b> automatically.' : `Saved in <code>${esc((profiles.find(p => p.id === profile) || {}).file || '')}</code>.`}</p>
<div class="actions"><button class="secondary" onclick="newProfile()">Make a copy of this CV</button><button class="secondary" onclick="renameProfile()" ${isSample ? 'disabled' : ''}>Rename</button><button class="danger" onclick="deleteProfile()" ${isSample ? 'disabled' : ''}>Delete this CV</button></div>
${meta.hosted ? `<div class="card"><b>Your CVs are kept on this server</b> under <b>${esc(meta.person)}</b>. Use <b>Open a CV file…</b> to bring in a file (for example one ChatGPT wrote) and <b>Download backup</b> to keep a copy.<div class="actions" style="margin-bottom:0"><button class="secondary" onclick="downloadBackup()">Download backup</button></div></div>` : `<div class="card"><b>Your CV files are here:</b><br><code>${esc(meta.folder)}</code><div class="actions" style="margin-bottom:0"><button class="secondary" onclick="openFolder()">Open this folder</button></div><p class="hint" style="margin:8px 0 0">Any <code>.json</code> file you put in this folder shows up in the <b>Open CV</b> list within a few seconds. The file name becomes the CV name.</p></div>`}
<p class="hint">Want ChatGPT to draft one? Click <b>Copy example for ChatGPT</b>, paste it into the chat, save the answer as a <code>.json</code> file, then click <b>Open a CV file…</b> (or drop the file onto this window, or put it in the CV folder).</p>
<h2>Document style</h2><label for="f-template">Template</label><select id="f-template" data-template>${options}</select><p class="hint">The style changes presentation only; your content stays the same.</p>
<h2>About you</h2>${field('Full name', cv.person.name, 'person.name')}${field('Headline', cv.person.headline, 'person.headline')}${field('Short introduction', cv.person.summary, 'person.summary', true)}
<h2>Contact details</h2>${cv.contact.map((x, i) => `<div class="card">${controls('Contact', 'contact', i, cv.contact.length, nameOf(x) || `Contact ${i + 1}`)}${visible(x, 'contact.' + i, nameOf(x) || `Contact ${i + 1}`)}${field('Label', x.label, 'contact.' + i + '.label')}${field('Value', x.value, 'contact.' + i + '.value')}</div>`).join('')}<button class="secondary" data-add-contact>Add contact detail</button>
<h2>Sidebar</h2><p class="hint">Short lists such as skills and languages. In the modern style these appear as compact lines under the introduction.</p>${cv.sidebar_sections.map((x, i) => `<div class="card">${controls('Sidebar block', 'sidebar_sections', i, cv.sidebar_sections.length, nameOf(x) || `Sidebar block ${i + 1}`)}${visible(x, 'sidebar_sections.' + i, nameOf(x) || `Sidebar block ${i + 1}`)}${pageBreak(x, 'sidebar_sections.' + i, nameOf(x) || `Sidebar block ${i + 1}`)}${field('Heading', x.title, 'sidebar_sections.' + i + '.title')}<label for="${fid('sidebar_sections.' + i + '.items')}">Items (one per line)</label><textarea id="${fid('sidebar_sections.' + i + '.items')}" data-items="sidebar_sections.${i}">${esc((x.items || []).join('\n'))}</textarea></div>`).join('')}<button class="secondary" data-add-sidebar>Add sidebar block</button>
<h2>Main CV sections</h2><p class="hint">The tinted strip at the top of a card says what its buttons move: a whole <b>section</b>, or one <b>entry</b> inside it. Any section, entry or sidebar block can start on a fresh A4 page; on a computer you can also hover an entry in the preview and click <b>Next page</b>.</p>
${cv.sections.map((s, i) => `<section class="card">${controls('Section', 'sections', i, cv.sections.length, nameOf(s) || `Section ${i + 1}`, false)}${visible(s, 'sections.' + i, nameOf(s) || `Section ${i + 1}`)}<label class="toggle"><input type="checkbox" data-path="sections.${i}.page_break_before" aria-label="Start ${esc(nameOf(s) || `Section ${i + 1}`)} on a new page" ${s.page_break_before ? 'checked' : ''}> Start this section on a new page</label>${field('Section heading', s.title, 'sections.' + i + '.title')}<p class="hint">${s.type}</p>${s.entries.map((e, j) => entry(e, `sections.${i}.entries.${j}`, j, s.entries.length)).join('')}<button class="secondary" data-add="${i}">Add ${s.type} entry</button></section>`).join('')}
<p class="hint">CV Studio ${esc(meta.version)}${meta.person ? ` · editing as <b>${esc(meta.person)}</b> · <a href="#" onclick="leave();return false">switch person</a>` : ''}</p>`;
  bind();
}
function get(path) { return path.split('.').reduce((o, k) => o[k], cv); }
function set(path, value) { const p = path.split('.'), key = p.pop(), o = p.reduce((x, k) => x[k], cv); o[key] = value; }
// A text area that is shorter than its text scrolls inside itself, and then it swallows the wheel and
// the touch gesture so the editor will not scroll. Growing it to fit removes both problems.
function autosize(el) {
  el.style.height = 'auto';
  if (el.scrollHeight) el.style.height = (el.scrollHeight + el.offsetHeight - el.clientHeight) + 'px';
}
function sizeFields() { form.querySelectorAll('textarea').forEach(autosize); }
function bind() {
  form.querySelectorAll('textarea').forEach(el => { autosize(el); el.addEventListener('input', () => autosize(el)); });
  form.querySelectorAll('[data-path]').forEach(el => el.oninput = () => { set(el.dataset.path, el.type === 'checkbox' ? el.checked : el.value); changed(); });
  form.querySelector('[data-template]').onchange = e => { cv.template = e.target.value; changed(); };
  form.querySelector('[data-profile]').onchange = e => loadProfile(e.target.value);
  form.querySelectorAll('[data-bullets]').forEach(el => el.oninput = () => { get(el.dataset.bullets).bullets = el.value.split('\n').filter(Boolean); changed(); });
  form.querySelectorAll('[data-items]').forEach(el => el.oninput = () => { get(el.dataset.items).items = el.value.split('\n').filter(Boolean); changed(); });
  form.querySelectorAll('[data-remove]').forEach(b => b.onclick = () => { const p = b.dataset.remove.split('.'), idx = +p.pop(), list = get(p.join('.')), [item] = list.splice(idx, 1); undoStack.push({list: p.join('.'), idx, item}); render(); changed(); tell(`Removed “${esc(item.title || item.label || item.value || 'item')}”.<button onclick="undo()">Undo</button>`); });
  form.querySelectorAll('[data-move]').forEach(b => b.onclick = () => { const [path, i, d] = b.dataset.move.split(','), list = get(path), from = +i, to = from + +d; if (to < 0 || to >= list.length) return; [list[from], list[to]] = [list[to], list[from]]; undoStack.push({type: 'move', list: path, from, to}); render(); changed(); refocusMove(path, to, +d); });
  const addC = form.querySelector('[data-add-contact]'); if (addC) addC.onclick = () => { cv.contact.push({label: 'Website', value: '', visible: true}); render(); changed(); form.querySelector(`[data-path="contact.${cv.contact.length - 1}.value"]`).focus(); };
  const addS = form.querySelector('[data-add-sidebar]'); if (addS) addS.onclick = () => { cv.sidebar_sections.push({title: 'New block', visible: true, items: []}); render(); changed(); form.querySelector(`[data-path="sidebar_sections.${cv.sidebar_sections.length - 1}.title"]`).select(); };
  form.querySelectorAll('[data-add]').forEach(b => b.onclick = () => { cv.sections[+b.dataset.add].entries.push({title: 'New entry', organisation: '', dates: '', location: '', description: '', bullets: [], visible: true}); render(); changed(); });
}

// After the move the item sits at the end of the list as often as not, where the button that carried the
// keystroke is the disabled one and can hold no focus; the other direction is then the live one.
function refocusMove(path, to, d) {
  const at = way => form.querySelector(`[data-move="${path},${to},${way}"]`);
  const same = at(d);
  (same && !same.disabled ? same : at(-d))?.focus();
}
const undoStack = [];
function undo() {
  const u = undoStack.pop();
  if (!u) return;
  const list = get(u.list);
  if (u.type === 'move') [list[u.from], list[u.to]] = [list[u.to], list[u.from]];
  else list.splice(u.idx, 0, u.item);
  render(); changed(); hush(); ok(u.type === 'move' ? 'Move undone.' : 'Put back.');
}
document.addEventListener('keydown', e => { if ((e.ctrlKey || e.metaKey) && e.key === 'z' && !/INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName) && undoStack.length) { e.preventDefault(); undo(); } });
// Editing marks the CV dirty and schedules a save; re-rendering the form never does (that caused an endless save/redraw loop).
let previewTimer, saveTimer, dirty = false;
// openedStamp belongs to the content this page holds, and only ever changes together with it.
// otherStamp is set while someone else's version waits for the person's choice; nothing is saved until then.
// edits counts changes, so a slow reply can tell whether something was typed after its request left.
let openedStamp = null, otherStamp = null, edits = 0, saving = null, reloading = false;
// wanted is the CV most recently asked for; opening numbers the requests, so a slow older one is dropped.
// unanswered is a save, rename or delete whose reply never came: the server may or may not have done it.
let wanted = null, opening = 0, unanswered = null, gone = false;
let patience = 15000;  // milliseconds before a request that gets no answer is given up
// The open CV got a new name. A switch already under way still counts as wanting something else.
function openAs(id) { if (wanted === profile) wanted = id; profile = id; }
// A rename makes a reload of the open CV that is still on its way out of date: its reply names the old file.
function renamedTo(id) { if (wanted === profile) opening++; openAs(id); }
function ask(url, options = {}) { return fetch(url, {...options, signal: AbortSignal.timeout(patience)}); }
const where = () => meta.hosted ? 'on the server' : 'on this computer';
function changed() { if (gone) return; dirty = true; edits++; clearTimeout(saveTimer); if (otherStamp) heldBack(); else { status.textContent = 'Saving…'; saveTimer = setTimeout(save, 700); } updatePreview(); }
function heldBack() { status.textContent = 'Not saved — choose which version to keep.'; }
function stampOf(id) { return (profiles.find(p => p.id === id) || {}).mtime || null; }
function setOther(stamp) { otherStamp = stamp; document.querySelector('#conflict').classList.toggle('show', !!stamp); }
// One request that changes files at a time: a save that starts meanwhile waits, then uses the new stamp and name.
async function exclusive(work) {
  while (saving) await saving;
  const run = work().catch(() => fail('The server could not be reached. Your last changes may not be saved; click Save now to try again.'));
  saving = run;
  try { return await run; } finally { saving = null; }
}
// Someone else — usually the GPT through PUT /api/cv — rewrote the CV that is open here.
async function outsideChange(stamp) {
  if (wanted !== profile && !dirty) return;  // another CV is being opened; a reload of this one must not replace it
  if (dirty) { clearTimeout(saveTimer); setOther(stamp); heldBack(); return; }
  if (reloading) return;
  reloading = true;
  try { if (await loadProfile(profile, true)) tell('This CV was updated somewhere else (probably the GPT) and has been reloaded.'); }
  finally { reloading = false; }
}
async function keepMine() { openedStamp = otherStamp; setOther(null); await save(); }  // a third version is still asked about
async function useNewVersion() { setOther(null); dirty = false; if (await loadProfile(profile, true)) ok('The newer version is open.'); }
function updatePreview() {
  clearTimeout(previewTimer);
  previewTimer = setTimeout(async () => {
    const r = await fetch('/api/preview', json(cv));
    if (!r.ok) { fail(await r.text()); return; }
    preview.srcdoc = await r.text();
  }, 120);
}
preview.onload = () => { relayout(); addClickToEdit(); follow(lastPath, false); };
// Also run after the preview is unhidden on a narrow screen: while it was hidden every block measured
// zero high, which made addHandles() call them all "too long for one page".
function relayout() { paginate(); fitPreview(); addHandles(); }
const MM = 96 / 25.4, PAGE = 297 * MM;
function margins() { return (templates.find(t => t.id === cv.template) || {}).margins || {top: 0, right: 0, bottom: 0, left: 0}; }
// Screen preview of print pagination: blocks that would cross the bottom margin are pushed to the next page's
// top margin (what break-inside: avoid does in print), and explicit page breaks jump to the next page.
function paginate() {
  const doc = preview.contentDocument;
  if (!doc) return;
  const m = margins(), mt = m.top * MM, mb = m.bottom * MM, usable = PAGE - mt - mb;
  doc.querySelectorAll('.pushed').forEach(el => { el.classList.remove('pushed'); el.style.removeProperty('--push'); });
  doc.querySelectorAll('.page-break').forEach(el => el.style.setProperty('--push', '0px'));
  const scrollTop = () => doc.documentElement.scrollTop;
  // Only what the templates really declare break-inside: avoid on. Simulating it on blocks that print
  // happily splits (the masthead, the summary, the parts inside an entry) invented pushes that compounded.
  doc.querySelectorAll('.page-break, .sidebar-section, .main-section > h2, .entry, li').forEach(el => {
    const box = el.getBoundingClientRect(), top = box.top + scrollTop(), bottom = top + box.height;
    if (!box.height || el.parentElement?.closest('.pushed')) return;  // already carried down by its container
    const k = Math.floor(top / PAGE), pageTop = k * PAGE + mt, limit = (k + 1) * PAGE - mb;
    let push = 0;
    if (el.classList.contains('page-break') && top - pageTop > 1) push = (k + 1) * PAGE + mt - top;
    else if ((bottom > limit + 0.5 || top >= limit) && box.height <= usable) push = (k + 1) * PAGE + mt - top;
    if (push <= 0) return;
    // Print keeps a heading with what follows it (break-after: avoid): push the heading instead, the block follows.
    const prev = el.previousElementSibling;
    if (prev && prev.tagName === 'H2' && !prev.classList.contains('pushed')) {
      const ptop = prev.getBoundingClientRect().top + scrollTop();
      prev.classList.add('pushed'); prev.style.setProperty('--push', ((k + 1) * PAGE + mt - ptop) + 'px');
    } else { el.classList.add('pushed'); el.style.setProperty('--push', push + 'px'); }
  });
}
function fitPreview() {
  const doc = preview.contentDocument, m = margins();
  if (doc && doc.documentElement) {
    // The body's own height, not the scroll height: the iframe is resized to the last count, which then
    // props the scroll height up and the number could only ever grow.
    const height = doc.body.getBoundingClientRect().height, pages = Math.max(1, Math.ceil((height - 2) / PAGE));
    preview.style.height = (pages * PAGE) + 'px';
    document.querySelector('#pagecount').textContent = pages === 1 ? '1 page' : `${pages} pages — the red lines show where pages end`;
    const band = 'rgba(214,98,106,.07)', mt = m.top * MM, mb = m.bottom * MM;
    document.querySelector('.guides').style.background = `repeating-linear-gradient(to bottom, ${band} 0, ${band} ${mt}px, transparent ${mt}px, transparent ${PAGE - mb}px, ${band} ${PAGE - mb}px, ${band} ${PAGE - 1}px, #d6626a ${PAGE - 1}px, #d6626a ${PAGE}px)`;
  }
  const available = preview.closest('.preview').clientWidth - 36, scale = Math.min(1, available / sheet.offsetWidth);
  sheet.style.transform = `scale(${scale})`;
  sheet.style.marginBottom = (sheet.offsetHeight * (scale - 1)) + 'px';
}
// Clicking a part of the CV opens the matching fields in the editor.
function editFrom(path) {
  const first = form.querySelector(`[data-path="${path}.title"], [data-path="${path}.name"], [data-path="${path}.value"], [data-path="${path}.label"], [data-path^="${path}."]:not([type=checkbox]), [data-items="${path}"]`);
  if (!first) return;
  document.body.classList.remove('show-preview'); const t = document.querySelector('.viewtoggle'); if (t) t.textContent = '👁 Show the CV';
  sizeFields();  // the editor was hidden, so nothing in it could be measured
  first.scrollIntoView({block: 'center', behavior: 'smooth'}); first.focus({preventScroll: true});
}
// Narrow screens show either the editor or the preview; whichever reappears has to be measured again.
function toggleView(button) {
  const showing = document.body.classList.toggle('show-preview');
  button.textContent = showing ? '✎ Back to editing' : '👁 Show the CV';
  relayout(); sizeFields();
}
function addClickToEdit() {
  const doc = preview.contentDocument;
  if (!doc) return;
  doc.querySelectorAll('[data-cv]').forEach(el => { el.style.cursor = 'text'; el.title = el.title || 'Click to edit this in the form'; });
  doc.body.addEventListener('click', e => { if (e.target.closest('.cv-handle, a')) return; const el = e.target.closest('[data-cv]'); if (el) { e.preventDefault(); editFrom(el.dataset.cv); } });
}
// Page-break handles inside the preview: hover an entry (or sidebar block) and move it to the next page; split entries are flagged.
function addHandles() {
  const doc = preview.contentDocument;
  if (!doc || !doc.body.getBoundingClientRect().height) return;  // hidden preview: nothing can be measured yet
  const pageHeight = PAGE;
  let splits = 0;
  doc.querySelectorAll('.cv-handle').forEach(b => b.remove());  // safe to run again after a relayout
  doc.querySelectorAll('.entry[data-cv], .sidebar-section[data-cv]').forEach(el => {
    const path = el.dataset.cv, item = get(path), on = !!item.page_break_before;
    const push = parseFloat(el.style.getPropertyValue('--push')) || 0;
    const box = el.getBoundingClientRect(), top = box.top + doc.documentElement.scrollTop + push, bottom = top + box.height - push;
    const split = !on && box.height > 0 && Math.floor(top / pageHeight) !== Math.floor((bottom - 1) / pageHeight);
    el.classList.toggle('cv-split', split);
    if (split) splits++;
    const b = doc.createElement('button');
    b.className = 'cv-handle' + (on ? ' on' : '');
    b.textContent = on ? '↥ Undo break' : split ? '↧ Too long — next page' : '↧ Next page';
    b.title = split ? 'This entry runs over a page end. Moving it only changes where the page ends; your text stays the same.'
                    : 'This only changes where the page ends; your text stays the same.';
    b.onclick = e => { e.preventDefault(); set(path + '.page_break_before', !on); lastPath = path; render(); changed(); };
    el.appendChild(b);
  });
  const count = document.querySelector('#pagecount');
  if (splits) count.textContent += ` · ${splits} ${splits === 1 ? 'entry is' : 'entries are'} too long for one page (dashed); shorten it or move it.`;
}
// The preview follows the field being edited: scroll to and outline the matching part of the CV.
let lastPath = '';
function follow(path, smooth = true) {
  if (!path) return;
  lastPath = path;
  const doc = preview.contentDocument;
  if (!doc) return;
  let el = null, parts = path.split('.');
  while (parts.length && !el) { el = doc.querySelector(`[data-cv="${parts.join('.')}"]`); parts.pop(); }
  doc.querySelectorAll('.cv-focus').forEach(x => x.classList.remove('cv-focus'));
  if (!el) return;
  el.classList.add('cv-focus');
  const pane = document.querySelector('.preview'), scale = sheet.getBoundingClientRect().width / sheet.offsetWidth;
  const top = sheet.offsetTop + (el.getBoundingClientRect().top + (parseFloat(el.style.getPropertyValue('--push')) || 0)) * scale - 60;
  if (top < pane.scrollTop || top + el.offsetHeight * scale > pane.scrollTop + pane.clientHeight - 60) pane.scrollTo({top: Math.max(0, top), behavior: smooth ? 'smooth' : 'auto'});
}
form.addEventListener('focusin', e => follow(e.target.dataset.path || e.target.dataset.bullets || e.target.dataset.items));
window.addEventListener('resize', fitPreview);

async function reloadProfiles() { profiles = await ask('/api/profiles').then(r => r.json()); profiles.forEach(p => known.add(p.id)); renderProfiles(); }
// True when the CV is open. Until then the page keeps what it holds, with the stamp that belongs to it.
async function loadProfile(id, quiet = false) {
  const mine = ++opening;
  wanted = id;
  const superseded = () => mine !== opening;
  const abandon = () => { wanted = profile; if (gone) closeDeleted(); else renderProfiles(); return false; };
  if (!await settled()) return superseded() ? false : abandon();
  if (superseded()) return false;
  const at = edits;
  let r, stamp, loaded, why;
  try {
    await reloadProfiles();  // the stamp is read before the content, so it can only ever look older, never newer
    stamp = stampOf(id);
    r = await ask('/api/cv?profile=' + encodeURIComponent(id));
    if (r.ok) loaded = await r.json(); else why = await r.text();
  } catch {
    if (superseded()) return false;
    fail('The CV could not be opened because the server could not be reached. Try again in a moment.'); return abandon();
  }
  if (superseded()) return false;
  if (!r.ok) {
    const info = profiles.find(p => p.id === id) || {};
    fail(`${info.file || id} cannot be opened.\n${why}\n\nFix the file and save it; this page notices the change by itself. If ChatGPT wrote it, paste this message back to ChatGPT and ask for a corrected file.`);
    return abandon();
  }
  if (edits !== at || saving) return loadProfile(id, quiet);  // something was typed meanwhile: save that first
  undoStack.length = 0;  // the stack holds paths into the CV that is being closed
  setOther(null); problem.classList.remove('show');
  cv = loaded; profile = wanted = id; openedStamp = stamp; unanswered = null; gone = false; render(); updatePreview(); hush();
  if (!quiet) ok(`Opened ${meta.hosted ? 'from the server' : 'from this computer'}.`);
  return true;
}
async function save() {
  clearTimeout(saveTimer);
  if (gone) return;  // the CV on screen was deleted; saving would write it again
  if (saving) { await saving; return dirty ? save() : undefined; }
  if (otherStamp) { heldBack(); return; }
  await exclusive(writeCV);
}
// Finds out what became of a request that got no answer, before anything else is written: otherwise a
// save or rename that did arrive is taken for someone else's change, or is made a second time.
async function reconcile() {
  if (!unanswered) return;
  const {body, before, stamp, deleting} = unanswered;
  await reloadProfiles();
  const here = profiles.find(p => p.id === profile);
  if (deleting) {
    if (here) tell('The CV was not deleted. Try again.');
    else {
      forgetDeleted();
      const asked = opening;
      if (wanted === profile) setTimeout(() => openAfterDelete(asked));  // after this request is over
    }
  } else if (body === undefined) {  // a rename keeps the file's stamp
    const moved = !here && profiles.find(p => p.mtime === stamp);
    if (moved) { renamedTo(moved.id); render(); }
    else if (here) tell('The CV was not renamed. Try again.');
  } else {
    // Saving the example makes a new CV, so then the one to look for is a CV that was not there before.
    const candidates = profile === 'sample' ? profiles.filter(p => !before.includes(p.id) && !p.error) : here ? [here] : [];
    for (const p of candidates) {
      const r = await ask('/api/cv?profile=' + encodeURIComponent(p.id));
      // Only "there is no such readable CV" answers the question; any other failure leaves it open.
      if (!r.ok && r.status !== 404) throw new Error('check failed');
      if (!r.ok || JSON.stringify(await r.json()) !== body) continue;
      const switched = p.id !== profile;
      openAs(p.id); openedStamp = p.mtime;
      if (switched) render();
      break;
    }
  }
  unanswered = null;
}
async function writeCV() {
  await reconcile();
  if (gone) return;
  const at = edits, body = JSON.stringify(cv), headers = {'Content-Type': 'application/json'};
  if (openedStamp) headers['If-Unmodified-Since'] = String(openedStamp);  // never overwrite a version this page has not seen
  const sent = {body, before: profiles.map(p => p.id)};
  let r, d;
  try {
    r = await ask('/api/cv?profile=' + encodeURIComponent(profile), {method: 'PUT', headers, body});
    if (r.status >= 500) throw new Error('no usable reply');  // a gateway error says nothing about the write
    d = await r.json();
  } catch (error) { unanswered = sent; throw error; }
  if (r.status === 409) { outsideChange(d.mtime); return; }
  if (!r.ok) { fail('Not saved yet: ' + d.errors.join(' ')); return; }
  openedStamp = d.mtime || null;
  if (edits === at) dirty = false;
  const switched = d.profile !== profile;
  openAs(d.profile);
  await reloadProfiles();
  if (switched) render();
  if (!dirty) ok(`Saved ${where()} at ` + new Date().toLocaleTimeString([], {hour: '2-digit', minute: '2-digit'}) + '.');
}
// False when the open CV still has unsaved changes; the page is already saying why.
async function settled() { if (dirty || saving) await save(); return !dirty; }
async function createProfile(name, data) {
  const r = await fetch('/api/profiles', json({name, cv: data}));
  if (!r.ok) { fail(await r.text()); return false; }
  const created = (await r.json()).profile;
  await reloadProfiles();
  return loadProfile(created, true);
}
async function newProfile() {
  const current = (profiles.find(p => p.id === profile) || {}).label || 'My CV';
  const name = prompt('Name for the copy', current === 'Example CV' ? 'My CV 2' : current + ' 2');
  if (!name) return;
  if (!await settled()) return;
  if (await createProfile(name, cv)) ok('Copy saved. You are now editing the copy.');
}
async function renameProfile() {
  const info = profiles.find(p => p.id === profile) || {};
  const name = prompt('New name for this CV', info.label || '');
  if (!name || name === info.label) return;
  if (!await settled()) return;
  await exclusive(async () => {
    await reconcile();
    if (gone) return;
    let r, renamed;
    try {
      r = await ask('/api/rename', json({profile, name}));
      if (r.status >= 500) throw new Error('no usable reply');  // a gateway error says nothing about the rename
      renamed = r.ok ? (await r.json()).profile : await r.text();
    } catch (error) { unanswered = {stamp: openedStamp}; throw error; }
    if (!r.ok) { fail(renamed); return; }
    renamedTo(renamed); await reloadProfiles(); render(); ok('Renamed.');
  });
}
async function deleteProfile() {
  const info = profiles.find(p => p.id === profile) || {};
  if (!confirm(`Delete "${info.label}" (${info.file})? This cannot be undone.`)) return;
  const removed = profile, asked = opening;
  const deleted = await exclusive(async () => {
    await reconcile();
    if (gone) return false;
    if (profile !== removed) { fail('This CV was renamed meanwhile, so nothing was deleted. Try again.'); return false; }
    let r;
    try {
      r = await ask('/api/cv?profile=' + encodeURIComponent(removed), {method: 'DELETE'});
      if (r.status >= 500) throw new Error('no usable reply');  // a gateway error says nothing about the delete
    } catch {  // the list of CVs says what happened; until it answers, nothing is written
      unanswered = {stamp: openedStamp, deleting: true};
      await reconcile();
      return false;
    }
    if (!r.ok) {
      const why = await r.text();
      unanswered = {stamp: openedStamp, deleting: true};  // nothing is written until the list says it is still there
      await reloadProfiles();
      if (profiles.some(p => p.id === removed)) { unanswered = null; fail(why); return false; }  // else it was already gone
    }
    forgetDeleted();
    return true;
  });
  if (deleted) await openAfterDelete(asked);
}
// A save still waiting would write the deleted file again.
function forgetDeleted() { clearTimeout(saveTimer); gone = true; dirty = false; unanswered = null; setOther(null); }
async function openAfterDelete(asked) {
  await reloadProfiles().catch(() => {});
  if (opening !== asked) return;  // another CV was picked meanwhile; that one is what gets opened
  for (const next of [profiles.some(p => p.id === 'my-cv') ? 'my-cv' : 'sample', 'sample']) {
    const mine = opening + 1;
    if (await loadProfile(next, true)) { ok('Deleted.'); return; }
    if (opening !== mine) return;  // the person asked for another CV meanwhile
  }
  closeDeleted();
}
// Nothing can be opened in place of a deleted CV, so it must not stay on the screen as if it still existed.
function closeDeleted() {
  clearTimeout(previewTimer);
  form.innerHTML = '<p class="hint">That CV was deleted, and no other was opened. Reload the page to go on.</p>';
  preview.srcdoc = ''; document.querySelector('#pagecount').textContent = '';
}
async function leave() {
  if (!await settled() && !confirm('Your last changes are not saved. Leave anyway?')) return;
  dirty = false; await fetch('/api/leave', {method: 'POST'}); location.href = '/';
}
window.addEventListener('beforeunload', e => { if (dirty) e.preventDefault(); });
function downloadBackup() { downloadBlob(new Blob([JSON.stringify(cv, null, 2)], {type: 'application/json'}), ((profiles.find(p => p.id === profile) || {}).label || 'CV').replace(/[^a-z0-9]+/gi, '-') + '.json'); }
async function openFolder() {
  const r = await fetch('/api/open-folder', {method: 'POST'});
  if (r.ok) ok('Folder opened: ' + await r.text() + ' — any .json file you put there appears in the Open CV list.'); else fail(await r.text());
}
async function importFile(file) {
  if (!file) return;
  let imported;
  try { imported = JSON.parse(await file.text()); }
  catch (error) { fail(`${file.name} is not valid JSON: ${error.message}\n\nIf ChatGPT wrote it, paste this message back and ask for the complete corrected file.`); return; }
  const r = await fetch('/api/preview', json(imported));
  if (!r.ok) { fail(`${file.name} cannot be used: ${await r.text()}`); return; }
  if (!await settled()) return;
  if (await createProfile(file.name, imported)) ok(`${file.name} opened and saved as its own CV.`);
}
document.querySelector('#backup-file').onchange = e => { importFile(e.target.files[0]); e.target.value = ''; };
document.addEventListener('dragover', e => { e.preventDefault(); document.body.classList.add('dragging'); });
document.addEventListener('dragleave', e => { if (!e.relatedTarget) document.body.classList.remove('dragging'); });
document.addEventListener('drop', e => { e.preventDefault(); document.body.classList.remove('dragging'); importFile(e.dataTransfer.files[0]); });

async function copyForChat() {
  const text = `I am making a CV. Below is (1) my background and (2) a CV in JSON form that shows the exact structure to use.
Please write my CV in that JSON structure: keep every field name and the "template" value exactly as they are, replace the example text with my real details, keep "visible": true, and write concise achievement bullets that start with an action and state a result. If something is unknown, write "Add ..." so I can fill it in. Answer with the complete JSON only, no other text, so I can save it as a .json file.

(1) MY BACKGROUND — paste your old CV, LinkedIn text or a job advert here:
...

(2) STRUCTURE:
` + JSON.stringify(cv, null, 2);
  try { await navigator.clipboard.writeText(text); ok('Copied. Paste it into ChatGPT, then save the answer as a .json file and click "Open a CV file…".'); }
  catch { downloadBlob(new Blob([text], {type: 'text/plain'}), 'cv-for-chatgpt.txt'); ok('Saved as cv-for-chatgpt.txt in your Downloads. Paste its contents into ChatGPT.'); }
}
const PLACEHOLDER = /^(add |your |write |describe |briefly |start each|use a second|skill (one|two|three|four)|language (one|two)|job title$|organisation$|degree or qualification|school or university|relevant project|city, country|new entry$|emphasise |showcase |quantify |add a )|example\.com|\+00 000|XX/i;
function placeholders() {
  const found = [];
  const walk = (v, where) => { if (typeof v === 'string') { if (PLACEHOLDER.test(v.trim())) found.push(`${where}: “${v.trim().slice(0, 40)}${v.trim().length > 40 ? '…' : ''}”`); } else if (Array.isArray(v)) v.forEach((x, i) => walk(x, where)); else if (v && typeof v === 'object') Object.entries(v).forEach(([k, x]) => walk(x, k === 'title' || k === 'name' ? where : (where ? where + ' › ' : '') + k.replace(/_/g, ' '))); };
  walk({person: cv.person, contact: cv.contact, sidebar: cv.sidebar_sections, sections: cv.sections}, '');
  return found;
}
async function savePDF() {
  const left = placeholders();
  if (left.length && !confirm(`${left.length} place${left.length === 1 ? '' : 's'} still contain${left.length === 1 ? 's' : ''} example text:\n\n${left.slice(0, 8).join('\n')}${left.length > 8 ? '\n…' : ''}\n\nMake the PDF anyway?`)) { fail('Example text left: ' + left.join(' · ')); return; }
  if (dirty) await save();
  const r = await fetch('/api/pdf', json(cv));
  if (r.ok) { downloadBlob(await r.blob(), fileName('pdf')); ok('PDF saved to your Downloads.'); return; }
  fail('The PDF could not be made directly: ' + await r.text());
  tell('In the print window: <b>Printer</b> = Save as PDF (or Microsoft Print to PDF) · <b>Paper</b> = A4 · <b>Margins</b> = Default · <b>Background graphics</b> on (under More settings) · then Save.<button onclick="hush()">Got it</button>');
  preview.contentWindow.focus(); preview.contentWindow.print();
}
function fileName(kind) { return (cv.person.name || 'CV').trim().replace(/[^a-z0-9]+/gi, '-') + '-CV.' + kind; }
function downloadBlob(blob, name) { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; a.click(); URL.revokeObjectURL(a.href); }
async function downloadFile(kind) {
  const r = await fetch('/api/' + kind, json(cv));
  if (!r.ok) { fail(await r.text()); return; }
  downloadBlob(await r.blob(), fileName(kind));
}

// Notice CV files that appear or change in the folder while the page is open.
let known = new Set();
async function watchFolder() {
  try {
    const asked = openedStamp;
    const latest = await ask('/api/profiles').then(r => r.json());
    // The server answers again, so send what is waiting. This also settles whether the lost request arrived,
    // which has to be known before a changed or new file is put down to someone else.
    if (unanswered && wanted === profile && !otherStamp && !saving) return dirty ? save() : exclusive(async () => { await reconcile(); if (!gone) ok('The server answers again.'); });
    const fresh = latest.filter(p => !known.has(p.id) && p.id !== 'sample');
    const removed = profiles.filter(p => !latest.some(q => q.id === p.id));
    const broke = latest.filter(p => p.error && !(profiles.find(q => q.id === p.id) || {}).error);
    const fixed = latest.filter(p => !p.error && (profiles.find(q => q.id === p.id) || {}).error);
    profiles = latest; latest.forEach(p => known.add(p.id)); renderProfiles();
    const open = latest.find(p => p.id === profile);
    // A list requested before this page's own save finished says nothing about anyone else.
    if (open && !open.error && open.mtime && openedStamp && openedStamp === asked && open.mtime !== openedStamp && !otherStamp && !saving) {
      return outsideChange(open.mtime);
    }
    if (fresh.length) {
      const p = fresh[0];
      if (p.error) fail(`New file found: ${p.file}\n${p.error}\n\nFix the file and save it; it is checked again automatically.`);
      else tell(`New CV file found: <b>${esc(p.file)}</b><button onclick="loadProfile('${esc(p.id)}');hush()">Open it</button>`);
    } else if (fixed.length) {
      const p = fixed[0]; problem.classList.remove('show');
      tell(`${esc(p.file)} is fine now.<button onclick="loadProfile('${esc(p.id)}');hush()">Open it</button>`);
    } else if (broke.length) {
      fail(`${broke[0].file} changed and cannot be opened any more.\n${broke[0].error}`);
    } else if (removed.some(p => p.id === profile)) {
      fail(`The file for this CV (${removed.find(p => p.id === profile).file}) was removed while it was open. Save now to write it again, or open another CV.`);
    }
  } catch {}
}

const initial = JSON.parse(document.querySelector('#initial').textContent);
meta = initial.meta;
profiles = initial.profiles; templates = initial.templates; profile = meta.profile; cv = initial.cv;
openedStamp = stampOf(profile);
profiles.forEach(p => known.add(p.id));
preview.srcdoc = initial.preview; render();
wanted = profile;
if (meta.hosted) document.querySelector('#where').textContent = 'Your CVs are kept on this server.';
ok(profile === 'sample' ? 'Ready. This is the example CV; start typing and your version is saved automatically.' : meta.hosted ? 'Ready — your changes are saved on the server.' : 'Ready — saved changes stay on this computer.');
setInterval(watchFolder, 2500);
