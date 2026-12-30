'use client';

import { Paperclip, X } from 'lucide-react';
import { useRef, useState } from 'react';
import { UploadError, uploadMedia } from '@/lib/homework';
import { errorText } from '@/lib/client';

export type Uploaded = { id: string; name: string };

/**
 * 证明材料和附件：图片或 PDF，存在私有桶里，只给审核的人或对方看。
 * 上传完成才算选好；提交时只传文件 id。
 */
export function EvidencePicker({
  files,
  onChange,
  purpose = 'VERIFICATION_EVIDENCE',
  label = '添加证明（图片或 PDF）',
  max = 5,
  onBusy,
}: {
  files: Uploaded[];
  onChange: (files: Uploaded[]) => void;
  /** 证明材料用 VERIFICATION_EVIDENCE；投递附件、需求单附件各有自己的用途 */
  purpose?:
    | 'VERIFICATION_EVIDENCE'
    | 'OPPORTUNITY_ATTACHMENT'
    | 'MATCHING_ATTACHMENT'
    | 'ORG_PRODUCT_IMAGE'
    | 'MARKET_ASSET';
  label?: string;
  max?: number;
  onBusy?: (uploading: boolean) => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [progress, setProgress] = useState<number | null>(null);
  const [error, setError] = useState('');
  async function add(list: FileList | null) {
    if (!list?.length || progress !== null) return;
    if (files.length + list.length > max) {
      setError('还可以选择 ' + (max - files.length) + ' 个文件。请减少数量后再试。');
      if (input.current) input.current.value = '';
      return;
    }
    onBusy?.(true);
    setError('');
    let next = files;
    const selected = [...list];
    for (const [index, file] of selected.entries()) {
      setProgress(0);
      try {
        const id = await uploadMedia(file, file.name, setProgress, purpose);
        next = [...next, { id, name: file.name }];
        onChange(next);
      } catch (e) {
        const issue = e instanceof UploadError ? '请检查网络后重试。' : errorText(e);
        setError(
          '已上传 ' +
            index +
            '/' +
            selected.length +
            ' 个文件。「' +
            file.name +
            '」上传失败，后续文件尚未上传。' +
            issue,
        );
        break;
      }
    }
    setProgress(null);
    onBusy?.(false);
    if (input.current) input.current.value = '';
  }
  return (
    <div>
      {files.length > 0 && (
        <ul className="mb-2 space-y-1">
          {files.map((f) => (
            <li key={f.id} className="flex items-center gap-2 text-sm">
              <Paperclip aria-hidden="true" className="size-4 shrink-0 text-muted" />
              <span className="min-w-0 flex-1 truncate">{f.name}</span>
              <button
                type="button"
                aria-label={`去掉 ${f.name}`}
                disabled={progress !== null}
                onClick={() => onChange(files.filter((x) => x.id !== f.id))}
                className="grid size-11 place-items-center text-muted disabled:opacity-50"
              >
                <X aria-hidden="true" className="size-4" />
              </button>
            </li>
          ))}
        </ul>
      )}
      {files.length < max && (
        <label className="btn btn-ghost btn-sm cursor-pointer">
          <Paperclip aria-hidden="true" className="size-4" />
          {progress === null ? label : `上传中 ${Math.round(progress * 100)}%`}
          <input
            ref={input}
            type="file"
            accept={
              purpose === 'MARKET_ASSET'
                ? 'application/pdf,.pdf,.glb,model/gltf-binary'
                : 'image/*,application/pdf'
            }
            multiple
            disabled={progress !== null}
            onChange={(event) => void add(event.target.files)}
            className="sr-only"
          />
        </label>
      )}
      {error && (
        <p role="alert" className="mt-1 text-sm text-zhu-text [overflow-wrap:anywhere]">
          {error}
        </p>
      )}
    </div>
  );
}
