'use client';

import { Captions } from 'lucide-react';
import { useEffect, useState, type RefObject } from 'react';

/** 读取原生或 HLS 注册的字幕轨。隐藏轨仍由媒体时钟更新，文字在画面外层正向排版。 */
export function VideoCaptions({ video }: { video: RefObject<HTMLVideoElement | null> }) {
  const [tracks, setTracks] = useState<TextTrack[]>([]);
  const [selected, setSelected] = useState<TextTrack>();
  const [caption, setCaption] = useState('');
  useEffect(() => {
    const list = video.current?.textTracks;
    if (!list) return;
    let active: TextTrack | undefined;
    const read = () => {
      const lines = Array.from(active?.activeCues ?? [], (cue) => {
        const vtt = cue as VTTCue;
        return vtt.getCueAsHTML?.().textContent ?? vtt.text ?? '';
      });
      setCaption(lines.join('\n'));
    };
    const update = () => {
      const options = Array.from(list).filter((t) => ['captions', 'subtitles'].includes(t.kind));
      const next =
        options.find((t) => t.mode === 'showing') ?? options.find((t) => t.mode === 'hidden');
      if (next?.mode === 'showing') next.mode = 'hidden';
      active?.removeEventListener('cuechange', read);
      active = next;
      active?.addEventListener('cuechange', read);
      setTracks(options);
      setSelected(active);
      read();
    };
    update();
    list.addEventListener('addtrack', update);
    list.addEventListener('removetrack', update);
    list.addEventListener('change', update);
    return () => {
      list.removeEventListener('addtrack', update);
      list.removeEventListener('removetrack', update);
      list.removeEventListener('change', update);
      active?.removeEventListener('cuechange', read);
    };
  }, [video]);

  if (!tracks.length) return null;
  return (
    <>
      <label className="absolute right-2 top-2 grid size-11 place-items-center rounded-[3px] bg-black/60 focus-within:ring-2 focus-within:ring-teng">
        <Captions aria-hidden="true" className={selected ? 'size-5 text-teng' : 'size-5'} />
        <select
          aria-label="字幕"
          className="absolute inset-0 size-full cursor-pointer text-ink opacity-0"
          value={selected ? tracks.indexOf(selected) : -1}
          onChange={(event) => {
            const index = Number(event.target.value);
            tracks.forEach((track, i) => {
              track.mode = i === index ? 'hidden' : 'disabled';
            });
          }}
        >
          <option value={-1}>关闭字幕</option>
          {tracks.map((track, index) => (
            <option key={index} value={index}>
              {track.label || track.language || '字幕 ' + (index + 1)}
            </option>
          ))}
        </select>
      </label>
      {caption && (
        <div className="pointer-events-none absolute inset-x-2 bottom-[5%] text-center text-[0.9375rem] leading-relaxed text-white sm:text-lg">
          <span className="box-decoration-clone whitespace-pre-line rounded-sm bg-night/90 px-2 py-0.5 [overflow-wrap:anywhere]">
            {caption}
          </span>
        </div>
      )}
    </>
  );
}
