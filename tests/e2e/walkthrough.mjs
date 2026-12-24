// Drives the real editor through the onboarding path and fails loudly if any step regresses.
// Run with `make e2e` from the project root. Uses a scratch copy of the content folder.
import { chromium } from 'playwright';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const port = 8790 + Math.floor(Math.random() * 100);
const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'cv-studio-e2e-'));
const server = spawn(`${process.env.PYTHON || 'python3'} server.py --port ${port}`, { cwd: root, shell: true, env: { ...process.env, CV_STUDIO_CONTENT: scratch }, stdio: 'inherit' });
const failures = [];
const expect = (label, condition, detail = '') => { console.log(`${condition ? 'ok  ' : 'FAIL'} ${label}${detail ? ' — ' + detail : ''}`); if (!condition) failures.push(label); };
const sample = JSON.parse(fs.readFileSync(path.join(root, 'content', 'cv.sample.json'), 'utf8'));
const downloads = fs.mkdtempSync(path.join(os.tmpdir(), 'cv-studio-downloads-'));
const chatgptFile = path.join(downloads, 'cv (1).json');
fs.writeFileSync(chatgptFile, JSON.stringify({ ...sample, person: { ...sample.person, name: 'Imported Person' } }));

try {
  await new Promise(r => setTimeout(r, 1500));
  const browser = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : {});
  const page = await browser.newPage({ viewport: { width: 1400, height: 900 }, acceptDownloads: true });
  const errors = []; page.on('pageerror', e => errors.push(String(e)));
  const remoteRequests = [];
  const localOrigin = `http://127.0.0.1:${port}`;
  page.on('request', request => { if (!request.url().startsWith(localOrigin)) remoteRequests.push(request.url()); });
  page.on('dialog', d => d.accept());
  const status = () => page.locator('#status').innerText();
  await page.goto(`http://127.0.0.1:${port}/`);
  expect('ordinary fields are labelled', await page.getByLabel('Full name').count() === 1);
  expect('repeat controls name their entry', await page.getByRole('button', { name: 'Remove Email' }).count() === 1);

  // Typing saves without re-rendering the form or losing focus.
  await page.locator('[data-path="person.name"]').fill('Test Person'); await page.waitForTimeout(1200);
  expect('autosave', (await status()).startsWith('Saved on this computer'));
  let renders = 0; await page.exposeFunction('bump', () => renders++);
  await page.evaluate(() => new MutationObserver(() => bump()).observe(document.querySelector('#form'), { childList: true }));
  await page.locator('[data-path="person.headline"]').focus(); await page.keyboard.type(' x'); await page.waitForTimeout(2500);
  expect('no re-render loop', renders === 0, `re-renders: ${renders}`);
  expect('focus kept', (await page.evaluate(() => document.activeElement.dataset.path)) === 'person.headline');

  // Importing a file names the CV after the file, with no prompt.
  await page.locator('#backup-file').setInputFiles(chatgptFile); await page.waitForTimeout(1200);
  expect('import names CV after file', (await page.locator('[data-profile]').inputValue()) === 'cv (1)');

  // Export the imported CV through the visible nontechnical-user path and
  // confirm it is self-contained output for the same local profile.
  const [htmlDownload] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Download HTML' }).click(),
  ]);
  const htmlPath = path.join(downloads, 'exported-cv.html');
  await htmlDownload.saveAs(htmlPath);
  const exportedHtml = fs.readFileSync(htmlPath, 'utf8');
  expect('HTML export carries the imported profile', exportedHtml.includes('Imported Person'));
  expect('HTML export embeds its stylesheet', exportedHtml.includes('<style'));

  // A broken file dropped into the folder is reported with the reason; fixing it is noticed.
  const dropped = path.join(scratch, 'profiles', 'From ChatGPT.json');
  fs.writeFileSync(dropped, '{"template": "classic-two-column", "person": {}'); await page.waitForTimeout(3500);
  expect('broken file explained', (await page.locator('#problem').innerText()).includes('not valid JSON'));
  fs.writeFileSync(dropped, JSON.stringify(sample)); await page.waitForTimeout(3500);
  expect('fixed file noticed', (await page.locator('#notice').innerText()).includes('is fine now'));

  // Preview follows the field being edited and paginates within the margins.
  await page.locator('[data-path="sections.2.entries.0.title"]').focus(); await page.waitForTimeout(800);
  expect('preview follows editing', (await page.evaluate(() => document.querySelector('#preview').contentDocument.querySelector('.cv-focus')?.dataset.cv)) === 'sections.2.entries.0');
  await page.evaluate(() => { const s = cv.sections[1]; s.entries = [...s.entries, ...s.entries, ...s.entries, ...s.entries, ...s.entries, ...s.entries]; render(); changed(); }); await page.waitForTimeout(1500);
  const crossing = await page.evaluate(() => { const d = document.querySelector('#preview').contentDocument, PAGE = 297 * 96 / 25.4, m = templates.find(t => t.id === cv.template).margins, mt = m.top * 96 / 25.4, mb = m.bottom * 96 / 25.4; let n = 0; for (const e of d.querySelectorAll('.entry, .main-section > h2, li')) { const push = parseFloat(e.style.getPropertyValue('--push')) || 0, r = e.getBoundingClientRect(), top = r.top + d.documentElement.scrollTop + push, bottom = top + r.height - push, k = Math.floor(top / PAGE); if (r.height && bottom > (k + 1) * PAGE - mb + 0.5 && r.height <= PAGE - mt - mb) n++; } return n; });
  expect('nothing crosses the bottom margin', crossing === 0, `crossing: ${crossing}`);
  expect('multi-page count shown', /\d+ pages/.test(await page.locator('#pagecount').innerText()));

  // Every template renders and Save as PDF falls back to the print dialog when there is no helper.
  for (const id of await page.evaluate(() => templates.map(t => t.id))) {
    await page.locator('[data-template]').selectOption(id); await page.waitForTimeout(1000);
    expect(`template ${id} renders`, (await page.frameLocator('#preview').locator('h1').innerText()).includes('Test Person') || (await page.frameLocator('#preview').locator('h1').innerText()).length > 0);
  }
  await page.route('**/api/pdf', r => r.fulfill({ status: 503, body: 'no helper' }));
  await page.evaluate(() => { document.querySelector('#preview').contentWindow.print = () => window.__printed = true; });
  await page.locator('button', { hasText: 'Save as PDF' }).click(); await page.waitForTimeout(800);
  expect('print dialog fallback', await page.evaluate(() => window.__printed === true));

  // Remove + undo, reorder, rename.
  await page.locator('[data-remove="contact.0"]').click(); await page.locator('#notice button').click(); await page.waitForTimeout(300);
  expect('undo restores', (await page.evaluate(() => cv.contact[0].label)) === 'Email');

  // A CV rewritten elsewhere is never saved over before the person has chosen, whatever they click.
  await page.waitForTimeout(1500);
  const openId = await page.evaluate(() => profile), openPath = path.join(scratch, await page.evaluate(() => profiles.find(p => p.id === profile).file));
  const nameOnDisk = () => JSON.parse(fs.readFileSync(openPath, 'utf8')).person.name;
  const asked = () => page.getByRole('button', { name: 'Keep mine' }).isVisible();
  const outside = JSON.parse(fs.readFileSync(openPath, 'utf8')); outside.person.name = 'Written elsewhere';
  fs.writeFileSync(openPath, JSON.stringify(outside));
  await page.locator('[data-path="person.name"]').fill('Written here'); await page.waitForTimeout(1500);
  expect('conflict asks which version to keep', await asked() && nameOnDisk() === 'Written elsewhere');
  await page.locator('[data-remove="contact.0"]').click(); await page.locator('#notice button').click(); await page.waitForTimeout(200);
  expect('undo leaves the question open', await asked());
  await page.getByRole('button', { name: 'Save now' }).click(); await page.waitForTimeout(500);
  expect('Save now asks again instead of overwriting', await asked() && nameOnDisk() === 'Written elsewhere', nameOnDisk());
  await page.locator('[data-profile]').selectOption('From ChatGPT'); await page.waitForTimeout(800);
  expect('switching CV does not overwrite', nameOnDisk() === 'Written elsewhere' && (await page.evaluate(() => profile)) === openId, nameOnDisk());
  const before = fs.readdirSync(path.join(scratch, 'profiles')).length;
  await page.evaluate(() => { window.prompt = () => 'Copy during conflict'; return newProfile(); }); await page.waitForTimeout(300);
  expect('copying waits for the choice', fs.readdirSync(path.join(scratch, 'profiles')).length === before && await asked());
  await page.getByRole('button', { name: 'Keep mine' }).click(); await page.waitForTimeout(800);
  expect('Keep mine saves this version', nameOnDisk() === 'Written here', nameOnDisk());

  // Replies that are slow or fail must not lose either side's text.
  const writeOutside = name => fs.writeFileSync(openPath, JSON.stringify({ ...JSON.parse(fs.readFileSync(openPath, 'utf8')), person: { ...outside.person, name } }));
  const nameField = page.locator('[data-path="person.name"]');
  const slow = ms => async route => { const response = await route.fetch(); await new Promise(r => setTimeout(r, ms)); await route.fulfill({ response }); };
  const put = slow(1200);
  await page.route('**/api/cv?*', r => r.request().method() === 'PUT' ? put(r) : r.continue());
  await nameField.fill('First'); await page.waitForTimeout(900); await nameField.fill('First and second'); await page.waitForTimeout(4500);
  expect('a slow save does not conflict with itself', nameOnDisk() === 'First and second' && !(await asked()), nameOnDisk());
  await page.unroute('**/api/cv?*');

  await page.route('**/api/cv?*', r => r.request().method() === 'GET' ? r.fulfill({ status: 502, body: 'bad gateway' }) : r.continue());
  writeOutside('Outside, reload fails'); await page.waitForTimeout(3500);
  expect('a failed reload is not called a reload', !(await page.locator('#notice.show').allInnerTexts()).join('').includes('has been reloaded'));
  await page.locator('[data-path="person.headline"]').fill('typed after a failed reload'); await page.waitForTimeout(1500);
  expect('a failed reload does not lead to overwriting', nameOnDisk() === 'Outside, reload fails' && await asked());
  await page.unroute('**/api/cv?*');
  if (await asked()) await page.getByRole('button', { name: 'Use the new version' }).click();
  await page.waitForTimeout(800);
  expect('Use the new version opens it', (await nameField.inputValue()) === 'Outside, reload fails');

  const get = slow(1500);
  await page.route('**/api/cv?*', r => r.request().method() === 'GET' ? get(r) : r.continue());
  // Type only once the reload is on its way; how long that takes depends on where the folder watch is.
  const reload = () => page.waitForRequest(r => r.method() === 'GET' && r.url().includes('/api/cv?'));
  let started = reload(); writeOutside('Outside, slow reload'); await started;
  await nameField.fill('Typed during the reload'); await page.waitForTimeout(3000);
  expect('typing during a slow reload loses neither version', nameOnDisk() === 'Outside, slow reload' && (await nameField.inputValue()) === 'Typed during the reload' && await asked());
  await page.unroute('**/api/cv?*');
  if (await asked()) await page.getByRole('button', { name: 'Keep mine' }).click();
  await page.waitForTimeout(800);

  // Deleting straight after typing: the waiting save must not write the file again.
  const remove = slow(1000);
  await page.route('**/api/cv?*', r => r.request().method() === 'DELETE' ? remove(r) : r.continue());
  await page.evaluate(() => { cv.person.name = 'Late'; changed(); return deleteProfile(); }); await page.waitForTimeout(1000);
  expect('a deleted CV stays deleted', !fs.existsSync(openPath));
  // Requests that get no answer, or whose answer is lost, leave one CV and ask no question about the page's own change.
  await page.unroute('**/api/cv?*'); await page.waitForTimeout(500);
  await page.evaluate(() => { patience = 800; });
  const files = () => fs.readdirSync(path.join(scratch, 'profiles')).sort();
  const open = () => page.evaluate(() => profile);
  const onDisk = () => { try { return JSON.parse(fs.readFileSync(path.join(scratch, page_file), 'utf8')).person.name; } catch { return '(no such file)'; } };
  let page_file;
  const refresh = async () => { page_file = await page.evaluate(() => profiles.find(p => p.id === profile).file); };
  // The server does the work, the page hears nothing.
  const lose = async route => { await route.fetch(); await route.abort(); };
  const cvRoute = (method, handler) => page.route('**/api/cv?*', r => r.request().method() === method ? handler(r) : r.continue());

  await page.locator('[data-profile]').selectOption('sample'); await page.waitForTimeout(800);
  let count = files().length, lost = 0;
  await cvRoute('PUT', r => lost++ ? r.continue() : lose(r));
  await nameField.fill('First save, reply lost'); await page.waitForTimeout(6000); await refresh();
  expect('a lost first save of the example is retried into one CV', files().length === count + 1 && onDisk() === 'First save, reply lost' && !(await asked()), `${files().length - count} new`);
  await page.unroute('**/api/cv?*');

  let down = true;
  await cvRoute('PUT', r => down ? lose(r) : r.continue());
  await page.route('**/api/profiles', r => down ? r.abort() : r.continue());
  await nameField.fill('Sent'); await page.waitForTimeout(1500); await nameField.fill('Sent, then more'); await page.waitForTimeout(1500);
  down = false; await page.waitForTimeout(4000);
  expect('saving is retried, without asking about its own change', onDisk() === 'Sent, then more' && !(await asked()) && (await status()).startsWith('Saved'), onDisk());
  await page.unroute('**/api/cv?*'); await page.unroute('**/api/profiles');

  let hang = true;
  await cvRoute('PUT', r => hang ? (hang = false) : r.continue());  // the first one is simply never answered
  await nameField.fill('After a hung save'); await page.waitForTimeout(6000);
  expect('a save that is never answered does not block later ones', onDisk() === 'After a hung save', onDisk());
  await page.unroute('**/api/cv?*');

  count = files().length;
  await page.route('**/api/rename', lose);
  await page.evaluate(() => { window.prompt = () => 'Renamed once'; return renameProfile(); }); await page.waitForTimeout(4000);
  await page.unroute('**/api/rename');
  await nameField.fill('Typed after the rename'); await page.waitForTimeout(1500); await refresh();
  expect('a lost rename leaves one CV under the new name', files().length === count && (await open()) === 'Renamed once' && onDisk() === 'Typed after the rename', files().join());

  await page.evaluate(() => createProfile('Slow one', cv)); await page.evaluate(() => createProfile('Quick one', cv));
  await page.route('**/api/cv?profile=Slow*', slow(600));
  await page.evaluate(() => { loadProfile('Slow one'); return new Promise(r => setTimeout(r, 100)).then(() => loadProfile('Quick one')); }); await page.waitForTimeout(1500);
  expect('a slow open does not replace a newer one', (await open()) === 'Quick one', await open());
  await page.unroute('**/api/cv?profile=Slow*');
  await page.evaluate(() => loadProfile('Slow one')); await page.waitForTimeout(500); await refresh();
  await page.route('**/api/cv?profile=Slow*', slow(1500));
  started = reload();
  fs.writeFileSync(path.join(scratch, page_file), JSON.stringify({ ...sample, person: { ...sample.person, name: 'Changed elsewhere' } })); await started;
  await page.evaluate(() => loadProfile('Quick one')); await page.waitForTimeout(2500);
  expect('a slow reload does not replace a CV opened meanwhile', (await open()) === 'Quick one', await open());
  await page.unroute('**/api/cv?profile=Slow*');
  await page.evaluate(() => loadProfile('Slow one')); await page.waitForTimeout(800);

  // Typing and switching at once: the CV switched to still notices outside changes.
  await nameField.fill('Typed, then switched'); await page.evaluate(() => loadProfile('Quick one')); await page.waitForTimeout(800); await refresh();
  fs.writeFileSync(path.join(scratch, page_file), JSON.stringify({ ...sample, person: { ...sample.person, name: 'Agent wrote this' } }));
  await nameField.fill('Typed over it'); await page.waitForTimeout(3500);
  expect('a CV opened straight after typing still asks before overwriting', await asked() && onDisk() === 'Agent wrote this', onDisk());
  if (await asked()) await page.getByRole('button', { name: 'Use the new version' }).click();
  await page.waitForTimeout(800);
  await page.route('**/api/cv?profile=Slow*', r => r.request().method() === 'GET' ? slow(4000)(r) : r.continue());
  await refresh(); const left = page_file;
  await page.evaluate(() => { patience = 15000; });
  await nameField.fill('Typed before leaving');
  await page.evaluate(() => { loadProfile('Slow one'); }); await page.waitForTimeout(600);
  fs.writeFileSync(path.join(scratch, left), JSON.stringify({ ...sample, person: { ...sample.person, name: 'Agent wrote the one left' } })); await page.waitForTimeout(6000);
  expect('a change to the CV being left does not cancel the switch', (await open()) === 'Slow one', await open());
  await page.unroute('**/api/cv?profile=Slow*');
  await page.evaluate(() => { patience = 800; });

  // Another CV asked for while a delete cannot load anything: the deleted one still leaves the screen.
  await page.evaluate(() => createProfile('Doomed', cv));
  await page.route('**/api/cv?*', r => r.request().method() === 'GET' ? new Promise(done => setTimeout(done, 300)).then(() => r.fulfill({ status: 502, body: 'bad gateway' })) : r.continue());
  await page.evaluate(() => { deleteProfile(); setTimeout(() => loadProfile('Quick one'), 150); }); await page.waitForTimeout(3000);
  expect('a deleted CV leaves the screen even if another open was asked for meanwhile', await page.locator('#form input').count() === 0);
  await page.unroute('**/api/cv?*');
  await page.evaluate(() => loadProfile('Slow one')); await page.waitForTimeout(800);

  // A gateway error says nothing about whether the request was carried out.
  const gateway = { status: 502, body: 'bad gateway' };
  const rename = name => page.evaluate(n => { window.prompt = () => n; return renameProfile(); }, name);
  await page.evaluate(() => { patience = 15000; return createProfile('Gateway', cv); });
  let total = files().length;
  await page.route('**/api/rename', async r => { await r.fetch(); await r.fulfill(gateway); });
  await rename('Gateway renamed'); await page.waitForTimeout(3500);
  await page.unroute('**/api/rename');
  await nameField.fill('Typed after the gateway error'); await page.waitForTimeout(1500); await refresh();
  expect('a rename answered by a gateway error leaves one CV', files().length === total && (await open()) === 'Gateway renamed' && onDisk() === 'Typed after the gateway error', files().join());

  let checking = false, sent = 0;
  await page.route('**/api/cv?*', async r => {
    const method = r.request().method();
    if (method === 'PUT' && !sent++) { await lose(r); checking = true; }
    else if (method === 'GET' && checking) await r.fulfill(gateway);
    else await r.continue();
  });
  await nameField.fill('Sent once'); await page.waitForTimeout(1500); await nameField.fill('Sent once, then more'); await page.waitForTimeout(3500);
  checking = false; await page.waitForTimeout(4000);
  expect('a failed check after a lost save is made again', !(await asked()) && onDisk() === 'Sent once, then more', onDisk());
  await page.unroute('**/api/cv?*');
  if (await asked()) await page.getByRole('button', { name: 'Keep mine' }).click();
  await page.waitForTimeout(800);

  total = files().length;
  await page.route('**/api/cv?*', r => r.request().method() === 'GET' ? slow(2000)(r) : r.continue());
  await refresh();
  const reloading = page.waitForRequest(r => r.method() === 'GET' && r.url().includes('/api/cv?'));
  fs.writeFileSync(path.join(scratch, page_file), JSON.stringify({ ...sample, person: { ...sample.person, name: 'Changed before rename' } })); await reloading;
  await page.waitForTimeout(300); await rename('Renamed during reload'); await page.waitForTimeout(3500);
  expect('a rename during a slow reload stays on screen', (await open()) === 'Renamed during reload' && files().length === total, `${await open()} | ${files().join()}`);
  await page.unroute('**/api/cv?*');
  await page.evaluate(() => loadProfile('Renamed during reload')); await page.waitForTimeout(800);

  await page.route('**/api/cv?*', r => r.request().method() === 'DELETE' ? remove(r) : r.continue());
  await page.evaluate(() => { deleteProfile(); setTimeout(() => loadProfile('Quick one'), 200); }); await page.waitForTimeout(3000);
  expect('a CV picked while another is being deleted is the one opened', (await open()) === 'Quick one', await open());
  await page.unroute('**/api/cv?*');
  await page.evaluate(() => { patience = 800; return loadProfile('Slow one'); }); await page.waitForTimeout(800);

  await page.route('**/api/cv?*', r => r.request().method() === 'GET' ? r.fulfill({ status: 502, body: 'bad gateway' }) : r.continue());
  await page.evaluate(() => deleteProfile()); await page.waitForTimeout(3500);
  expect('a deleted CV leaves the screen when no other can be opened', await page.locator('#form input').count() === 0 && !files().some(f => f.startsWith('Slow one')), files().join());
  await page.getByRole('button', { name: 'Save now' }).click(); await page.waitForTimeout(500);
  expect('and Save now does not write it again', !files().some(f => f.startsWith('Slow one')));
  await page.unroute('**/api/cv?*');

  // A delete answered by a gateway error may or may not have happened: the list of CVs says which.
  const deleteAnswered = carriedOut => page.route('**/api/cv?*', async r => {
    if (r.request().method() !== 'DELETE') return r.continue();
    if (carriedOut) await r.fetch();
    await r.fulfill(gateway);
  });
  const make = name => page.evaluate(([n, data]) => { patience = 15000; return createProfile(n, data); }, [name, sample]);
  const typeName = name => page.evaluate(n => { cv.person.name = n; changed(); }, name);
  const exists = name => files().some(f => f.startsWith(name));

  await make('Delete applied');
  await deleteAnswered(true);
  await page.evaluate(() => deleteProfile()); await page.waitForTimeout(3500);
  const movedOn = (await open()) !== 'Delete applied';
  await typeName('Typed after the delete'); await page.waitForTimeout(3500);
  expect('a delete that was carried out despite a gateway error stays deleted', movedOn && !exists('Delete applied'), `${await open()} | ${files().join()}`);
  await page.unroute('**/api/cv?*'); await page.waitForTimeout(800);

  await make('Delete refused');
  await deleteAnswered(false);
  await page.evaluate(() => deleteProfile()); await page.waitForTimeout(1500);
  await page.unroute('**/api/cv?*');
  await typeName('Still editable'); await page.waitForTimeout(1500);
  const kept = fs.readFileSync(path.join(scratch, 'profiles', files().find(f => f.startsWith('Delete refused'))), 'utf8');
  expect('a delete that was not carried out leaves the CV open and saving', (await open()) === 'Delete refused' && kept.includes('Still editable'), await open());

  await make('Delete unchecked');
  let listDown = true;
  await page.route('**/api/profiles', r => listDown ? r.fulfill(gateway) : r.continue());
  await deleteAnswered(true);
  await page.evaluate(() => deleteProfile()); await page.waitForTimeout(500);
  await typeName('Typed while the list is unreachable'); await page.waitForTimeout(1500);
  const heldBack = !exists('Delete unchecked');
  listDown = false; await page.waitForTimeout(4000);
  expect('a delete that cannot be checked yet writes nothing and settles later', heldBack && !exists('Delete unchecked') && (await open()) !== 'Delete unchecked', `${await open()} | ${files().join()}`);
  await page.unroute('**/api/profiles'); await page.unroute('**/api/cv?*');

  await make('Delete already gone');
  await page.route('**/api/profiles', r => r.abort());  // so the page has not noticed yet
  fs.rmSync(path.join(scratch, 'profiles', files().find(f => f.startsWith('Delete already gone'))));
  await page.route('**/api/cv?*', async r => {
    if (r.request().method() === 'DELETE') await page.unroute('**/api/profiles');
    await r.continue();
  });
  await page.evaluate(() => deleteProfile()); await page.waitForTimeout(1500);
  await typeName('Typed after it was gone'); await page.waitForTimeout(1500);
  expect('a CV already gone when deleted is not written back', !exists('Delete already gone') && (await open()) !== 'Delete already gone', `${await open()} | ${files().join()}`);
  await page.unroute('**/api/cv?*');

  await make('Rename then delete');
  const slowRename = slow(1000);
  await page.route('**/api/rename', slowRename);
  await page.evaluate(() => { window.prompt = () => 'Renamed before delete'; renameProfile(); setTimeout(deleteProfile, 200); }); await page.waitForTimeout(2500);
  await typeName('Typed after the rename'); await page.waitForTimeout(1500);
  const renamedFile = files().find(f => f.startsWith('Renamed before delete'));
  expect('a delete overtaken by a rename deletes nothing and keeps saving', (await open()) === 'Renamed before delete' && !!renamedFile && fs.readFileSync(path.join(scratch, 'profiles', renamedFile), 'utf8').includes('Typed after the rename'), `${await open()} | ${files().join()}`);
  await page.unroute('**/api/rename');

  expect('no JS errors', errors.length === 0, errors.join(' | '));
  expect('local edit/import/export made no off-device requests', remoteRequests.length === 0, remoteRequests.join(' | '));
  await browser.close();
} finally {
  server.kill(); spawn('pkill', ['-f', `server.py --port ${port}`]);
  fs.rmSync(scratch, { recursive: true, force: true }); fs.rmSync(downloads, { recursive: true, force: true });
}
if (failures.length) { console.error(`\n${failures.length} step(s) failed: ${failures.join(', ')}`); process.exit(1); }
console.log('\nAll steps passed.');
