// Builds vigilens/shared/codebook.json — the Sector → Operation → Tactic picker the field app carries offline —
// from The Lens's incident codebook (crisis-monitor/backend/src/lib/incidentCodebookData.ts), so field reports
// are coded in exactly the vocabulary the Lens uses. Re-run after the codebook changes:
//   node vigilens/scripts/build-codebook.mjs
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const here = dirname(fileURLToPath(import.meta.url));
const src = readFileSync(join(here, '../../crisis-monitor/backend/src/lib/incidentCodebookData.ts'), 'utf8');
const json = src.slice(src.indexOf('{', src.indexOf('INCIDENT_CODEBOOK')), src.lastIndexOf('}') + 1);
const cb = JSON.parse(json);
const out = {
  version: cb.version,
  sectors: cb.sectors.map((s) => ({ code: s.code, name: s.name })),
  operations: cb.operations.map((o) => ({ code: o.code, sector: o.sector, name: o.name, tactics: o.tactics.map((t) => ({ code: t.code, name: t.name })) })),
};
writeFileSync(join(here, '../shared/codebook.json'), JSON.stringify(out));
console.log(`codebook ${out.version}: ${out.sectors.length} sectors, ${out.operations.length} operations, ${out.operations.reduce((n, o) => n + o.tactics.length, 0)} tactics`);
