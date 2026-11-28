import { searchSynonyms } from '../src/domain/ecosystem/community-terms';

test('search aliases normalize width/case and merge repeated groups without self matches', () => {
  expect(
    searchSynonyms([
      ['Ｔｅｎｏｒ', ' Quads ', 'quads'],
      ['tenor', '多音鼓'],
    ]),
  ).toEqual({
    tenor: ['quads', '多音鼓'],
    quads: ['tenor'],
    多音鼓: ['tenor'],
  });
});
