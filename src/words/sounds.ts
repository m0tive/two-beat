// Rough English sounds from spelling, one character each, so that words which sound alike compare
// alike ("witch", "which"). Not a pronunciation guide: it only has to treat both texts the same way.
//
// Consonants are mostly themselves, plus C (church), S (she), T (thin, this), N (sing).
// There are only two vowels, as recognisers and accents blur them: e for the front ones (bed, see,
// day) and a for all the others (cat, go, cup, my, now).

/** Common words the rules would get wrong. */
const IRREGULAR: Record<string, string> = Object.fromEntries(
  `a:a the:Ta of:av to:ta too:ta two:ta do:da one:wan once:wans
  you:ya your:yar youre:yar i:a im:am ill:al eye:a aye:a ay:e are:ar was:was were:war what:wat
  want:want said:ses says:ses does:das done:dan gone:gan come:kam some:sam love:lav have:hav
  give:gev live:lev been:ben friend:frend any:ene many:mene there:Ter their:Ter theyre:Ter
  they:Te where:wer here:her could:kad would:wad should:Sad through:Tra though:Ta thou:Ta
  thought:Tat enough:enaf rough:raf tough:taf laugh:laf cough:kaf our:ar hour:ar know:na
  oer:ar eer:er neer:ner th:Ta eyes:as sure:Sar other:aTar mother:maTar brother:braTar
  another:anaTar nothing:naTeN people:pepal woman:waman women:weman great:gret break:brek
  heart:hart early:arle earth:arT heard:hard learn:larn word:ward work:wark world:warld
  move:mav prove:prav lose:las shall:Sal`
    .split(/\s+/)
    .map((pair) => pair.split(':') as [string, string]),
);

const C = '[^aeiouy]';
/** A vowel earlier in the word. */
const AFTER_VOWEL = '(?<=[aeiouy].*)';
/** One consonant and a silent e: the vowel before says its name. */
const MAGIC = '(?=[^aeiouywrx]e[ds]?$)';

// The first pattern that fits at each place in the word wins.
const RULES = (
  [
    // Silent and odd consonants.
    ['^[kg]n', 'n'],
    ['^wr', 'r'],
    ['^ps', 's'],
    ['^x', 's'],
    ['gn$', 'n'],
    ['mb(?=s?$)', 'm'],
    ['(?<=s)t(?=(le|en)s?$)', ''],
    ['^wh(?=o)', 'h'],
    ['wh', 'w'],
    // Endings.
    ['[ts]ion', 'San'],
    ['[ct]i(?=ous|al|an|ent)', 'S'],
    ['ture', 'Car'],
    ['ous(?=$|ly$)', 'as'],
    ['(?<=[td])ed$', 'ed'],
    [`${AFTER_VOWEL}(?<=[pkfsx]|ch|sh)ed$`, 't'],
    [`${AFTER_VOWEL}(?<=${C})ed$`, 'd'],
    ['(?<=[sxzcg]|ch|sh)es$', 'es'],
    [`${AFTER_VOWEL}(?<=${C})e(?=s?$)`, ''],
    // Vowels with gh.
    ['eigh', 'e'],
    ['(igh|[ao]ugh(?=t))', 'a'],
    ['^gh', 'g'],
    ['gh', ''],
    // Consonants.
    ['tch', 'C'],
    ['sch', 'sk'],
    ['ch', 'C'],
    ['sh', 'S'],
    ['th', 'T'],
    ['ph', 'f'],
    ['ck', 'k'],
    ['dge?', 'j'],
    ['cc(?=[eiy])', 'ks'],
    ['c(?=[eiy])', 's'],
    ['c', 'k'],
    ['qu', 'kw'],
    ['q', 'k'],
    ['x', 'ks'],
    ['z', 's'],
    ['ng(?=$|s$|[^aeioulry])', 'N'],
    ['n(?=[kq])', 'N'],
    ['gu(?=[aei])', 'g'],
    ['gg', 'g'],
    ['g(?=e(?!t)|y)', 'j'],
    // Vowels with r.
    ['(air|are$|ear(?=s?$)|eer)', 'er'],
    ['ear(?=[^aeiou])', 'ar'],
    ['(oar|oor|our|ore)', 'ar'],
    ['(?<=w)or', 'ar'],
    ['(er|ir|ur|yr)(?![aeiouyr])', 'ar'],
    ['ire', 'ar'],
    // Vowel teams.
    [`(?<=^${C}+)ie(?=[ds]?$)`, 'a'],
    ['(ee|ea|ie|ai|ay|ei|ey(?!e))', 'e'],
    ['(oa|oe|oo|ou|ow|oi|oy|au|aw|ew|ue|ui|eu)', 'a'],
    // Single vowels.
    [`a${MAGIC}`, 'e'],
    [`i${MAGIC}`, 'a'],
    ['i(?=(nd|ld)s?$)', 'a'],
    [`(?<=^${C}*)y$`, 'a'],
    ['^y', 'y'],
    ['[eiy]', 'e'],
    ['[aou]', 'a'],
  ] satisfies [string, string][]
).map(([from, to]) => [new RegExp(from, 'y'), to] as const);

function wordSounds(word: string): string {
  const known = IRREGULAR[word];
  if (known !== undefined) return known;
  let out = '';
  let i = 0;
  next: while (i < word.length) {
    for (const [pattern, to] of RULES) {
      pattern.lastIndex = i;
      const found = pattern.exec(word);
      if (!found) continue;
      out += to;
      i += found[0].length;
      continue next;
    }
    out += word[i];
    i++;
  }
  // Doubled letters sound once.
  return out.replace(/([^ae])\1+/g, '$1');
}

/** The sounds of a text, word breaks dropped. Digits and punctuation are ignored. */
export function sounds(text: string): string {
  const words = text
    .toLowerCase()
    .replace(/['\u2019]/g, '')
    .match(/[a-z]+/g);
  return (words ?? []).map(wordSounds).join('');
}
