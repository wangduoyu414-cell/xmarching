import { deepStrictEqual, strictEqual } from 'node:assert';
import { test } from 'node:test';
import { cropHistory, reduceCrop } from '../src/history.ts';

const edit = (state, ...actions) => actions.reduce(reduceCrop, state);
const undo = { type: 'undo' };
const redo = { type: 'redo' };

test('a gesture is one step, including automatic crop correction when zooming', () => {
  for (const source of ['slider', 'touch', 'keyboard', 'mouse', 'wheel']) {
    const start = { type: 'start', source };
    const initial = cropHistory('1:1');
    const moved = edit(
      initial,
      start,
      { type: 'change', value: { zoom: 2 } },
      start,
      { type: 'change', value: { zoom: 3 } },
      { type: 'change', value: { crop: { x: 10, y: 15 } } },
      { type: 'end', source },
    );
    deepStrictEqual(moved.past, [initial.current]);
    deepStrictEqual(edit(moved, undo).current, initial.current);
    deepStrictEqual(edit(moved, undo, redo), moved);
  }
});

test('ratio, position and reset can be undone and redone together or separately', () => {
  const initial = cropHistory('16:9');
  const dragged = edit(initial, {
    type: 'step',
    value: { crop: { x: -35, y: 20 }, zoom: 1.8 },
  });
  const square = edit(dragged, { type: 'step', value: { ratio: '1:1', crop: { x: 0, y: 0 } } });
  const reset = edit(square, { type: 'step', value: initial.current });
  deepStrictEqual(edit(reset, undo).current, square.current);
  deepStrictEqual(edit(reset, undo, undo).current, dragged.current);
  deepStrictEqual(edit(reset, undo, undo, undo, undo).current, initial.current);
  deepStrictEqual(edit(reset, undo, undo, redo, redo, redo), reset);
});

test('interrupting a gesture supports undo, no-ops keep redo, new edits remove it', () => {
  const initial = cropHistory('source');
  const pending = edit(
    initial,
    { type: 'start', source: 'wheel' },
    { type: 'change', value: { zoom: 1.2 } },
  );
  const back = edit(pending, undo, { type: 'end', source: 'wheel' });
  deepStrictEqual(back.current, initial.current);
  deepStrictEqual(
    edit(back, { type: 'step', value: initial.current }, redo).current,
    pending.current,
  );
  const branch = edit(back, { type: 'step', value: { ratio: '4:3' } });
  strictEqual(edit(branch, redo), branch);
});

test('bounded per-dialog history never carries changes into a new image', () => {
  let history = cropHistory('source');
  for (let x = 1; x <= 80; x++)
    history = edit(history, { type: 'step', value: { crop: { x, y: 0 } } });
  strictEqual(history.past.length, 50);
  strictEqual(cropHistory('source').past.length, 0);
});
