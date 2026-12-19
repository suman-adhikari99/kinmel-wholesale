const measure = {
  kilogram: 'kg', kilograms: 'kg', gram: 'g', grams: 'g',
  millilitre: 'ml', millilitres: 'ml', milliliter: 'ml', milliliters: 'ml',
  litre: 'l', litres: 'l', liter: 'l', liters: 'l'
};

const normalise = value => String(value ?? '')
  .normalize('NFKD').replace(/\p{Mark}/gu, '').toLowerCase()
  .replace(/[’']/g, '')
  .replace(/(\d)\s*[x×]\s*(?=\d)/g, '$1 ')
  .replace(/(\d+(?:\.\d+)?)\s*(kilograms?|grams?|millilit(?:res?|ers?)|lit(?:res?|ers?)|kg|ml|g|l)\b/g,
    (_, amount, unit) => amount + (measure[unit] ?? unit))
  .replace(/(?<!\d)\.|\.(?!\d)/g, ' ')
  .replace(/[^a-z0-9. ]/g, ' ').replace(/\s+/g, ' ').trim();

export function indexProducts(products) {
  return products.map(product => {
    const title = normalise(`${product.brand} ${product.name} ${product.size}`);
    const aliases = product.aliases.map(normalise);
    const terms = [...new Set(`${title} ${normalise(product.pack)} ${aliases.join(' ')} ${normalise(product.category)}`.split(' '))];
    return { product, title, aliases, terms, sku: normalise(product.sku), compactSku: normalise(product.sku).replaceAll(' ', '') };
  });
}

function closeEnough(a, b) {
  if (Math.abs(a.length - b.length) > 1 && a.length < 7) return false;
  let previous = Array.from({ length: b.length + 1 }, (_, index) => index);
  let beforePrevious;
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    for (let j = 1; j <= b.length; j++) {
      row[j] = Math.min(previous[j] + 1, row[j - 1] + 1, previous[j - 1] + +(a[i - 1] !== b[j - 1]));
      if (i >= 2 && j >= 2 && a[i - 2] === b[j - 1] && a[i - 1] === b[j - 2]) {
        row[j] = Math.min(row[j], beforePrevious[j - 2] + 1);
      }
    }
    beforePrevious = previous;
    previous = row;
  }
  return previous[b.length] <= (a.length >= 7 ? 2 : 1);
}

export function rankProducts(index, rawQuery, category, includeInactive) {
  const query = normalise(rawQuery);
  const compactQuery = query.replaceAll(' ', '');
  const queryTerms = query ? query.split(' ') : [];
  const caches = queryTerms.map(() => new Map());
  return index
    .filter(({ product }) => (includeInactive || product.active) && (!category || product.category === category))
    .map(entry => {
      if (!query) return { product: entry.product, score: 0 };
      if (entry.sku === query || entry.compactSku === compactQuery) return { product: entry.product, score: 1000 };
      if (compactQuery.length >= 3 && entry.compactSku.startsWith(compactQuery)) return { product: entry.product, score: 500 };
      let score = 0;
      if (entry.title.includes(query)) score += 80;
      if (entry.aliases.some(alias => alias === query)) score += 70;
      for (const [i, token] of queryTerms.entries()) {
        let best = 0;
        for (const word of entry.terms) {
          let rank = caches[i].get(word);
          if (rank === undefined) {
            if (word === token) rank = 12;
            else if (token.length >= 2 && word.startsWith(token)) rank = 8;
            else if (token.length >= 4 && /^[a-z]+$/.test(token) && /^[a-z]+$/.test(word) && closeEnough(token, word)) rank = 3;
            else rank = 0;
            caches[i].set(word, rank);
          }
          best = Math.max(best, rank);
          if (best === 12) break;
        }
        if (!best) return null;
        score += best;
      }
      return { product: entry.product, score };
    })
    .filter(Boolean)
    .sort((a, b) => b.score - a.score)
    .map(item => item.product);
}
