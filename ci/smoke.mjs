// Emulator smoke test (CI): drives the installed debug APK's WebView through Playwright's Android support.
// Checks the native bridge, plugins, live prices, self-test, saving, printing, and screenshots every main tab.
import { _android as android } from 'playwright-core';
import { writeFileSync, mkdirSync } from 'node:fs';
const PKG = 'com.blaq24.gsetracker', OUT = 'smoke-out'; mkdirSync(OUT, { recursive: true });
const R = { steps: [] }; const log = (k, v) => { R[k] = v; console.log(k, JSON.stringify(v).slice(0, 600)); };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const [device] = await android.devices(); if (!device) throw new Error('no device');
const sh = async c => (await device.shell(c)).toString().trim();
const shot = async n => { await device.screenshot({ path: `${OUT}/${n}.png` }); R.steps.push(n); };
const back = async () => { await sh('input keyevent 4'); await sleep(1500); };
const PW = 'smoke test passphrase';
let page;
const unlock = async () => { await page.evaluate(pw => { document.getElementById('vgPw').value = pw; document.getElementById('vgForm').requestSubmit(); }, PW);
  await page.waitForFunction(() => vault.unlocked && !document.documentElement.classList.contains('vault-locked'), null, { timeout: 60000 }); };
try {
  await sh(`am start -W -n ${PKG}/.MainActivity`);
  const wv = await device.webView({ pkg: PKG }, { timeout: 90000 });
  page = await wv.page();
  page.on('console', m => { if (m.type() === 'error') (R.console = R.console || []).push(m.text().slice(0, 300)); });
  page.on('pageerror', e => (R.pageErrors = R.pageErrors || []).push(String(e.message).slice(0, 300)));
  // first run: password, recovery key, empty vault
  await page.waitForFunction(() => typeof APP_VERSION !== 'undefined' && document.getElementById('vgPw2'), null, { timeout: 120000 });
  await shot('00-setup');
  log('locked', await page.evaluate(() => ({ appHidden: getComputedStyle(document.querySelector('.wrap')).display === 'none', unlocked: vault.unlocked })));
  await page.evaluate(pw => { document.getElementById('vgPw').value = pw; document.getElementById('vgPw2').value = pw; document.getElementById('vgForm').requestSubmit(); }, PW);
  await page.waitForFunction(() => document.getElementById('vgRk'), null, { timeout: 60000 }); await shot('00-recovery-key');
  await page.evaluate(() => { const k = document.getElementById('vgRk').textContent; document.getElementById('vgPw').value = k.slice(-4); document.getElementById('vgForm').requestSubmit(); });
  await page.waitForFunction(() => vault.unlocked && !document.documentElement.classList.contains('vault-locked'), null, { timeout: 60000 });
  // a phone starts view-only: an edit must not stick
  log('viewOnly', await page.evaluate(async () => { const on = viewOnly(); addTx('BUY'); transactions.push({ id: 1, date: '2026-10-01', ticker: 'GCB', type: 'BUY', shares: 1, price: 1 }); saveToStorage(); await new Promise(r => setTimeout(r, 1500)); return { on, tx: transactions.length }; }));
  // made-up sample records for the rest of the test
  await page.evaluate(async () => { _dev.viewOnly = false; _saveDev(); document.body.classList.remove('view-only');
    transactions.push(...[['MTNGH', 500, 4], ['GCB', 100, 20], ['SIC', 400, 1]].map(([ticker, shares, price], i) => ({ id: 101 + i, date: '2026-06-0' + (i + 1), ticker, type: 'BUY', shares, price, fees: 5, notes: 'sample', orderNumber: '', settlementDate: '' })));
    saveToStorage(); await vault.flush(); });
  await page.evaluate(() => lockNow()); await sleep(5000);
  await page.waitForFunction(() => document.getElementById('vgPw') && !vault.unlocked, null, { timeout: 60000 }); await shot('00-locked');
  await unlock();
  await sleep(8000);
  log('boot', await page.evaluate(() => ({ version: APP_VERSION, native: isNativeApp(), platform: Capacitor.getPlatform(), ua: navigator.userAgent, w: innerWidth, h: innerHeight, tx: transactions.length })));
  await shot('01-dashboard');
  log('plugins', await page.evaluate(() => ({ Filesystem: Capacitor.isPluginAvailable('Filesystem'), Share: Capacitor.isPluginAvailable('Share'), FileOpener: Capacitor.isPluginAvailable('FileOpener'), GsePrint: Capacitor.isPluginAvailable('GsePrint'), nativeFetch: typeof window.CapacitorWebFetch === 'function' })));
  log('liveApi', await page.evaluate(async () => { try { const t0 = Date.now(); const r = await fetch(API_URL); const j = await r.json(); return { ok: true, status: r.status, n: Array.isArray(j) ? j.length : null, ms: Date.now() - t0, sample: Array.isArray(j) ? j.slice(0, 2) : j }; } catch (e) { return { ok: false, err: String(e && e.message || e) }; } }));
  log('nativeHttpGithub', await page.evaluate(async () => { try { const r = await fetch('https://api.github.com/zen'); return { ok: r.ok, status: r.status, text: (await r.text()).slice(0, 80) }; } catch (e) { return { ok: false, err: String(e && e.message || e) }; } }));
  log('refresh', await page.evaluate(async () => { try { fetchGSEPrices(); } catch (e) { return String(e); } await new Promise(r => setTimeout(r, 12000)); return { quotes: Object.keys(allGSEData).length, status: (document.getElementById('apiMsg') || {}).textContent }; }));
  log('index', await page.evaluate(async () => { await syncIndex(true); const h = _ciHist(); return { closes: h.length, last: h[h.length - 1], msg: _ciSync.msg }; }));
  log('selfTest', await page.evaluate(() => runSelfTests().map(x => (x.ok ? 'PASS ' : 'FAIL ') + x.name + (x.ok ? '' : ' | got ' + x.got))));
  log('documentsWrite', await page.evaluate(async () => { try { const w = await _capPlugin('Filesystem').writeFile({ path: 'GSE Tracker/smoke.txt', data: btoa('hello'), directory: 'DOCUMENTS', recursive: true }); return { ok: true, uri: w.uri }; } catch (e) { return { ok: false, err: String(e && e.message || e) }; } }));
  await page.evaluate(() => { exportBackup(); }); await sleep(6000); await shot('02-backup-share-sheet');
  log('backupFiles', await sh('ls -la "/sdcard/Documents/GSE Tracker/"'));
  log('lastBackup', await page.evaluate(() => ({ last: vstore.getItem('gse-meta~lastBackup'), saved: lastSavedPath })));
  await back();
  await page.evaluate(() => { exportExcelReport(); }); await sleep(6000); await shot('03-excel-share-sheet'); await back();
  log('excelFiles', await sh('ls -la "/sdcard/Documents/GSE Tracker/"'));
  await page.evaluate(() => { printReport(); }); await sleep(8000); await shot('04-print-dialog');
  log('printingDuring', await page.evaluate(() => document.body.classList.contains('printing')));
  await back(); await sleep(2500);
  log('printingAfter', await page.evaluate(() => document.body.classList.contains('printing')));
  for (const t of ['port', 'tx', 'hpr', 'risk', 'dividends', 'watchlist', 'plan', 'fund']) {
    await page.evaluate(t => { showTab(t); window.scrollTo(0, 0); }, t); await sleep(t === 'fund' ? 6000 : 2500); await shot('10-tab-' + t);
    R['overflow_' + t] = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  }
  await page.evaluate(() => { showTab('dash'); openDataPanel(); }); await sleep(2500); await shot('20-data-panel');
  await page.evaluate(() => { const b = document.getElementById('gModalBody'); if (b) b.scrollTop = 99999; }); await sleep(1200); await shot('21-data-panel-bottom');
  await page.evaluate(() => closeModal());
  // nothing readable on disk: web storage and the app's safety copy
  log('plainOnDisk', await page.evaluate(async () => { await shadowSave(true); await new Promise(r => setTimeout(r, 1500)); const r = await _capPlugin('Filesystem').readFile({ path: 'gse-shadow.json', directory: 'DATA', encoding: 'utf8' });
    const all = Object.keys(localStorage).map(k => localStorage.getItem(k)).join('') + r.data; return { keys: Object.keys(localStorage), leak: ['MTNGH', 'sample', 'transactions'].filter(x => all.includes(x)), shadow: r.data.length }; }));
  log('noteCache', await page.evaluate(async () => { const FS = _capPlugin('Filesystem'); await FS.writeFile({ path: 'gse-note-x.pdf', data: btoa('x'), directory: 'CACHE' }); await clearOpenedNotes(); const r = await FS.readdir({ path: '', directory: 'CACHE' }); return r.files.filter(f => /^gse-note-/.test(f.name)).length; }));
  // persistence: add a transaction, kill the app 1.5 s later (before the WebView flushes localStorage), restart
  log('beforeKill', await page.evaluate(() => { transactions.push({ id: 999001, date: '2026-10-01', ticker: 'GCB', type: 'BUY', shares: 10, price: 39, fees: 1, notes: 'smoke', orderNumber: '', settlementDate: '' }); saveToStorage(); return transactions.length; }));
  await sleep(1500);
  await sh(`am force-stop ${PKG}`); await sleep(2000); await sh(`am start -W -n ${PKG}/.MainActivity`);
  await sleep(8000);   // the safety copy may reload the page once
  const wv2 = await device.webView({ pkg: PKG }, { timeout: 90000 }); page = await wv2.page();
  await page.waitForFunction(() => typeof APP_VERSION !== 'undefined' && typeof transactions !== 'undefined', null, { timeout: 120000 }); await sleep(3000);
  log('lockedAfterRestart', await page.evaluate(() => !vault.unlocked && transactions.length === 0)); await unlock(); await sleep(3000);
  log('afterRestart', await page.evaluate(() => ({ tx: transactions.length, hasSmokeTx: transactions.some(x => x.id === 999001), lastBackup: vstore.getItem('gse-meta~lastBackup') })));
  const fails = (R.selfTest || []).filter(x => x.startsWith('FAIL'));
  const need = { hidden: R.locked.appHidden && !R.locked.unlocked, viewOnly: R.viewOnly.on && R.viewOnly.tx === 0, selfTest: !fails.length && R.selfTest.length > 40, noLeak: !R.plainOnDisk.leak.length, noteCache: R.noteCache === 0, relocked: R.lockedAfterRestart, kept: R.afterRestart.hasSmokeTx, backup: /\.gsebackup/.test(R.backupFiles) };
  R.need = need; const bad = Object.keys(need).filter(k => !need[k]); if (bad.length) throw new Error('checks failed: ' + bad.join(', '));
  R.ok = true;
} catch (e) { R.ok = false; R.error = String(e && e.stack || e); console.error(e); try { await shot('99-failure'); } catch (_) {} }
writeFileSync(`${OUT}/results.json`, JSON.stringify(R, null, 1));
try { writeFileSync(`${OUT}/logcat.txt`, await sh('logcat -d -t 3000 *:W Capacitor:V Capacitor/Console:V chromium:V')); } catch (_) {}
await device.close(); process.exit(R.ok ? 0 : 1);
