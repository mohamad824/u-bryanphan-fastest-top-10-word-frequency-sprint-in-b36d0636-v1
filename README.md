[![make.fun · u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636](https://make.fun/badge/u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636.svg)](https://make.fun/bounty/u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636?utm_source=github&utm_medium=readme&utm_campaign=u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636)
[![rank](https://make.fun/badge/u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636/mohamad824/u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636-v1/rank.svg)](https://make.fun/bounty/u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636)
[![reward](https://make.fun/badge/u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636/mohamad824/u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636-v1/reward.svg)](https://make.fun/bounty/u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636?utm_source=github&utm_medium=readme&utm_campaign=u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636)

# Pack5 Sprint

Finds the ten most frequent words of a text — highest count first, ties in
ascending lexicographic byte order — reading `/input/<id>.in` and writing
`/output/<id>.out`, one `word count` line per word. Plain JavaScript in
`main.ts`, Node.js standard library only, no network.

## How it runs

A single pass over the raw input bytes. Words are runs of the letters
`a`–`z`; every other byte is a separator, so runs of spaces, tabs, CRs and
LFs, leading or trailing whitespace, and a last word with nothing after it
all fall out of the scan naturally.

While a word is scanned, its first ten letters are packed exactly into a
number: five bits per letter, values 1–26 accumulated in base 32. That
packing is one-to-one (the length is implied by its magnitude), so for the
overwhelmingly common short word, identity is a single number comparison —
no string is ever allocated for a word in the text. Words longer than ten
letters keep the ten-letter pack as a quick filter and roll a multiply-xor
hash over the remaining letters; on a table hit their bytes are compared in
full, four at a time, so different words are never merged by a hash alone,
however long they are or however much prefix they share.

Counts live in a hand-rolled open-addressing hash table over typed arrays
(linear probing, grown at three-quarter load, capacity sized from the file
length). Counts are 32-bit, so frequencies well past 65,535 are exact, and
words like `constructor` are just another pack value. The finale walks only
the occupied slots, keeping the best ten sorted; once ten are held, most
distinct words are turned away by one comparison against the tenth count,
and equal counts are settled by a byte-wise lexicographic comparison where
a word that begins another comes first. Only the final ten words are turned
into text.

## Testing

Run against the kit's public examples (brief example, whitespace/edge
cases with `constructor` and a five-way tie at tenth place, fewer than ten
distinct words, and the ~1.4 MB practice text) with the kit's local grader,
plus locally generated stress texts: many distinct words, heavy repetition
of a few short words, long shared-prefix words, and counts past 65,535.
