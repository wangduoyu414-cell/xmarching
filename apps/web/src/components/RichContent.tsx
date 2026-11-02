import { clsx } from 'clsx';
import { cleanRichText } from '@/lib/rich-text';

/** 后台编辑的富文本。后端保存时已经清洗过，输出前按同样的规则再清洗一次（协作文档 §8.3） */
export function RichContent({ html, className }: { html: string; className?: string }) {
  return (
    <div
      className={clsx('rich-content', className)}
      dangerouslySetInnerHTML={{ __html: cleanRichText(html) }}
    />
  );
}
