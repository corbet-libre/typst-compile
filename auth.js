/**
 * Service-key authentication for POST /compile.
 *
 * Keys come from TYPST_SERVICE_KEY (comma-separated for several named clients).
 * A request carries `Authorization: Bearer <key>`. Comparison is constant time:
 * both sides are hashed with SHA-256 first, so the compared buffers always have
 * the same length and the key length does not leak. Keys are never logged.
 */
const crypto = require('node:crypto');

function digest(value) {
    return crypto.createHash('sha256').update(value).digest();
}

function parseKeys(raw) {
    return String(raw || '')
        .split(',')
        .map(k => k.trim())
        .filter(k => k.length >= 16)
        .map(digest);
}

function isAuthorized(header, keyDigests) {
    if (typeof header !== 'string' || !header.startsWith('Bearer ')) return false;
    const given = digest(header.slice(7));
    let ok = false;
    for (const key of keyDigests) {
        // No early exit: every configured key is compared.
        if (crypto.timingSafeEqual(given, key)) ok = true;
    }
    return ok;
}

module.exports = { parseKeys, isAuthorized };
