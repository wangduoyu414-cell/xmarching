import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { initialData, payload } from '../management/Fields';
import { fieldsFor } from '../management/model';
import { chooseImage, PlacementPreview } from './ImageUpload';
import { fieldPlacement, imageSlotKeys } from './imagePlacement';

const { upload } = vi.hoisted(() => ({ upload: vi.fn() }));
vi.mock('antd', () => ({ Image: 'img' }));
vi.mock('@ant-design/icons', () => ({ CaretRightOutlined: 'span' }));
vi.mock('@xmarching/image-editor', () => ({}));
vi.mock('./content', () => ({ uploadFile: upload }));
vi.mock('../api', () => ({}));
vi.mock('../auth', () => ({}));
vi.mock('../errors', () => ({}));
vi.mock('../i18n', () => ({ useI18n: () => ({ pick: (text: string[]) => text[0] }) }));

const original = Object.freeze({ id: 'saved', url: '/original.jpg' });
const replacement = { id: 'new', url: '/new.jpg' };
const edit = vi.fn<Parameters<typeof chooseImage>[0]>();

describe('image placement', () => {
  beforeEach(() => {
    edit.mockReset();
    upload.mockReset().mockResolvedValue(replacement);
  });

  it('only assigns editor defaults to the intended fields', () => {
    expect(fieldPlacement('works', 'coverFileId')).toBe('work');
    expect(fieldPlacement('lessons', 'coverFileId')).toBe('lesson');
    expect(fieldPlacement('products', 'images', 0)).toBe('product');
    expect(fieldPlacement('products', 'images', 1)).toBe('productDetail');
    expect(fieldPlacement('banners', 'imagePc')).toBe('bannerPc');
    expect(fieldPlacement('banners', 'imageMobile')).toBe('bannerMobile');
    expect(fieldPlacement('courses', 'coverFileId')).toBeUndefined();
    expect(fieldPlacement('experts', 'photoFileId')).toBeUndefined();
    expect(fieldPlacement('banners', 'qrFileId')).toBeUndefined();
  });

  it('previews a lesson poster as a center crop and explains the course fallback', async () => {
    const html = renderToStaticMarkup(<PlacementPreview placement="lesson" value={original} />);
    expect(html).toContain('aspect-ratio:16 / 9');
    expect(html).toContain('object-fit:cover');
    expect(html).toContain('data-overlay="play"');
    expect(html).toContain('未设置时使用所属课程封面');
    edit.mockResolvedValueOnce(null);
    await chooseImage(edit, original, 'CONTENT_IMAGE', 'lesson');
    expect(edit.mock.calls[0][1]?.ratio).toBe('16:9');
    expect(upload).not.toHaveBeenCalled();
  });

  it('creates, replaces or clears only the lesson cover using the generated desk fields', () => {
    const create = fieldsFor('lessons', 'post');
    const patch = fieldsFor('lessons/{id}', 'patch');
    const saved = { version: 7, coverFileId: original };
    expect(payload(create, { coverFileId: replacement })).toEqual({ coverFileId: replacement.id });
    expect(initialData(patch, saved).coverFileId).toBe(original);
    expect(payload(patch, saved, saved)).toEqual({ version: 7 });
    expect(payload(patch, { coverFileId: replacement }, saved)).toEqual({
      version: 7,
      coverFileId: replacement.id,
    });
    expect(payload(patch, { coverFileId: null }, saved)).toEqual({ version: 7, coverFileId: null });
  });

  it('keeps the same image picker after a preceding removal and distinguishes repeated assets', () => {
    const keys = imageSlotKeys(['first', 'second', 'second', null, null]);
    expect(new Set(keys).size).toBe(5);
    expect(imageSlotKeys(['second', 'second', null, null])).toEqual(keys.slice(1));
    expect(imageSlotKeys(['replacement'])[0]).not.toBe(keys[0]);
  });

  it('keeps the original on cancellation and when reusing an asset', async () => {
    edit.mockResolvedValueOnce(null).mockResolvedValueOnce({ kind: 'original' });
    expect(await chooseImage(edit, original, 'CONTENT_IMAGE', 'event')).toBeUndefined();
    expect(edit.mock.calls[0][1]?.ratio).toBe('4:3');
    expect(await chooseImage(edit, original, 'CONTENT_IMAGE', 'work')).toBe(original);
    expect(edit.mock.calls[1][1]?.ratio).toBe('16:9');
    expect(upload).not.toHaveBeenCalled();
  });

  it('uploads only the chosen variant and keeps QR images at the source ratio', async () => {
    const crop = new File([], 'variant.jpg');
    edit
      .mockResolvedValueOnce({ kind: 'crop', file: crop })
      .mockResolvedValueOnce({ kind: 'original' });
    expect(await chooseImage(edit, original, 'CONTENT_IMAGE', 'product')).toEqual(replacement);
    expect(edit.mock.calls[0][1]?.ratio).toBe('1:1');
    expect(upload).toHaveBeenCalledWith(crop, 'CONTENT_IMAGE');
    expect(await chooseImage(edit, original, 'QR_CODE')).toBe(original);
    expect(edit.mock.calls[1][1]).toEqual({ qr: true });
    expect(upload).toHaveBeenCalledTimes(1);
  });

  it('keeps the full event image in the detail view and the 16:9 homepage card', () => {
    const preview = (value: typeof replacement | null) =>
      renderToStaticMarkup(
        <PlacementPreview placement="event" value={value} savedId={original.id} />,
      );
    const saved = preview(original);
    expect(saved).toContain('aspect-ratio:4 / 3');
    expect(saved).toContain('aspect-ratio:16 / 9');
    expect(saved.match(/object-fit:contain/g)).toHaveLength(2);
    expect(saved).not.toContain('object-fit:cover');
    expect(saved).not.toContain('待保存');
    expect(preview(replacement)).toContain('已选新图，待保存');
    expect(preview(replacement)).toContain('所有语言');
    expect(preview(replacement)).not.toContain(original.url);
    expect(preview(null)).toContain('已移除，待保存');
  });

  it('shows the full product in the list and the center crop in the gallery', () => {
    const main = renderToStaticMarkup(<PlacementPreview placement="product" value={original} />);
    expect(main.match(/aspect-ratio:1 \/ 1/g)).toHaveLength(2);
    expect(main.match(/object-fit:(contain|cover)/g)).toEqual([
      'object-fit:contain',
      'object-fit:cover',
    ]);
    const detail = renderToStaticMarkup(
      <PlacementPreview placement="productDetail" value={original} />,
    );
    expect(detail).not.toContain('object-fit:contain');
    expect(detail).toContain('object-fit:cover');
  });

  it('keeps each carousel preview scoped to its language and device', async () => {
    const local = new File([], 'mobile.png');
    edit.mockResolvedValueOnce({ kind: 'original' });
    expect(await chooseImage(edit, local, 'BANNER_IMAGE', 'bannerMobile')).toEqual(replacement);
    expect(upload).toHaveBeenCalledWith(local, 'BANNER_IMAGE');
    expect(edit.mock.calls[0][1]?.ratio).toBe('source');
    const html = renderToStaticMarkup(
      <PlacementPreview
        placement="bannerMobile"
        language="fr"
        value={replacement}
        savedId={null}
      />,
    );
    expect(html).toContain('手机示意 · fr');
    expect(html).toContain('aspect-ratio:358 / 192');
    expect(html).not.toContain('data-overlay');
    expect(html).not.toContain('所有语言');
    expect(html).not.toContain('桌面');
    const desktop = renderToStaticMarkup(
      <PlacementPreview placement="bannerPc" value={original} />,
    );
    expect(desktop).toContain('aspect-ratio:622 / 352');
    expect(desktop).toContain('aspect-ratio:324 / 352');
    expect(desktop).not.toContain('data-overlay');
  });
});
