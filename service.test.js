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
    child = spawn(process.env.SERVICE_BUN || (process.execPath.includes('bun') ? process.execPath : 'bun'), ['server.js'], {
        cwd: process.env.SERVICE_DIR || __dirname, env: { ...process.env, PORT: String(PORT), TYPST_SERVICE_KEY: KEY }, stdio: 'ignore',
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

// Parity with the browser: the browser compiles with the ctypst WEB build (wasm/web) via
// `ct.compile(source, '{}').pdf()`. The sources are the browser serializer's output (nodeToTypst)
// for CV and CL in de-CH and en, copied from CareerVector lib/domain/tests/fixtures/typst-parity.
// The service PDF must be byte-identical to the browser-build PDF and match the pinned hash.
const FIXTURES = ['cv-de-CH', 'cv-en', 'cl-de-CH', 'cl-en'];

// Strip volatile PDF metadata (creation date, document id) the same way for both sides.
function normalize(pdf) {
    return pdf.toString('latin1')
        .replace(/\/CreationDate\s*\([^)]*\)/g, '')
        .replace(/\/ID\s*\[[^\]]*\]/g, '')
        .replace(/<xmp:[A-Za-z]*Date>[^<]*<\/xmp:[A-Za-z]*Date>/g, '')
        .replace(/uuid:[0-9a-f-]+/g, '');
}
const sha = text => crypto.createHash('sha256').update(text, 'latin1').digest('hex');

let browserCt;
async function browserPdf(source) {
    if (!browserCt) {
        const base = path.join(process.env.SERVICE_DIR || __dirname, 'node_modules/@corbet-labs/ctypst/wasm/web/');
        const m = await import(base + 'ctypst.js');
        await m.default({ module_or_path: fs.readFileSync(base + 'ctypst_bg.wasm') });
        browserCt = new m.Ctypst();
    }
    return Buffer.from(browserCt.compile(source, '{}').pdf());
}

const pinFile = path.join(__dirname, 'fixtures/parity.sha256.json');
const pins = fs.existsSync(pinFile) ? JSON.parse(fs.readFileSync(pinFile, 'utf8')) : {};
const fresh = {};

for (const name of FIXTURES) {
    test(`PDF parity with the browser build: ${name}`, async () => {
        const source = fs.readFileSync(path.join(__dirname, 'fixtures', `${name}.typ`), 'utf8');
        const r = await post({ authorization: `Bearer ${KEY}` }, { source, format: 'pdf' });
        assert.equal(r.status, 200);
        const servicePdf = Buffer.from(await r.arrayBuffer());
        assert.equal(servicePdf.subarray(0, 5).toString(), '%PDF-');
        const browser = await browserPdf(source);
        const hash = sha(normalize(servicePdf));
        assert.equal(hash, sha(normalize(browser)), 'service PDF differs from the browser-build PDF');
        fresh[name] = hash;
        if (!process.env.UPDATE_FIXTURES) assert.equal(hash, pins[name], 'pinned hash changed');
    });
}

test.after(() => {
    if (process.env.UPDATE_FIXTURES) fs.writeFileSync(pinFile, JSON.stringify(fresh, null, 2) + '\n');
});
