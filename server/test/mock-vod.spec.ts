import { HeadObjectCommand } from '@aws-sdk/client-s3';
import type { Env } from '../src/config/env';
import { Providers } from '../src/infra/providers';

const id = '01ARZ3NDEKTSV4RRFFQ69G5FAV';
const env = {
  get: (key: string) => (key === 'CDN_BASE_URL' ? 'http://localhost/public' : 'mock'),
} as unknown as Env;

test('mock video refresh reads the replaced showcase MP4 duration even after playback', async () => {
  const providers = new Providers(env);
  const head = jest
    .spyOn(providers.s3, 'send')
    .mockResolvedValueOnce({} as never)
    .mockResolvedValueOnce({ Metadata: { 'duration-sec': '95' } } as never);
  expect((await providers.vod.signPlayUrl(id, 300)).hlsUrl).toBe(
    `http://localhost/public/showcase-videos/${id}.mp4`,
  );
  expect(await providers.vod.getVideoInfo(id)).toEqual({ status: 'READY', durationSec: 95 });
  expect(head.mock.calls[1][0]).toBeInstanceOf(HeadObjectCommand);
});

test.each([undefined, '0', '-1', '1.5', '1e2', '95s', '9007199254740992'])(
  'legacy showcase duration for missing or invalid metadata %s',
  async (duration) => {
    const providers = new Providers(env);
    jest.spyOn(providers.s3, 'send').mockResolvedValue({
      Metadata: { 'duration-sec': duration },
    } as never);
    expect((await providers.vod.getVideoInfo(id)).durationSec).toBe(10);
  },
);

test('a missing showcase object uses the ordinary four-second mock sample', async () => {
  const providers = new Providers(env);
  jest
    .spyOn(providers.s3, 'send')
    .mockRejectedValue({ $metadata: { httpStatusCode: 404 } } as never);
  expect((await providers.vod.getVideoInfo(id)).durationSec).toBe(4);
});

test('a temporary HEAD failure cannot replace a verified duration with the mock sample', async () => {
  const providers = new Providers(env);
  const error = new Error('Timed out');
  jest.spyOn(providers.s3, 'send').mockRejectedValue(error as never);
  await expect(providers.vod.getVideoInfo(id)).rejects.toBe(error);
});
