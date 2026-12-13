import type { CropOptions } from '@xmarching/image-editor';
import type { Bilingual } from '../i18n';

type Frame = {
  label: Bilingual;
  aspect: string;
  fit: 'cover' | 'contain';
  background?: string;
  overlay?: 'play';
};
type Placement = {
  ratio: CropOptions['ratio'];
  frames: Frame[];
  hint: Bilingual;
};

// edition.css gives desktop and tablet images 54% and 45% of the inner width.
// Sample viewports: 1,200, 768 and 390 px. Mobile image height is fixed at 12rem.
// Only the optional editor preset affects a crop. Display frames never change the file.
const placements = {
  event: {
    ratio: '4:3',
    frames: [
      {
        label: ['赛事详情 · 建议 4:3', 'Event page · suggested 4:3'],
        aspect: '4 / 3',
        fit: 'contain',
      },
      {
        label: ['首页赛事卡 · 16:9', 'Home event card · 16:9'],
        aspect: '16 / 9',
        fit: 'contain',
        background: '#0d2946',
      },
    ],
    hint: [
      '赛事详情和首页赛事卡都显示全图。封面比例与图框不同时会留边。',
      'The event page and homepage cards show the full cover with padding when the proportions differ.',
    ],
  },
  article: {
    ratio: 'source',
    frames: [
      {
        label: ['文章列表与正文 · 2:1', 'Article list and page · 2:1'],
        aspect: '2 / 1',
        background: '#0d2946',
        fit: 'cover',
      },
      {
        label: ['首页头条 · 16:10', 'Home lead story · 16:10'],
        aspect: '16 / 10',
        fit: 'cover',
        background: '#0d2946',
      },
    ],
    hint: [
      '竖图和接近方形的图片显示全图。宽高比达到 4:3 的横图居中裁切，请核对标题和人物是否完整。',
      'Portrait and near-square images appear in full. Landscape images at least 4:3 are center-cropped. Check faces and titles.',
    ],
  },
  work: {
    ratio: '16:9',
    frames: [
      {
        label: ['作品列表与播放器 · 16:9', 'Work list and player · 16:9'],
        aspect: '16 / 9',
        fit: 'contain',
        overlay: 'play',
      },
    ],
    hint: [
      '完整显示封面，比例不同时会留边。请让标题避开中央播放键。',
      'The full cover appears with padding as needed. Keep the title clear of the central play button.',
    ],
  },
  lesson: {
    ratio: '16:9',
    frames: [
      {
        label: ['课时播放器 · 16:9', 'Lesson player · 16:9'],
        aspect: '16 / 9',
        fit: 'cover',
        overlay: 'play',
      },
    ],
    hint: [
      '只在本节视频开播前显示。未设置时使用所属课程封面。请让主体避开中央播放键和底部课时标题。',
      'Shown before this video starts. Leave empty to use the course cover. Keep the subject clear of the play button and lesson title.',
    ],
  },
  product: {
    ratio: '1:1',
    frames: [
      {
        label: ['商品首图 · 列表 1:1', 'Main image · product list 1:1'],
        aspect: '1 / 1',
        fit: 'contain',
      },
      {
        label: ['商品详情与缩略图 · 1:1', 'Gallery and thumbnails · 1:1'],
        aspect: '1 / 1',
        fit: 'cover',
      },
    ],
    hint: [
      '列表显示全图，详情页居中裁切。请检查实物是否完整，颜色和款式是否与在售规格一致。',
      'The list shows the full image. The gallery crops from the center. Check that the entire product is visible and matches the variants on sale.',
    ],
  },
  productDetail: {
    ratio: '1:1',
    frames: [
      { label: ['商品详情图 · 1:1', 'Product gallery · 1:1'], aspect: '1 / 1', fit: 'cover' },
    ],
    hint: [
      '可展示实物细节、尺寸或规格对照。请检查标注是否完整。',
      'Show close-ups, measurements or variant comparisons. Check that labels are fully visible.',
    ],
  },
  bannerPc: {
    ratio: 'source',
    frames: [
      {
        label: ['首页轮播 · 桌面示意', 'Home carousel · desktop example'],
        aspect: '622 / 352',
        fit: 'cover',
      },
      {
        label: ['首页轮播 · 平板示意', 'Home carousel · tablet example'],
        aspect: '324 / 352',
        fit: 'cover',
      },
    ],
    hint: [
      '标题在图片左侧。桌面和平板共用这张图，图片会随屏宽和文案高度居中裁切。',
      'The title sits to the left of the image. Desktop and tablet share this image, cropped from the center to fit screen width and text height.',
    ],
  },
  bannerMobile: {
    ratio: 'source',
    frames: [
      {
        label: ['首页轮播 · 手机示意', 'Home carousel · phone example'],
        aspect: '358 / 192',
        fit: 'cover',
      },
    ],
    hint: [
      '标题在图片下方。手机轮播图高度固定，随屏宽居中裁切，请把主体放在画面中间。',
      'The title sits below the image. The mobile frame has a fixed height and crops to fit the screen width. Keep the subject centered.',
    ],
  },
} satisfies Record<string, Placement>;

export type ImagePlacement = keyof typeof placements;
export const imagePlacement = (use: ImagePlacement): Placement => placements[use];

/** Keep a picker with its asset when a preceding row is removed. IDs can be reused. */
export function imageSlotKeys(ids: unknown[]) {
  const seen = new Map<string, number>();
  return ids.map((value) => {
    const id = typeof value === 'string' ? value : '';
    const occurrence = seen.get(id) ?? 0;
    seen.set(id, occurrence + 1);
    return id + ':' + occurrence;
  });
}

export function fieldPlacement(
  resource: string | undefined,
  field: string,
  index = 0,
): ImagePlacement | undefined {
  if (resource === 'works' && field === 'coverFileId') return 'work';
  if (resource === 'lessons' && field === 'coverFileId') return 'lesson';
  if (resource === 'products' && field === 'images')
    return index === 0 ? 'product' : 'productDetail';
  if (resource === 'banners' && field === 'imagePc') return 'bannerPc';
  if (resource === 'banners' && field === 'imageMobile') return 'bannerMobile';
}

export function cropOptions(placement?: ImagePlacement, options?: CropOptions): CropOptions {
  return placement ? { ratio: placements[placement].ratio, ...options } : (options ?? {});
}
