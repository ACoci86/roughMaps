const CYRILLIC: Record<string, string> = {
  а: 'a', б: 'b', в: 'v', г: 'g', д: 'd', е: 'e', ё: 'yo', ж: 'zh', з: 'z', и: 'i', й: 'y', к: 'k', л: 'l', м: 'm', н: 'n', о: 'o', п: 'p', р: 'r', с: 's', т: 't', у: 'u', ф: 'f',
  х: 'kh', ц: 'ts', ч: 'ch', ш: 'sh', щ: 'shch', ъ: '', ы: 'y', ь: '', э: 'e', ю: 'yu', я: 'ya', і: 'i', ї: 'yi', є: 'ye', ґ: 'g', ў: 'u', ј: 'j', љ: 'lj', њ: 'nj', ћ: 'ć', ђ: 'đ', џ: 'dž', ќ: 'kj', ѓ: 'gj', ѕ: 'dz',
};
const UKRAINIAN: Record<string, string> = { г: 'h', и: 'y', й: 'i', ї: 'i', є: 'ie', ю: 'iu', я: 'ia' };
const GREEK: Record<string, string> = {
  ου: 'ou', γγ: 'ng', γξ: 'nx', γχ: 'nch',
  α: 'a', β: 'v', γ: 'g', δ: 'd', ε: 'e', ζ: 'z', η: 'i', θ: 'th', ι: 'i', κ: 'k', λ: 'l', μ: 'm', ν: 'n', ξ: 'x', ο: 'o', π: 'p', ρ: 'r', σ: 's', ς: 's', τ: 't', υ: 'y', φ: 'f', χ: 'ch', ψ: 'ps', ω: 'o',
};
const FOREIGN = /[\u0370-\u03ff\u0400-\u04ff\u1f00-\u1fff]/;
const FOREIGN_WORDS = /[\u0370-\u03ff\u0400-\u04ff\u1f00-\u1fff\u0300-\u036f]+/g;

function fromGreek(word: string): string {
  const plain = word.normalize('NFD').replace(/[\u0300\u0301\u0313\u0314\u0342\u0345]/g, '').normalize('NFC');
  let made = '';
  for (let index = 0; index < plain.length; index++) {
    const pair = plain.slice(index, index + 2);
    if (/^[αεη]υ$/.test(pair)) {
      const next = plain[index + 2];
      made += GREEK[pair[0]] + (!next || /[θκξπσςτφχψ]/.test(next) ? 'f' : 'v');
      index++;
    } else if (pair === 'μπ' && index === 0) {
      made += 'b';
      index++;
    } else if (pair.length > 1 && GREEK[pair] !== undefined) {
      made += GREEK[pair];
      index++;
    } else {
      made += GREEK[plain[index]] ?? plain[index].normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[ιυ]/, (letter) => GREEK[letter]);
    }
  }
  return made;
}

function fromCyrillic(word: string, ukrainian: boolean): string {
  const start = !ukrainian && word.startsWith('е') ? 'y' : '';
  const letters = [...(ukrainian ? word : word.replace(/[иы]й$/, 'й'))];
  return start + letters.map((letter, index) => (ukrainian && (index > 0 || letter === 'г' || letter === 'и') ? UKRAINIAN[letter] : undefined) ?? CYRILLIC[letter] ?? letter).join('');
}

export function inLatin(name: string): string {
  if (!FOREIGN.test(name)) return name;
  const ukrainian = /[іїєґ]/i.test(name);
  return name.replace(FOREIGN_WORDS, (word) => {
    const low = word.toLowerCase();
    const made = /[\u0400-\u04ff]/.test(low) ? fromCyrillic(low, ukrainian) : fromGreek(low);
    if (word === low) return made;
    return word.length > 1 && word === word.toUpperCase() ? made.toUpperCase() : made.charAt(0).toUpperCase() + made.slice(1);
  });
}
