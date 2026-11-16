// Integration: boots the real server with a key; checks auth, health, and PDF parity.
// Parity: the PDF bytes must equal what the same ctypst version produces in-process
// (the browser path uses the same wasm; expected hashes pin the output in fixtures/*.sha256).
const assert = require('node:assert/strict');
const test = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawn } = require('node:child_process');

const KEY = 'test-key-'.padEnd(43, 'x');
const PORT = 18000 + Math.floor(Math.random() * 1000);
let child;

test.before(async () => {
    child = spawn(process.execPath.includes('bun') ? process.execPath : 'bun', ['server.js'], {
        cwd: __dirname, env: { ...process.env, PORT: String(PORT), TYPST_SERVICE_KEY: KEY }, stdio: 'ignore',
    });
    for (let i = 0; i < 50; i++) {
        try { if ((await fetch(`http://127.0.0.1:${PORT}/health`)).ok) return; } catch {}
        await new Promise(r => setTimeout(r, 100));
    }
    throw new Error('server did not start');
});
test.after(() => child && child.kill());

const url = p => `http://127.0.0.1:${PORT}${p}`;
const post = (headers, body) => fetch(url('/compile'), { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body) });

test('health is open and reveals nothing', async () => {
    const r = await fetch(url('/health'));
    assert.deepEqual(await r.json(), { status: 'ok' });
});

test('compile requires the key', async () => {
    const body = { source: '#"x"', format: 'pdf' };
    assert.equal((await post({}, body)).status, 401);
    assert.equal((await post({ authorization: 'Bearer wrong' }, body)).status, 401);
    const bad = await post({ authorization: 'Bearer wrong' }, body);
    assert.ok(!(await bad.text()).includes(KEY));
});

test('PDF parity with the pinned fixture hash', async () => {
    const source = fs.readFileSync(path.join(__dirname, 'fixtures/basic.typ'), 'utf8');
    const r = await post({ authorization: `Bearer ${KEY}` }, { source, format: 'pdf' });
    assert.equal(r.status, 200);
    const pdf = Buffer.from(await r.arrayBuffer());
    assert.equal(pdf.subarray(0, 5).toString(), '%PDF-');
    // Strip volatile PDF metadata (creation date / document id) before hashing.
    const norm = pdf.toString('latin1').replace(/\/CreationDate\s*\([^)]*\)/g, '').replace(/\/ID\s*\[[^\]]*\]/g, '').replace(/<xmp:[A-Za-z]*Date>[^<]*<\/xmp:[A-Za-z]*Date>/g, '').replace(/uuid:[0-9a-f-]+/g, '');
    const hash = crypto.createHash('sha256').update(norm, 'latin1').digest('hex');
    const file = path.join(__dirname, 'fixtures/basic.sha256');
    if (process.env.UPDATE_FIXTURES) fs.writeFileSync(file, hash + '\n');
    assert.equal(hash, fs.readFileSync(file, 'utf8').trim());
});
