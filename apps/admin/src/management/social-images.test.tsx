import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { FileInput, UploadActivity } from './Fields';

const { grants, upload } = vi.hoisted(() => ({
  grants: new Set<string>(),
  upload: vi.fn((_props: { purpose: string }) => 'upload'),
}));
vi.mock('../auth', () => ({ useAuth: () => ({ can: (code: string) => grants.has(code) }) }));
vi.mock('../api', () => ({}));
vi.mock('../i18n', () => ({ useI18n: () => ({ pick: (text: string[]) => text[0] }) }));
vi.mock('antd', () => ({ App: { useApp: () => ({}) }, Select: () => 'library' }));
vi.mock('@tanstack/react-query', () => ({ useQuery: () => ({}) }));
vi.mock('@xmarching/image-editor', () => ({ useImageCrop: () => ({}) }));
vi.mock('../content/ImageUpload', () => ({ ImageUpload: upload, useImageChange: () => ({}) }));

const onBusy = vi.fn();
const existing = Object.freeze({ id: 'saved', url: '/original.png' });
const render = (name: string, scope?: 'site.social') =>
  renderToStaticMarkup(
    <UploadActivity.Provider value={onBusy}>
      <FileInput name={name} scope={scope} value={existing} onChange={vi.fn()} />
    </UploadActivity.Provider>,
  );

describe('social image permissions', () => {
  beforeEach(() => {
    grants.clear();
    upload.mockClear();
  });

  it.each([
    ['iconFileId', 'CONTENT_IMAGE'],
    ['qrFileId', 'QR_CODE'],
  ])('lets a daily editor replace %s without library access', (field, purpose) => {
    grants.add('setting:content').add('file:content');
    expect(render(field, 'site.social')).toBe('upload');
    expect(upload.mock.calls[0][0]).toMatchObject({ purpose, value: existing, onBusy });
    expect(render(field)).toBe('');
    expect(render('imagePc', 'site.social')).toBe('');
  });

  it('requires both content permissions and keeps ordinary file permissions separate', () => {
    for (const grant of ['setting:content', 'file:content', 'setting:read']) {
      grants.clear();
      grants.add(grant);
      expect(render('qrFileId', 'site.social')).toBe('');
    }
    grants.add('file:read');
    expect(render('qrFileId', 'site.social')).toBe('library');
    grants.add('file:write');
    expect(render('qrFileId', 'site.social')).toBe('uploadlibrary');
  });
});
