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

const LATIN_LETTER = /\p{Script=Latin}/u;
const LATIN_WORD = /\p{Script=Latin}{3}/u;
const LOCAL_LETTER = /[^\P{L}\p{Script=Latin}]/u;
const NUMERAL = /(?<![\p{L}\p{N}])[IVXLC]+(?![\p{L}\p{N}])/gu;
const UPRIGHT = /[\u1800-\u18af\u202f]+/g;
const PARTING = /\s+[-–—|]\s+|\s*\/\s*/;
const STRAY = /^[\s\-–—'.,;:/&|・]+(?=\s)|\s+[\s\-–—'.,;:/&|・]+$/g;

function latinPart(name: string): string {
  if (!LOCAL_LETTER.test(name) || !LATIN_WORD.test(name.replace(NUMERAL, ''))) return name;
  const parts = name.split(PARTING);
  const plain = parts.filter((part) => !LOCAL_LETTER.test(part) && LATIN_WORD.test(part));
  if (plain.length && plain.length < parts.length && parts.every((part) => plain.includes(part) || !LATIN_WORD.test(part))) return plain.join(' / ');
  if (FOREIGN.test(name)) return name;
  const words = name.split(/\s+/).filter((word) => !LOCAL_LETTER.test(word));
  return words.some((word) => LATIN_WORD.test(word)) ? words.join(' ').replace(STRAY, '').trim() : name;
}

export function withoutUpright(name: string): string {
  const rest = name.replace(UPRIGHT, ' ').replace(/\s+/g, ' ').trim();
  return /\p{L}/u.test(rest) ? rest : name;
}

export function inLocal(name: string, given: string): string {
  if (!LATIN_LETTER.test(name.replace(NUMERAL, ''))) return name;
  return given.replace(STRAY, '').trim() || name;
}

export function inLatin(mixed: string): string {
  const name = latinPart(mixed);
  if (!FOREIGN.test(name)) return name;
  const ukrainian = /[іїєґ]/i.test(name);
  return name.replace(FOREIGN_WORDS, (word) => {
    const low = word.toLowerCase();
    const made = /[\u0400-\u04ff]/.test(low) ? fromCyrillic(low, ukrainian) : fromGreek(low);
    if (word === low) return made;
    return word.length > 1 && word === word.toUpperCase() ? made.toUpperCase() : made.charAt(0).toUpperCase() + made.slice(1);
  });
}
