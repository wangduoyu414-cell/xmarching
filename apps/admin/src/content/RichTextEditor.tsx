import {
  BoldOutlined,
  EditOutlined,
  TableOutlined,
  InsertRowBelowOutlined,
  InsertRowRightOutlined,
  DeleteRowOutlined,
  DeleteColumnOutlined,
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
import { cropCopy, isImageFile, useImageCrop } from '@xmarching/image-editor';
import Image from '@tiptap/extension-image';
import { TableKit } from '@tiptap/extension-table';
import { EditorContent, useEditor, useEditorState, type Editor } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import { App, Button, Divider, Input, Popover, Space, Tooltip } from 'antd';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useAuth } from '../auth';
import { useApiErrorHandler } from '../errors';
import { useI18n } from '../i18n';
import { uploadFile, UploadError } from './content';
import './rich-text.css';

/**
 * 只开放后端富文本清洗允许的格式（server/src/domain/content/rich-text.ts）：
 * 段落、二到四级标题、加粗、斜体、下划线、删除线、引用、列表、分隔线、链接、图片和表格。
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
  TableKit,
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
type EditorProps = {
  value?: string;
  onChange?: (html: string) => void;
  onBusy?: (busy: boolean) => void;
  disabled?: boolean;
  minHeight?: number;
};
export function RichTextEditor(props: EditorProps) {
  const { pick } = useI18n();
  const [editingSource, setEditingSource] = useState(false);
  // Tiptap 没有对应节点或样式时保留原 HTML，避免修改其他段落时抹去旧内容。
  if (
    editingSource ||
    /<(?:figure|figcaption|iframe)\b|<span\b[^>]*\sstyle\s*=/i.test(props.value ?? '')
  ) {
    return (
      <label>
        {pick(['正文 HTML（保留原有格式）', 'Article HTML (preserves original formatting)'])}
        <Input.TextArea
          value={props.value}
          disabled={props.disabled}
          rows={12}
          onFocus={() => setEditingSource(true)}
          onBlur={() => setEditingSource(false)}
          onChange={(e) => props.onChange?.(e.target.value)}
        />
      </label>
    );
  }
  return <VisualEditor {...props} />;
}
function VisualEditor(props: EditorProps) {
  const editor = useEditor({
    // 等 React 提交后再创建实例，避免并发渲染暂停时 Tiptap 提前回收未挂载的编辑器。
    immediatelyRender: false,
    extensions,
    content: props.value ?? '',
    editable: !props.disabled,
    onUpdate: ({ editor: current }) => {
      if (!current.isDestroyed) props.onChange?.(current.isEmpty ? '' : current.getHTML());
    },
  });
  if (!editor || editor.isDestroyed) return null;
  return <EditorSurface {...props} editor={editor} />;
}

function EditorSurface({
  editor,
  value,
  onBusy,
  disabled = false,
  minHeight = 320,
}: EditorProps & { editor: Editor }) {
  const { t, pick, locale } = useI18n();
  const crop = useImageCrop(locale, 'admin');
  const { can } = useAuth();
  const { message } = App.useApp();
  const handleError = useApiErrorHandler();
  const fileInput = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const state = useEditorState({
    editor,
    selector: ({ editor: current }) => ({
      image: current.isActive('image'),
      h2: current.isActive('heading', { level: 2 }),
      h3: current.isActive('heading', { level: 3 }),
      table: current.isActive('table'),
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
    if (!editor.isDestroyed) editor.setEditable(!disabled, false);
  }, [editor, disabled]);

  // 表单重置或载入数据时同步进编辑器；编辑器自己产生的变化不再写回
  useEffect(() => {
    if (editor.isDestroyed) return;
    const html = value ?? '';
    if (editor.isEmpty ? html !== '' : editor.getHTML() !== html)
      editor.commands.setContent(html, { emitUpdate: false });
  }, [editor, value]);

  const handleImageError = (error: unknown) => {
    if (error instanceof UploadError) message.error(t('upload.failed'));
    else handleError(error);
  };
  const insertImages = async (files: File[]) => {
    if (disabled || uploading || !(can('file:write') || can('file:content'))) return;
    setUploading(true);
    onBusy?.(true);
    try {
      for (const source of files) {
        const file = await crop.editFile(source);
        if (!file || editor.isDestroyed) continue;
        const uploaded = await uploadFile(file, 'CONTENT_IMAGE');
        if (uploaded.url && !editor.isDestroyed)
          editor.chain().focus().setImage({ src: uploaded.url, alt: '' }).run();
      }
    } catch (error) {
      handleImageError(error);
    } finally {
      setUploading(false);
      onBusy?.(false);
    }
  };
  const adjustSelected = async () => {
    const pos = editor.state.selection.from;
    const node = editor.state.doc.nodeAt(pos);
    if (node?.type.name !== 'image') return;
    setUploading(true);
    onBusy?.(true);
    try {
      const result = await crop.edit({ url: node.attrs.src });
      if (result?.kind !== 'crop' || editor.isDestroyed) return;
      const uploaded = await uploadFile(result.file, 'CONTENT_IMAGE');
      if (uploaded.url && !editor.isDestroyed && editor.state.doc.nodeAt(pos) === node)
        editor.view.dispatch(
          editor.state.tr.setNodeMarkup(pos, undefined, { ...node.attrs, src: uploaded.url }),
        );
    } catch (error) {
      handleImageError(error);
    } finally {
      setUploading(false);
      onBusy?.(false);
    }
  };
  const chain = () => editor.chain().focus();
  return (
    <div
      className="xm-editor"
      onPasteCapture={(e) => {
        const files = Array.from(e.clipboardData.files).filter(isImageFile);
        if (files.length && !disabled) {
          e.preventDefault();
          e.stopPropagation();
          void insertImages(files);
        }
      }}
      onDropCapture={(e) => {
        const files = Array.from(e.dataTransfer.files).filter(isImageFile);
        if (files.length && !disabled) {
          e.preventDefault();
          e.stopPropagation();
          const pos = editor.view.posAtCoords({ left: e.clientX, top: e.clientY });
          if (pos) editor.commands.setTextSelection(pos.pos);
          void insertImages(files);
        }
      }}
    >
      {crop.dialog}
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
        <ToolButton
          title={pick(['插入表格', 'Insert table'])}
          icon={<TableOutlined />}
          onClick={() => chain().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run()}
        />
        {state.table && (
          <>
            <ToolButton
              title={pick(['在下方插入行', 'Add row below'])}
              icon={<InsertRowBelowOutlined />}
              onClick={() => chain().addRowAfter().run()}
            />
            <ToolButton
              title={pick(['在右侧插入列', 'Add column to right'])}
              icon={<InsertRowRightOutlined />}
              onClick={() => chain().addColumnAfter().run()}
            />
            <ToolButton
              title={pick(['删除当前行', 'Delete row'])}
              icon={<DeleteRowOutlined />}
              onClick={() => chain().deleteRow().run()}
            />
            <ToolButton
              title={pick(['删除当前列', 'Delete column'])}
              icon={<DeleteColumnOutlined />}
              onClick={() => chain().deleteColumn().run()}
            />
          </>
        )}
        <LinkButton editor={editor} active={state.link} />
        <ToolButton
          title={t('editor.image')}
          icon={uploading ? <LoadingOutlined /> : <PictureOutlined />}
          disabled={uploading || !(can('file:write') || can('file:content'))}
          onClick={() => fileInput.current?.click()}
        />
        {state.image && (
          <ToolButton
            title={cropCopy(locale).title}
            icon={<EditOutlined />}
            disabled={uploading || !(can('file:write') || can('file:content'))}
            onClick={() => void adjustSelected()}
          />
        )}
        <input
          ref={fileInput}
          type="file"
          accept="image/jpeg,image/png,image/webp,image/gif"
          style={{ display: 'none' }}
          onChange={(event) => {
            const file = event.target.files?.[0];
            event.target.value = '';
            if (file) void insertImages([file]);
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
