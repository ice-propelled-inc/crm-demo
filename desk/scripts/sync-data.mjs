// Copies the business seed files (agent-config.json, schedule.json) from the GitHub Pages folder into public/data.
// docs/ stays the single source: the backend seeds business_data from the same files.
// The desk keeps its own index.json (Russian labels, icons) and replay.json (demo scenarios).
import { copyFileSync, mkdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = (p) => fileURLToPath(new URL(`../${p}`, import.meta.url));
const docs = (p) => root(`../docs/${p}`);
const index = JSON.parse(readFileSync(root('public/data/businesses/index.json'), 'utf8'));

for (const biz of index.businesses ?? index) {
  const src = biz.id === 'dental' ? '' : `crm-demo-local/businesses/${biz.id}/`;
  const dst = root(`public/data/businesses/${biz.id}`);
  mkdirSync(dst, { recursive: true });
  for (const f of ['agent-config.json', 'schedule.json']) copyFileSync(docs(src + f), `${dst}/${f}`);
}
console.log('Business data copied from docs/');
