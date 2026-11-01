import { clsx } from 'clsx';

/** 后台编辑的富文本。后端保存时已经清洗过（只保留安全的标签和属性），这里直接输出 */
export function RichContent({ html, className }: { html: string; className?: string }) {
  return (
    <div className={clsx('rich-content', className)} dangerouslySetInnerHTML={{ __html: html }} />
  );
}
