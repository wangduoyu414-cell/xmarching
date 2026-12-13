import type { CropperInteractionSource, Point } from 'react-easy-crop';

export type Ratio = 'source' | '1:1' | '4:3' | '3:4' | '16:9' | '9:16' | '4:5' | '16:10' | '3:1';
type Frame = { ratio: Ratio; crop: Point; zoom: number };
type Source = CropperInteractionSource | 'slider';
type History = {
  past: Frame[];
  current: Frame;
  future: Frame[];
  gesture?: { source: Source; before: Frame };
};
type Action =
  | { type: 'start' | 'end'; source: Source }
  | { type: 'change' | 'step'; value: Partial<Frame> }
  | { type: 'undo' | 'redo' };

export function cropHistory(ratio: Ratio): History {
  return { past: [], current: { ratio, zoom: 1, crop: { x: 0, y: 0 } }, future: [] };
}

function same(a: Frame, b: Frame) {
  return a.ratio === b.ratio && a.zoom === b.zoom && a.crop.x === b.crop.x && a.crop.y === b.crop.y;
}

function commit(state: History, before: Frame) {
  if (same(state.current, before)) return state;
  return { ...state, past: [...state.past.slice(-49), before], future: [] };
}

// Only retain coordinates. All movement in one drag, pinch, wheel burst or key press is one edit.
export function settleCrop(state: History): History {
  const { gesture, ...rest } = state;
  return gesture ? commit(rest, gesture.before) : state;
}

export function reduceCrop(state: History, action: Action): History {
  if (action.type === 'change') {
    // Cropper also reports automatic clamping after a zoom or resize.
    const current = { ...state.current, ...action.value };
    return same(state.current, current) ? state : { ...state, current };
  }
  if (action.type === 'end')
    return state.gesture?.source === action.source ? settleCrop(state) : state;
  if (action.type === 'start' && action.source === state.gesture?.source) return state;
  const stable = settleCrop(state);
  const { past, current, future } = stable;
  if (action.type === 'start')
    return { ...stable, gesture: { source: action.source, before: current } };
  if (action.type === 'step')
    return commit({ ...stable, current: { ...current, ...action.value } }, current);
  if (action.type === 'undo' && past.length)
    return { past: past.slice(0, -1), current: past.at(-1)!, future: [current, ...future] };
  if (action.type === 'redo' && future.length)
    return { past: [...past, current], current: future[0], future: future.slice(1) };
  return stable;
}
