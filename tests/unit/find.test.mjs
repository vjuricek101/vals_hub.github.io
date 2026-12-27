// Finding words in scratchpad notes: node tests/unit/find.test.mjs (npm run test:unit). Invented notes.
import { fold, hits, snippet } from '../../src/find.js';
import { checker } from './calendar-fixtures.mjs';
const { is, done } = checker();

is(hits('The cat saw the Cat.', fold('cat')), [[4, 7], [16, 19]], 'every instance, whatever its case');
is(hits('aaaa', 'aa'), [[0, 2], [2, 4]], 'instances don’t overlap');
is(hits('red\u00a0pen, red pen', fold('Red pen')), [[0, 7], [9, 16]], 'a phrase, across a non-breaking space');
is([hits('abc', ''), hits('', 'a'), hits('abc', 'd')], [[], [], []], 'nothing to find');
is(hits('İİ x', 'x'), [[3, 4]], 'letters that grow when lowercased don’t shift the place');
is(hits('a.c abc', 'a.c'), [[0, 3]], 'symbols are just symbols');
is(snippet(['groceries', 'buy Milk today'], 'milk'), ['buy ', 'Milk', ' today'], 'the list shows the line it’s on');
is(snippet(['milk run', 'more milk'], 'milk'), ['more ', 'milk', ''], 'a line under the title first: the title is already shown');
is(snippet(['milk run', 'eggs'], 'milk'), null, 'only in the title: the usual preview');
is(snippet(['t', `${'word '.repeat(20)}needle end`], 'needle'), ['… word word word word ', 'needle', ' end'], 'far along a line: it starts close to the word');
done();
