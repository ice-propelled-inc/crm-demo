// Publishes the fresh build in dist/ to the root of docs/ (GitHub Pages: https://ice-propelled-inc.github.io/crm-demo/).
// docs/ also holds files that are not the desk (the dental seed files agent-config.json and schedule.json, the old
// pages in crm-demo-local/, the docs, the redirects in desk/): only the entries the desk build owns are replaced.
import { cpSync, existsSync, readdirSync, rmSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const OWN = ['assets', 'data', 'img', 'index.html', 'caller.html', 'chat.html', 'config.js', 'favicon.svg'];
const dist = fileURLToPath(new URL('../dist', import.meta.url));
const docs = fileURLToPath(new URL('../../docs', import.meta.url));
if (!existsSync(`${dist}/index.html`)) throw new Error('dist/ is empty: run npm run build first');
const extra = readdirSync(dist).filter(f => !OWN.includes(f));
if (extra.length) throw new Error(`dist/ has entries that publish.mjs does not own: ${extra.join(', ')}. Add them to OWN.`);
for (const f of OWN) rmSync(`${docs}/${f}`, { recursive: true, force: true });
cpSync(dist, docs, { recursive: true });
console.log('Published dist/ to docs/ (site root)');
