'use client';

import Image from 'next/image';
import { ImagePlus, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

const formats = ['image/jpeg', 'image/png', 'image/webp'];
const maximum = 6;

function ImagePreview({ file, remove }: { file: File; remove: () => void }) {
  const [preview, setPreview] = useState<{ file: File; url: string }>();
  useEffect(() => {
    const url = URL.createObjectURL(file);
    const image = new window.Image();
    image.onload = () => setPreview({ file, url });
    image.onerror = () => setPreview({ file, url: '' });
    image.src = url;
    return () => {
      image.onload = image.onerror = null;
      URL.revokeObjectURL(url);
    };
  }, [file]);
  return (
    <li className="relative min-w-0">
      <div className="grid aspect-[4/3] place-items-center rounded bg-surface">
        {preview?.file === file &&
          (preview.url ? (
            <Image
              unoptimized
              src={preview.url}
              width={160}
              height={120}
              alt={file.name}
              className="aspect-[4/3] w-full object-contain"
            />
          ) : (
            <span role="alert" className="text-sm text-zhu-text">
              无法预览，请换图
            </span>
          ))}
      </div>
      <button
        type="button"
        onClick={remove}
        aria-label={'移除图片 ' + file.name}
        className="absolute right-0 top-0 grid size-11 place-items-center text-white"
      >
        <X className="size-7 rounded-[3px] bg-navy p-1.5" aria-hidden="true" />
      </button>
      <span className="mt-1 block truncate text-xs text-muted">{file.name}</span>
    </li>
  );
}

export function HomeworkImagePicker({
  files,
  change,
  disabled,
}: {
  files: File[];
  change: (files: File[]) => void;
  disabled: boolean;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [error, setError] = useState('');
  function select(selected: File[]) {
    if (!selected.length) return;
    if (files.length + selected.length > maximum) return setError('一份作业最多上传 6 张图片。');
    if (selected.some((file) => !file.size || !formats.includes(file.type)))
      return setError('请选择 JPG、PNG 或 WebP 图片。');
    if (selected.some((file) => file.size > 10 * 1024 ** 2))
      return setError('每张图片不能超过 10 MB，请压缩后再选择。');
    setError('');
    change([...files, ...selected]);
  }
  return (
    <fieldset className="min-w-0" disabled={disabled}>
      <legend className="text-sm font-semibold">作业配图（可选）</legend>
      <p className="mt-1 text-sm text-muted">
        可添加乐谱、指法或队形示意图。支持 JPG、PNG、WebP，最多 6 张，每张不超过 10 MB。
      </p>
      <input
        ref={input}
        type="file"
        multiple
        hidden
        accept={formats.join(',')}
        aria-label="选择作业图片"
        onChange={(event) => {
          select(Array.from(event.target.files ?? []));
          event.target.value = '';
        }}
      />
      {files.length > 0 && (
        <ul className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3">
          {files.map((file, index) => (
            <ImagePreview
              key={file.name + index}
              file={file}
              remove={() => {
                change(files.filter((_, i) => i !== index));
                setError('');
              }}
            />
          ))}
        </ul>
      )}
      {files.length < maximum && (
        <button type="button" className="btn btn-ghost mt-3" onClick={() => input.current?.click()}>
          <ImagePlus className="size-5" aria-hidden="true" />
          添加图片
        </button>
      )}
      {error && (
        <p role="alert" className="mt-2 text-sm text-zhu-text">
          {error}
        </p>
      )}
    </fieldset>
  );
}

export function HomeworkImages({ urls }: { urls?: string[] }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [selected, setSelected] = useState<number | null>(null);
  if (!urls?.length) return null;
  return (
    <div className="mt-3 max-w-2xl">
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        {urls.map((url, index) => (
          <button
            key={url}
            type="button"
            onClick={() => {
              setSelected(index);
              dialog.current?.showModal();
            }}
            aria-label={'放大作业图片 ' + (index + 1)}
          >
            <Image
              unoptimized
              loading="eager"
              width={240}
              height={180}
              className="aspect-[4/3] w-full rounded bg-surface object-contain"
              src={url}
              alt={'作业配图 ' + (index + 1)}
            />
          </button>
        ))}
      </div>
      <dialog
        ref={dialog}
        onClose={() => setSelected(null)}
        aria-label="作业图片"
        className="m-auto max-h-[95dvh] max-w-[96vw] rounded bg-paper p-2 text-ink backdrop:bg-night/75"
      >
        <div className="flex items-center justify-between gap-6 px-2 pb-2 text-sm">
          <span>{selected !== null && `作业配图 ${selected + 1} / ${urls.length}`}</span>
          <button type="button" className="btn btn-ghost" onClick={() => dialog.current?.close()}>
            关闭
          </button>
        </div>
        {selected !== null && urls[selected] && (
          <Image
            unoptimized
            loading="eager"
            width={1400}
            height={1000}
            src={urls[selected]}
            className="max-h-[80dvh] w-auto max-w-full object-contain"
            alt={'作业配图原图 ' + (selected + 1)}
          />
        )}
      </dialog>
    </div>
  );
}
