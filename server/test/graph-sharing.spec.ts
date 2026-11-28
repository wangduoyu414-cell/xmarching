import sharp from 'sharp';
import { posterText, renderSharePoster } from '../src/domain/ecosystem/share-poster';

test('server poster escapes content and produces a bounded PNG', async () => {
  expect(posterText('<script a="x">&\'')).toBe('&lt;script a=&quot;x&quot;&gt;&amp;&apos;');
  const image = await renderSharePoster(
    '同拍乐团 <演示>',
    '已发布参演记录',
    'https://example.test/api/v1/go/share-demo',
  );
  expect(await sharp(image).metadata()).toMatchObject({ format: 'png', width: 1080, height: 1440 });
  const region = await sharp(image)
    .extract({ left: 340, top: 800, width: 400, height: 400 })
    .stats();
  expect(region.channels[0].min).toBe(0);
  expect(region.channels[0].max).toBe(255);
});
