import {
  BoldOutlined,
  ItalicOutlined,
  LinkOutlined,
  LoadingOutlined,
  MinusOutlined,
  OrderedListOutlined,
  PictureOutlined,
  RedoOutlined,
  StrikethroughOutlined,
  UnderlineOutlined,
  UndoOutlined,
  UnorderedListOutlined,
} from '@ant-design/icons';
import Image from '@tiptap/extension-image';
import { EditorContent, useEditor, useEditorState, type Editor } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import { App, Button, Divider, Input, Popover, Space, Tooltip } from 'antd';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useApiErrorHandler } from '../errors';
import { useI18n } from '../i18n';
import { uploadFile, UploadError } from './content';
import './rich-text.css';

/**
 * 只开放后端富文本清洗允许的格式（server/src/domain/content/rich-text.ts）：
 * 段落、二到四级标题、加粗、斜体、下划线、删除线、引用、列表、分隔线、链接、图片。
 * 图片必须是上传到素材库的文件，外部图片会被后端去掉。
 */
const extensions = [
  StarterKit.configure({
    heading: { levels: [2, 3, 4] },
    code: false,
    codeBlock: false,
    link: { openOnClick: false, autolink: true, defaultProtocol: 'https' },
  }),
  Image,
];

function ToolButton({
  title,
  icon,
  active,
  disabled,
  onClick,
}: {
  title: string;
  icon: ReactNode;
  active?: boolean;
  disabled?: boolean;
  onClick: () => void;
}) {
  return (
    <Tooltip title={title}>
      <Button
        type={active ? 'primary' : 'text'}
        size="small"
        icon={icon}
        aria-label={title}
        aria-pressed={active}
        disabled={disabled}
        onClick={onClick}
      />
    </Tooltip>
  );
}

function LinkButton({ editor, active }: { editor: Editor; active: boolean }) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const [href, setHref] = useState('');
  const apply = () => {
    const value = href.trim();
    const chain = editor.chain().focus().extendMarkRange('link');
    if (value) chain.setLink({ href: value }).run();
    else chain.unsetLink().run();
    setOpen(false);
  };
  return (
    <Popover
      trigger="click"
      open={open}
      onOpenChange={(next) => {
        if (next) setHref((editor.getAttributes('link').href as string | undefined) ?? '');
        setOpen(next);
      }}
      content={
        <Space.Compact style={{ width: 320 }}>
          <Input
            autoFocus
            placeholder="https://"
            value={href}
            onChange={(event) => setHref(event.target.value)}
            onPressEnter={apply}
          />
          <Button type="primary" onClick={apply}>
            {t('common.ok')}
          </Button>
        </Space.Compact>
      }
    >
      <Tooltip title={t('editor.link')}>
        <Button
          type={active ? 'primary' : 'text'}
          size="small"
          icon={<LinkOutlined />}
          aria-label={t('editor.link')}
        />
      </Tooltip>
    </Popover>
  );
}

/** 富文本编辑器，值为 HTML；空内容返回空字符串 */
export function RichTextEditor({
  value,
  onChange,
  disabled = false,
  minHeight = 320,
}: {
  value?: string;
  onChange?: (html: string) => void;
  disabled?: boolean;
  minHeight?: number;
}) {
  const { t } = useI18n();
  const { message } = App.useApp();
  const handleError = useApiErrorHandler();
  const fileInput = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const editor = useEditor({
    extensions,
    content: value ?? '',
    editable: !disabled,
    onUpdate: ({ editor: current }) => onChange?.(current.isEmpty ? '' : current.getHTML()),
  });
  const state = useEditorState({
    editor,
    selector: ({ editor: current }) => ({
      h2: current.isActive('heading', { level: 2 }),
      h3: current.isActive('heading', { level: 3 }),
      bold: current.isActive('bold'),
      italic: current.isActive('italic'),
      underline: current.isActive('underline'),
      strike: current.isActive('strike'),
      bulletList: current.isActive('bulletList'),
      orderedList: current.isActive('orderedList'),
      blockquote: current.isActive('blockquote'),
      link: current.isActive('link'),
      canUndo: current.can().undo(),
      canRedo: current.can().redo(),
    }),
  });

  useEffect(() => {
    // 不触发 update：切换可编辑状态不算内容修改
    editor.setEditable(!disabled, false);
  }, [editor, disabled]);

  // 表单重置或载入数据时同步进编辑器；编辑器自己产生的变化不再写回
  useEffect(() => {
    const html = value ?? '';
    if (editor.isEmpty ? html !== '' : editor.getHTML() !== html)
      editor.commands.setContent(html, { emitUpdate: false });
  }, [editor, value]);

  const insertImage = async (file: File) => {
    setUploading(true);
    try {
      const uploaded = await uploadFile(file, 'CONTENT_IMAGE');
      if (uploaded.url) editor.chain().focus().setImage({ src: uploaded.url, alt: '' }).run();
    } catch (error) {
      if (error instanceof UploadError) message.error(t('upload.failed'));
      else handleError(error);
    } finally {
      setUploading(false);
    }
  };

  const chain = () => editor.chain().focus();
  return (
    <div className="xm-editor">
      <div className="xm-editor-toolbar" hidden={disabled}>
        <ToolButton
          title={t('editor.heading2')}
          icon={<b>H2</b>}
          active={state.h2}
          onClick={() => chain().toggleHeading({ level: 2 }).run()}
        />
        <ToolButton
          title={t('editor.heading3')}
          icon={<b>H3</b>}
          active={state.h3}
          onClick={() => chain().toggleHeading({ level: 3 }).run()}
        />
        <Divider type="vertical" />
        <ToolButton
          title={t('editor.bold')}
          icon={<BoldOutlined />}
          active={state.bold}
          onClick={() => chain().toggleBold().run()}
        />
        <ToolButton
          title={t('editor.italic')}
          icon={<ItalicOutlined />}
          active={state.italic}
          onClick={() => chain().toggleItalic().run()}
        />
        <ToolButton
          title={t('editor.underline')}
          icon={<UnderlineOutlined />}
          active={state.underline}
          onClick={() => chain().toggleUnderline().run()}
        />
        <ToolButton
          title={t('editor.strike')}
          icon={<StrikethroughOutlined />}
          active={state.strike}
          onClick={() => chain().toggleStrike().run()}
        />
        <Divider type="vertical" />
        <ToolButton
          title={t('editor.bulletList')}
          icon={<UnorderedListOutlined />}
          active={state.bulletList}
          onClick={() => chain().toggleBulletList().run()}
        />
        <ToolButton
          title={t('editor.orderedList')}
          icon={<OrderedListOutlined />}
          active={state.orderedList}
          onClick={() => chain().toggleOrderedList().run()}
        />
        <ToolButton
          title={t('editor.quote')}
          icon={<b>“</b>}
          active={state.blockquote}
          onClick={() => chain().toggleBlockquote().run()}
        />
        <ToolButton
          title={t('editor.divider')}
          icon={<MinusOutlined />}
          onClick={() => chain().setHorizontalRule().run()}
        />
        <Divider type="vertical" />
        <LinkButton editor={editor} active={state.link} />
        <ToolButton
          title={t('editor.image')}
          icon={uploading ? <LoadingOutlined /> : <PictureOutlined />}
          disabled={uploading}
          onClick={() => fileInput.current?.click()}
        />
        <input
          ref={fileInput}
          type="file"
          accept="image/jpeg,image/png,image/webp,image/gif"
          style={{ display: 'none' }}
          onChange={(event) => {
            const file = event.target.files?.[0];
            event.target.value = '';
            if (file) void insertImage(file);
          }}
        />
        <Divider type="vertical" />
        <ToolButton
          title={t('editor.undo')}
          icon={<UndoOutlined />}
          disabled={!state.canUndo}
          onClick={() => chain().undo().run()}
        />
        <ToolButton
          title={t('editor.redo')}
          icon={<RedoOutlined />}
          disabled={!state.canRedo}
          onClick={() => chain().redo().run()}
        />
      </div>
      <EditorContent editor={editor} className="xm-editor-content" style={{ minHeight }} />
    </div>
  );
}
