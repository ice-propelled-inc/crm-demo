// Replaces docs/desk (GitHub Pages) with the fresh build in dist/.
import { cpSync, existsSync, rmSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const dist = fileURLToPath(new URL('../dist', import.meta.url));
const target = fileURLToPath(new URL('../../docs/desk', import.meta.url));
if (!existsSync(`${dist}/index.html`)) throw new Error('dist/ is empty: run npm run build first');
rmSync(target, { recursive: true, force: true });
cpSync(dist, target, { recursive: true });
console.log('Published dist/ to docs/desk');
