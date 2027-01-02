// Loads the simulation scripts into one context without a browser, as the page does with tags.
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'src');
export const SIM = ['core', 'world', 'tech', 'people', 'settle', 'ecology', 'nation', 'war', 'events', 'sim', 'nature', 'threads', 'powers', 'tree'];
export function load() {
  const src = SIM.filter(f => fs.existsSync(path.join(dir, f + '.js'))).map(f => fs.readFileSync(path.join(dir, f + '.js'), 'utf8')).join('\n');
  const ctx = vm.createContext({ console, btoa, atob, performance });
  vm.runInContext(src + '\n;globalThis.run = s => eval(s);', ctx, { filename: 'holocene.js' });
  return s => ctx.run(s);
}
