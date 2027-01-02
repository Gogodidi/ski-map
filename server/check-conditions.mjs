/** Reads the live websites once and prints what we make of them: node check-conditions.mjs [resort …] */
import { createConditions, RESORTS } from './src/conditions.js';

const wanted = process.argv.slice(2);
const conditions = createConditions({ log: (line) => console.log(`  ! ${line}`) });
for (const resort of wanted.length > 0 ? wanted : Object.keys(RESORTS)) {
  const answer = await conditions(resort);
  console.log(resort);
  if (!answer) console.log('  not read');
  for (const { name, items, snow } of answer?.sources ?? []) {
    const count = (kind) => {
      const tally = {};
      for (const i of items) if (i.kind === kind) tally[i.status] = (tally[i.status] ?? 0) + 1;
      return Object.entries(tally).map((entry) => entry.join(' ')).join(', ') || '-';
    };
    const depths = snow?.places.map((p) => `${p.name} ${p.totalCm}/${p.freshCm ?? '-'} cm`).join(', ');
    console.log(`  ${name} | lifts: ${count('lift')} | runs: ${count('run')} | snow: ${depths ?? '-'}`);
    if (wanted.length > 0) for (const i of items) console.log(`    ${i.kind} ${i.name}: ${i.status} ${i.from ? `${i.from}-${i.to}` : ''}`);
  }
}
