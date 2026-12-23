// A long made-up result, so the review can be judged for length on a phone (`?review=sample`): the
// end of Pyramus and Thisbe (A Midsummer Night's Dream, 5.1; public domain), the player as Pyramus
// and Moonshine and the robot as everyone else.
//
// In the player's lines ~word~ is missed, _word_ nearly and {words} never reached.
import type { Grade } from '../m0/types.ts';
import {
  buildReview,
  SOLO,
  type PerformedLine,
  type SceneEntry,
  type SceneReview,
} from './review.ts';

const VALUE: Record<Grade, number> = { perfect: 1, good: 0.6, miss: 0 };

/** A line with its marks, and a score worked out from them much as the real one is. */
function performed(marked: string, beats: number): PerformedLine {
  let unreached = false;
  const words = marked.split(' ').map((raw) => {
    if (raw.startsWith('{')) unreached = true;
    const grade: Grade | null = unreached
      ? null
      : raw.startsWith('~')
        ? 'miss'
        : raw.startsWith('_')
          ? 'good'
          : 'perfect';
    return { text: raw.replace(/[~_{}]/g, ''), grade };
  });
  const reached = words.flatMap((w) => (w.grade ? [w.grade] : []));
  if (reached.length === 0) return { words, take: null };
  const timing = Math.round(
    (100 * reached.reduce((n, g) => n + VALUE[g], 0)) / Math.max(1, reached.length),
  );
  return {
    words,
    take: {
      attempted: reached.length,
      timingScore: timing,
      score: Math.round(0.8 * timing + 0.2 * beats),
      emphasis: { used: true, score: beats },
      medianOffsetMs: 40,
      words: reached.map((grade) => ({ grade })),
      hold: { pressOffsetMs: 0, releaseOffsetMs: null },
    },
  };
}

const robot = (speaker: string, ...lines: string[]): SceneEntry => ({ speaker, lines });
const you = (speaker: string, beats: number, ...lines: string[]): SceneEntry => ({
  speaker,
  lines: lines.map((l) => performed(l, beats)),
});
const sd = (direction: string): SceneEntry => ({ direction });

const SCENE: SceneEntry[] = [
  sd('Enter Moonshine, with a lantern, a thorn-bush and a dog.'),
  you('Moonshine', 72, 'This lanthorn doth the _hornèd_ moon present.'),
  robot('Demetrius', 'He should have worn the horns on his head.'),
  robot('Theseus', 'He is no crescent, and his horns are invisible', 'within the circumference.'),
  you(
    'Moonshine',
    66,
    'This lanthorn doth the hornèd moon present.',
    "Myself the man i' th' moon do seem to be.",
  ),
  robot(
    'Theseus',
    'This is the greatest error of all the rest;',
    'the man should be put into the lantern.',
    "How is it else the man i' th' moon?",
  ),
  robot(
    'Demetrius',
    'He dares not come there for the candle;',
    'for, you see, it is already in snuff.',
  ),
  robot('Hippolyta', 'I am aweary of this moon. Would he would change!'),
  robot(
    'Theseus',
    'It appears, by his small light of discretion,',
    'that he is in the wane; but yet, in courtesy,',
    'in all reason, we must stay the time.',
  ),
  robot('Lysander', 'Proceed, Moon.'),
  you(
    'Moonshine',
    35,
    'All that I have to say is to tell you that the',
    "_lanthorn_ is the moon, I the ~man~ ~i'~ ~th'~ ~moon,~ this",
    'thorn-bush my ~thorn-bush,~ and this dog my _dog._',
  ),
  robot(
    'Demetrius',
    'Why, all these should be in the lantern,',
    'for all these are in the moon.',
    'But silence! Here comes Thisbe.',
  ),
  sd('Enter Thisbe.'),
  robot('Thisbe', "This is old Ninny's tomb. Where is my love?"),
  robot('Lion', 'O!'),
  sd('The Lion roars. Thisbe runs off.'),
  robot('Demetrius', 'Well roared, Lion!'),
  robot('Theseus', 'Well run, Thisbe!'),
  robot('Hippolyta', 'Well shone, Moon!', 'Truly, the moon shines with a good grace.'),
  sd("The Lion shakes Thisbe's mantle, and goes."),
  robot('Theseus', 'Well moused, Lion!'),
  sd('Enter Pyramus.'),
  robot('Demetrius', 'And then came Pyramus.'),
  robot('Lysander', 'And so the lion vanished.'),
  you(
    'Pyramus',
    54,
    'Sweet Moon, I thank thee for thy sunny beams;',
    'I ~thank~ thee, ~Moon,~ for ~shining~ now so ~bright;~',
    'For by thy gracious, _golden,_ glittering gleams,',
    'I trust to take of truest Thisbe sight.',
  ),
  you('Pyramus', 80, 'But ~stay,~ O _spite!_', 'But mark, ~poor~ ~knight,~'),
  you(
    'Pyramus',
    61,
    'What ~dreadful~ dole is here!',
    'Eyes, do you see?',
    'How _can_ it be?',
    'O dainty duck! O dear!',
  ),
  you(
    'Pyramus',
    90,
    'Thy _mantle_ good,',
    'What, ~stained~ with blood?',
    'Approach, ye _Furies_ fell!',
  ),
  you(
    'Pyramus',
    47,
    'O Fates, come, come,',
    'Cut _thread_ and ~thrum,~',
    '_Quail,_ crush, _conclude,_ and ~quell!~',
  ),
  robot(
    'Theseus',
    'This passion, and the death of a dear friend,',
    'would go near to make a man look sad.',
  ),
  robot('Hippolyta', 'Beshrew my heart, but I pity the man.'),
  you(
    'Pyramus',
    58,
    'O wherefore, Nature, didst thou lions frame?',
    'Since lion vile hath here _deflowered_ my dear,',
    'Which is, no, no, which was the fairest dame',
    'That lived, that loved, that _liked,_ that looked with cheer.',
  ),
  you(
    'Pyramus',
    85,
    'Come, _tears,_ confound!',
    'Out, ~sword,~ and ~wound~',
    'The _pap_ of ~Pyramus;~',
    'Ay, that left pap,',
    'Where heart doth hop.',
  ),
  sd('He stabs himself.'),
  you(
    'Pyramus',
    92,
    'Thus die I, thus, thus, thus.',
    'Now am I dead,',
    'Now am I _fled;_',
    'My soul is in the ~sky.~',
    '_Tongue,_ lose thy _light!_',
    'Moon, take thy flight!',
  ),
  sd('Moonshine goes.'),
  you('Pyramus', 70, 'Now die, die, die, {die, die.}'),
  sd('Pyramus dies.'),
  robot('Demetrius', 'No die, but an ace, for him; for he is but one.'),
  robot('Lysander', 'Less than an ace, man; for he is dead, he is nothing.'),
  robot('Theseus', 'With the help of a surgeon he might yet recover', 'and prove an ass.'),
  robot(
    'Hippolyta',
    'How chance Moonshine is gone before Thisbe',
    'comes back and finds her lover?',
  ),
  robot(
    'Theseus',
    'She will find him by starlight.',
    'Here she comes, and her passion ends the play.',
  ),
  sd('Enter Thisbe.'),
  robot(
    'Hippolyta',
    'Methinks she should not use a long one',
    'for such a Pyramus. I hope she will be brief.',
  ),
  robot(
    'Demetrius',
    'A mote will turn the balance, which Pyramus,',
    'which Thisbe, is the better.',
  ),
  robot(
    'Thisbe',
    'Asleep, my love?',
    'What, dead, my dove?',
    'O Pyramus, arise,',
    'Speak, speak. Quite dumb?',
    'Dead, dead? A tomb',
    'Must cover thy sweet eyes.',
    'These lily lips,',
    'This cherry nose,',
    'These yellow cowslip cheeks,',
    'Are gone, are gone!',
    'Lovers, make moan;',
    'His eyes were green as leeks.',
    'O Sisters Three,',
    'Come, come to me,',
    'With hands as pale as milk;',
    'Lay them in gore,',
    'Since you have shore',
    'With shears his thread of silk.',
    'Tongue, not a word!',
    'Come, trusty sword,',
    'Come, blade, my breast imbrue!',
    'And farewell, friends.',
    'Thus Thisbe ends.',
    'Adieu, adieu, adieu.',
  ),
  sd('Thisbe dies.'),
  robot('Theseus', 'Moonshine and Lion are left to bury the dead.'),
  robot('Demetrius', 'Ay, and Wall too.'),
  robot(
    'Bottom',
    'No, I assure you; the wall is down that parted their fathers.',
    'Will it please you to see the epilogue,',
    'or to hear a Bergomask dance between two of our company?',
  ),
  robot(
    'Theseus',
    'No epilogue, I pray you; for your play needs no excuse.',
    'Never excuse; for when the players are all dead,',
    'there need none to be blamed.',
  ),
];

export const sampleReview = (): SceneReview =>
  buildReview({
    title: 'Pyramus and Thisbe',
    sample: true,
    players: [SOLO],
    casting: { Pyramus: SOLO.id, Moonshine: SOLO.id },
    scene: SCENE,
  });

/** `?review=sample` (before the `#` or inside the hash route). */
export const wantsSample = (href: string): boolean => /[?&]review=sample(?:[&#]|$)/.test(href);
