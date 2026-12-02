// Writes the portal's legal text (src/content/legal.js) as one clean Markdown file, with no change marks, so the copy
// Tim reads is always exactly what the portal shows (legal final, 4 Dec 2026).
//
//   node scripts/make-legal-markdown.mjs <file.md>        writes it
//   node scripts/make-legal-markdown.mjs <file.md> --check  fails when the file differs from the portal's text
import { readFileSync, writeFileSync } from 'node:fs';
import { legalDocuments, legalDocumentOrder } from '../src/content/legal.js';

export function legalMarkdown() {
  const out = ['# The Clarity Portal: legal text', '', 'The final text, as the portal shows it at /legal/terms, /legal/privacy and /legal/data-storage.', ''];
  for (const key of legalDocumentOrder) {
    const doc = legalDocuments[key];
    out.push('---', '', `# ${doc.title}`, '', `*${doc.lastUpdated}*`, '');
    for (const b of doc.blocks) {
      if (b.type === 'heading') out.push(`## ${b.text}`, '');
      else if (b.type === 'list') out.push(...b.items.map((i) => `- ${i}`), '');
      else out.push(b.text.split('\n').join('  \n'), '');
    }
  }
  return `${out.join('\n').trimEnd()}\n`;
}

const [file, flag] = process.argv.slice(2);
if (file) {
  const text = legalMarkdown();
  if (flag === '--check') {
    let had = '';
    try { had = readFileSync(file, 'utf8'); } catch { had = ''; }
    if (had !== text) { console.error(`${file} differs from the portal's legal text. Run node scripts/make-legal-markdown.mjs ${file}`); process.exit(1); }
    console.log('The clean copy matches the portal\'s legal text.');
  } else {
    writeFileSync(file, text);
    console.log(`Wrote ${file}.`);
  }
}
