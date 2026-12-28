import { mapsPhoneBR } from './spintax.ts';

export function parseMapsContacts(text: string) {
  if (!text.trim()) return [];
  return text.trim().split(/\r?\n\s*\r?\n/).flatMap(block => {
    const lines = block.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
    const link = /https:\/\/(?:(?:www\.)?google\.com(?:\.br)?\/maps\/|maps\.app\.goo\.gl\/|maps\.google\.com(?:\.br)?\/|goo\.gl\/maps\/)\S+/i;
    const number = /(?<![\d+])(?:\+?55[\s.-]*)?(?:\(\d{2}\)|\d{2})[\s.-]*(?:9\d{4}|[2-5]\d{3})[\s.-]*\d{4}(?!\d)/g;
    const phones = (s: string) => s.replace(/https?:\/\/\S+/gi, '').match(number) || [];
    const groups = lines.length > 1 && lines.every(l => phones(l).length === 1)
      ? lines.map(l => [l]) : [lines];
    return groups.map(group => {
      const raw = group.join('\n');
      const matches = group.flatMap(phones);
      const phone = matches.length === 1 ? mapsPhoneBR(matches[0]) : '';
      const name = group[0].split(number)[0].replace(link, '').split(/[;\t|]/)[0]
        .replace(/[\s,·–—-]+$/g, '').trim();
      const mapsUrl = raw.match(link)?.[0] || '';
      const issue = matches.length > 1 ? 'Separe as fichas com uma linha em branco.'
        : !phone ? 'Confira o telefone com DDD.' : !name || name.length > 140 ? 'Confira o nome da empresa.' : '';
      return { name, phone, mapsUrl, issue };
    });
  });
}
