import type { AssetEntry, AssetPurpose } from './asset-queue';

type Input = AssetEntry & { file: File };

export function nameable(entries: AssetEntry[]): entries is Input[] {
  return (
    entries.length >= 2 &&
    entries.length <= 100 &&
    entries.every(
      (entry) =>
        entry.phase === 'ready' &&
        !('savedId' in entry.file) &&
        /\.(jpe?g|webp|png|gif|pdf)$/i.test(entry.file.name),
    )
  );
}

export function nameJob(entries: Input[], purpose: AssetPurpose, now: number) {
  if (!nameable(entries)) throw new Error('仅支持 2 至 100 项未上传素材。');
  return {
    format: 'xmarching.assets.v1',
    batch: crypto.randomUUID(),
    purpose,
    expiresAt: new Date(now + 30 * 60 * 1000).toISOString(),
    items: entries.map(({ file }, index) => ({
      row: index + 1,
      extension: file.name.slice(file.name.lastIndexOf('.')).toLowerCase(),
    })),
  };
}

export type NameJob = ReturnType<typeof nameJob>;

export function readNames(text: string, job: NameJob, now: number) {
  if (now >= Date.parse(job.expiresAt)) throw new Error('本批清单已过期，请重新整理。');
  if (text.length > 65536) throw new Error('建议文件过大。');
  let result: unknown;
  try {
    result = JSON.parse(text);
  } catch {
    throw new Error('请选择本批生成的 names.json。');
  }
  if (
    !result ||
    typeof result !== 'object' ||
    !('batch' in result) ||
    result.batch !== job.batch ||
    !('format' in result) ||
    result.format !== 'xmarching.assets.names.v1' ||
    Object.keys(result).length !== 3 ||
    !('names' in result) ||
    !Array.isArray(result.names) ||
    result.names.length !== job.items.length
  )
    throw new Error('批次、格式或素材数量不匹配。');
  const values: unknown[] = result.names;
  const names = job.items.map(({ extension }, i) => {
    const value = values[i];
    if (
      typeof value !== 'string' ||
      !/^[\p{L}\p{N}][\p{L}\p{N} _-]{0,79}$/u.test(value) ||
      value.trim() !== value
    )
      throw new Error('第 ' + (i + 1) + ' 项名称无效，只允许文字、数字、空格、横线和下划线。');
    return value.normalize('NFC') + extension;
  });
  if (new Set(names.map((name) => name.toLowerCase())).size !== names.length)
    throw new Error('名称重复，请重新整理。');
  return names;
}

export function applyNames(
  entries: Input[],
  snapshot: Input[],
  job: NameJob,
  text: string,
  now: number,
) {
  if (
    !nameable(entries) ||
    entries.length !== snapshot.length ||
    entries.some((entry, i) => entry.file !== snapshot[i]?.file || entry.key !== snapshot[i]?.key)
  )
    throw new Error('素材已更换，请重新整理。');
  const names = readNames(text, job, now);
  return entries.map((entry, i) => ({
    ...entry,
    file: new File([entry.file], names[i], {
      type: entry.file.type,
      lastModified: entry.file.lastModified,
    }),
  }));
}
