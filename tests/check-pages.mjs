// Check the published artifact and exercise its worker at root and project URLs.
// Uses only Node's standard library. Run after set_pages_base.py and publish.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { resolve, sep } from 'node:path';
import vm from 'node:vm';

const [directory, basePath = ''] = process.argv.slice(2);
assert(directory, 'Usage: node tests/check-pages.mjs <published-wwwroot> <base-path>');
const root = resolve(directory);
const baseHref = basePath.replace(/^\/+|\/+$/g, '');
const expectedHref = baseHref ? `/${baseHref}/` : '/';
const html = await readFile(resolve(root, 'index.html'), 'utf8');
assert(html.includes(`<base href="${expectedHref}" />`), `Wrong Pages base href, expected ${expectedHref}`);
assert(!html.includes('#[.{fingerprint}]'), 'Blazor asset placeholders were not resolved');

const manifestContext = { self: {} };
vm.runInNewContext(await readFile(resolve(root, 'service-worker-assets.js'), 'utf8'), manifestContext);
const manifest = manifestContext.self.assetsManifest;
assert(manifest.version && manifest.assets.length > 0, 'Missing offline manifest');
const required = ['index.html', 'data/catalog.json', 'storage.js', 'css/app.css', 'css/game-theme.css', 'ui/rarity-rare.png', 'ui/rarity-legendary.png'];
for (const name of required) assert(manifest.assets.some(asset => asset.url === name), `Missing offline asset: ${name}`);
for (const asset of manifest.assets) {
    const file = resolve(root, decodeURIComponent(asset.url));
    assert(file.startsWith(root + sep), `Asset escapes publish folder: ${asset.url}`);
    const bytes = await readFile(file);
    const hash = 'sha256-' + createHash('sha256').update(bytes).digest('base64');
    assert.equal(hash, asset.hash, `Offline integrity mismatch: ${asset.url}`);
}
const catalog = JSON.parse(await readFile(resolve(root, 'data/catalog.json'), 'utf8'));
assert.equal(catalog.gems.length, 200, 'Published catalog is incomplete');

const worker = await readFile(resolve(root, 'service-worker.js'), 'utf8');
async function checkWorker(scope) {
    const stored = new Map();
    const removed = [];
    const otherCache = 'offline-cache-https://example.test/AnotherApp/-old';
    let requests;
    const cache = {
        async addAll(values) {
            requests = values;
            for (const request of values) stored.set(request.url, { url: request.url });
        },
        async match(request) {
            return stored.get(new URL(typeof request === 'string' ? request : request.url, scope).href);
        }
    };
    const context = vm.createContext({
        URL,
        Request: class {
            constructor(url, options) { this.url = new URL(url, scope).href; this.integrity = options.integrity; }
        },
        self: { registration: { scope }, assetsManifest: manifest, addEventListener() {}, importScripts() {} },
        console: { info() {} },
        caches: {
            async open() { return cache; },
            async keys() { return [api.cacheName, `${api.cacheNamePrefix}old`, otherCache]; },
            async delete(name) { removed.push(name); }
        },
        fetch: async () => { throw Error('Unexpected network request during offline check'); }
    });
    vm.runInContext(worker, context);
    const api = vm.runInContext('({ onInstall, onActivate, onFetch, cacheName, cacheNamePrefix })', context);
    await api.onInstall();
    assert(requests.length > 0 && requests.every(request => request.url.startsWith(scope) && request.integrity), 'Offline requests must use the worker scope and integrity hashes');
    await api.onActivate();
    assert.deepEqual(removed, [`${api.cacheNamePrefix}old`], 'Activation must preserve caches for other Pages apps');
    const navigate = path => api.onFetch({ request: { method: 'GET', mode: 'navigate', url: new URL(path, scope).href } });
    const index = new URL('index.html', scope).href;
    assert.equal((await navigate('')).url, index, 'Offline home navigation must use the app index');
    assert.equal((await navigate('not-found')).url, index, 'Offline route navigation must use the app index');
    // A navigation to a known static resource must not be replaced with HTML.
    assert.equal((await navigate('data/catalog.json')).url, new URL('data/catalog.json', scope).href);
    console.log(`PASS worker scope, navigation, and isolated caches: ${scope}`);
}
await checkWorker('https://example.test/');
await checkWorker('https://example.test/XC3Farmer/');
console.log(`PASS ${manifest.assets.length} published asset hashes, Pages base ${expectedHref}, and catalog`);
