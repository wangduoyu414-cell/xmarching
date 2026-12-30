'use client';

import { useCallback, useEffect, useId, useReducer, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import Cropper, { type Area } from 'react-easy-crop';
import 'react-easy-crop/react-easy-crop.css';
import { loadSource, mayAnimate, outputSize, renderCrop, type ImageSource } from './bitmap';
import { cropHistory, reduceCrop, settleCrop, type Ratio } from './history';
import { cropCopy } from './messages';
import './editor.css';

export { isImageFile } from './bitmap';
export { cropCopy } from './messages';
export type CropOptions = {
  ratio?: Ratio;
  avatar?: boolean;
  qr?: boolean;
  labels?: { title: string; original: string; apply: string };
};
type Result = { kind: 'original' } | { kind: 'crop'; file: File } | null;
type Request = { key: number; source: ImageSource; options: CropOptions };
type Theme = 'admin' | 'web';
const ratios: Ratio[] = ['source', '1:1', '4:3', '3:4', '16:9', '9:16'];

/** Every caller owns its pending edit; leaving the form cancels it without an upload. */
export function useImageCrop(locale: string, theme: Theme) {
  const [request, setRequest] = useState<Request | null>(null);
  const pending = useRef<((result: Result) => void) | null>(null);
  const seq = useRef(0);
  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      pending.current?.(null);
      pending.current = null;
    };
  }, []);
  const edit = useCallback((source: ImageSource, options: CropOptions = {}) => {
    if (!mounted.current || pending.current) return Promise.resolve(null);
    return new Promise<Result>((resolve) => {
      pending.current = resolve;
      setRequest({ key: ++seq.current, source, options });
    });
  }, []);
  const finish = useCallback((result: Result) => {
    const resolve = pending.current;
    pending.current = null;
    setRequest(null);
    resolve?.(result);
  }, []);
  const editFile = async (file: File, options?: CropOptions) => {
    const result = await edit(file, options);
    return result?.kind === 'crop' ? result.file : result?.kind === 'original' ? file : null;
  };
  const dialog =
    request &&
    createPortal(
      <CropDialog
        key={request.key}
        request={request}
        locale={locale}
        theme={theme}
        finish={finish}
      />,
      document.body,
    );
  return { edit, editFile, dialog };
}

type Bitmap = { image: HTMLImageElement; url: string; file: File; animated: boolean };
function CropDialog({
  request,
  locale,
  theme,
  finish,
}: {
  request: Request;
  locale: string;
  theme: Theme;
  finish: (r: Result) => void;
}) {
  const { source, options } = request;
  const copy = cropCopy(locale);
  const title = useId(),
    hint = useId(),
    slider = useId();
  const shell = useRef<HTMLDialogElement>(null);
  const [bitmap, setBitmap] = useState<Bitmap | null>(null);
  const [error, setError] = useState<'read' | 'export' | null>(null);
  const initialRatio = options.avatar ? '1:1' : (options.ratio ?? 'source');
  const choices = ratios.includes(initialRatio) ? ratios : [initialRatio, ...ratios];
  const [history, dispatch] = useReducer(reduceCrop, initialRatio, cropHistory);
  const {
    current: { ratio, crop, zoom },
    past,
    future,
  } = settleCrop(history);
  const [selection, setSelection] = useState<{ ratio: Ratio; area: Area }>();
  const area = selection?.ratio === ratio ? selection.area : undefined;
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  useEffect(() => {
    const el = shell.current!;
    el.showModal();
    // When a history button becomes disabled, browsers can move focus back to the body.
    const shortcut = (e: KeyboardEvent) => {
      if (!el.open || !(e.ctrlKey || e.metaKey) || e.altKey) return;
      if (e.target !== document.body && !el.contains(e.target as Node)) return;
      const key = e.key.toLowerCase();
      if (key !== 'z' && key !== 'y') return;
      e.preventDefault();
      e.stopPropagation();
      if (!lock.current) dispatch({ type: key === 'y' || e.shiftKey ? 'redo' : 'undo' });
    };
    document.addEventListener('keydown', shortcut, true);
    return () => {
      document.removeEventListener('keydown', shortcut, true);
      el.close();
    };
  }, []);
  useEffect(() => {
    const abort = new AbortController();
    const urls: string[] = [];
    const readImage = async (file: File) => {
      const url = URL.createObjectURL(file);
      urls.push(url);
      const image = new Image();
      image.src = url;
      await image.decode();
      abort.signal.throwIfAborted();
      return { url, image };
    };
    void (async () => {
      const file = await loadSource(source, abort.signal);
      abort.signal.throwIfAborted();
      let frame = await readImage(file);
      const animated = await mayAnimate(file);
      if (animated) {
        abort.signal.throwIfAborted();
        const still = await renderCrop(frame.image, file, {
          x: 0,
          y: 0,
          width: frame.image.naturalWidth,
          height: frame.image.naturalHeight,
        });
        abort.signal.throwIfAborted();
        frame = await readImage(still);
      }
      if (!abort.signal.aborted) setBitmap({ ...frame, file, animated });
    })().catch(() => {
      if (!abort.signal.aborted) setError('read');
    });
    return () => {
      abort.abort();
      urls.forEach((url) => URL.revokeObjectURL(url));
    };
  }, [source]);
  const endSlider = () => dispatch({ type: 'end', source: 'slider' });
  const size = area && outputSize(area);
  const aspect =
    ratio === 'source'
      ? bitmap
        ? bitmap.image.naturalWidth / bitmap.image.naturalHeight
        : 1
      : Number(ratio.split(':')[0]) / Number(ratio.split(':')[1]);
  const apply = async () => {
    if (lock.current || !area || !bitmap) return;
    lock.current = true;
    setBusy(true);
    try {
      const file = await renderCrop(bitmap.image, bitmap.file, area);
      finish({ kind: 'crop', file });
    } catch {
      setError('export');
    } finally {
      lock.current = false;
      setBusy(false);
    }
  };
  return (
    <dialog
      className={'xm-crop xm-crop--' + theme}
      ref={shell}
      aria-labelledby={title}
      aria-describedby={hint}
      onCancel={(e) => {
        e.preventDefault();
        if (!lock.current) finish(null);
      }}
      onKeyDown={(e) => {
        if (e.key === 'Escape') e.stopPropagation();
      }}
    >
      <header className="xm-crop__head">
        <div>
          <h2 id={title}>{options.labels?.title ?? copy.title}</h2>
          <p id={hint}>{copy.move}</p>
        </div>
        <button
          type="button"
          className="xm-crop__close"
          aria-label={copy.cancel}
          disabled={busy}
          onClick={() => finish(null)}
        >
          <svg width="18" height="18" viewBox="0 0 20 20" fill="none" aria-hidden="true">
            <path d="m5 5 10 10M15 5 5 15" stroke="currentColor" strokeWidth="1.6" />
          </svg>
        </button>
      </header>
      <div className="xm-crop__body">
        <div className="xm-crop__preview">
          {bitmap ? (
            <Cropper
              key={ratio}
              image={bitmap.url}
              crop={crop}
              zoom={zoom}
              aspect={aspect}
              minZoom={1}
              maxZoom={4}
              objectFit="contain"
              cropShape={options.avatar ? 'round' : 'rect'}
              showGrid={!options.avatar}
              disableAutomaticStylesInjection
              onWheelRequest={() => {
                // The cropper reports its first wheel movement before onInteractionStart.
                if (!lock.current) dispatch({ type: 'start', source: 'wheel' });
                return !lock.current;
              }}
              onInteractionStart={({ source }) => dispatch({ type: 'start', source })}
              onInteractionEnd={({ source }) => dispatch({ type: 'end', source })}
              onCropChange={(crop) => {
                if (!lock.current) dispatch({ type: 'change', value: { crop } });
              }}
              onZoomChange={(zoom) => {
                if (!lock.current) dispatch({ type: 'change', value: { zoom } });
              }}
              onCropAreaChange={(_, area) => setSelection({ ratio, area })}
              cropperProps={{ 'aria-label': copy.preview, 'aria-describedby': hint, role: 'group' }}
              mediaProps={{ alt: '' }}
              keyboardStep={5}
            />
          ) : (
            <span role="status">{error === 'read' ? copy.error : copy.load}</span>
          )}
        </div>
        {bitmap && (
          <div className="xm-crop__meta">
            <span title={bitmap.file.name}>{bitmap.file.name}</span>
            <output>{size ? size.width + ' × ' + size.height + ' px' : ''}</output>
          </div>
        )}
        {!options.avatar && (
          <div className="xm-crop__ratios" role="group" aria-label={copy.ratio}>
            <strong>{copy.ratio}</strong>
            <div>
              {choices.map((r) => (
                <button
                  key={r}
                  type="button"
                  aria-pressed={r === ratio}
                  disabled={!bitmap || busy}
                  onClick={() =>
                    dispatch({ type: 'step', value: { ratio: r, crop: { x: 0, y: 0 } } })
                  }
                >
                  {r === 'source' ? copy.originalRatio : r}
                </button>
              ))}
            </div>
          </div>
        )}
        <div className="xm-crop__scale">
          <label htmlFor={slider}>{copy.zoom}</label>
          <input
            id={slider}
            type="range"
            min={1}
            max={4}
            step={0.01}
            value={zoom}
            aria-valuetext={Math.round(zoom * 100) + '%'}
            disabled={!bitmap || busy}
            onChange={(e) => {
              dispatch({ type: 'start', source: 'slider' });
              dispatch({ type: 'change', value: { zoom: Number(e.target.value) } });
            }}
            onPointerUp={endSlider}
            onPointerCancel={endSlider}
            onKeyUp={endSlider}
            onBlur={endSlider}
          />
          <output>{Math.round(zoom * 100)}%</output>
        </div>
        <div className="xm-crop__history">
          <button
            type="button"
            disabled={!bitmap || busy || !past.length}
            aria-keyshortcuts="Control+z Meta+z"
            onClick={() => dispatch({ type: 'undo' })}
          >
            {copy.undo}
          </button>
          <button
            type="button"
            disabled={!bitmap || busy || !future.length}
            aria-keyshortcuts="Control+y Control+Shift+z Meta+Shift+z"
            onClick={() => dispatch({ type: 'redo' })}
          >
            {copy.redo}
          </button>
          <button
            type="button"
            className="xm-crop__text"
            disabled={!bitmap || busy}
            onClick={() => dispatch({ type: 'step', value: cropHistory(initialRatio).current })}
          >
            {copy.reset}
          </button>
        </div>
        {options.qr && <p className="xm-crop__note">{copy.qr}</p>}
        {bitmap?.animated && <p className="xm-crop__note">{copy.animation}</p>}
        {error === 'export' && (
          <p className="xm-crop__alert" role="alert">
            {copy.exportError}
          </p>
        )}
      </div>
      <footer className="xm-crop__footer">
        <button type="button" onClick={() => finish(null)} disabled={busy}>
          {copy.cancel}
        </button>
        <button
          type="button"
          disabled={(!bitmap && source instanceof File) || busy}
          onClick={() => finish({ kind: 'original' })}
        >
          {options.labels?.original ?? copy.original}
        </button>
        <button
          type="button"
          className="xm-crop__apply"
          disabled={!bitmap || !area || busy}
          onClick={() => void apply()}
        >
          {options.labels?.apply ?? copy.apply}
        </button>
      </footer>
    </dialog>
  );
}
