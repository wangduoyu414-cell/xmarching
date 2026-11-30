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
}) {
  const input = useRef<HTMLInputElement>(null);
  const [progress, setProgress] = useState<number | null>(null);
  const [error, setError] = useState('');
  async function add(list: FileList | null) {
    if (!list?.length) return;
    setError('');
    let next = files;
    for (const file of [...list].slice(0, max - files.length)) {
      setProgress(0);
      try {
        const id = await uploadMedia(file, file.name, setProgress, purpose);
        next = [...next, { id, name: file.name }];
        onChange(next);
      } catch (e) {
        setError(e instanceof UploadError ? '上传没成功，请检查网络后重试。' : errorText(e));
        break;
      }
    }
    setProgress(null);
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
                onClick={() => onChange(files.filter((x) => x.id !== f.id))}
                className="grid size-8 place-items-center text-muted"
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
      {error && <p className="mt-1 text-sm text-zhu">{error}</p>}
    </div>
  );
}
