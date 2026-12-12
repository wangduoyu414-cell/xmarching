import { registrationPhotoReference } from '../src/domain/registrations/registration-photo';

const principal = { id: 'owner', typ: 'user' } as never;
const tx = {} as never;
const reference = jest.fn();
const files = { reference } as never;

test('new photos reference only private registration images', async () => {
  reference.mockResolvedValue({ id: 'private', bucket: 'PRIVATE', mime: 'image/jpeg' });
  await expect(registrationPhotoReference(tx, files, principal, 'private', null)).resolves.toBe(
    'private',
  );
  expect(reference).toHaveBeenCalledWith(tx, principal, 'private', ['REGISTRATION_ATTACHMENT']);
  reference.mockResolvedValue({ id: 'public', bucket: 'PUBLIC', mime: 'image/jpeg' });
  await expect(
    registrationPhotoReference(tx, files, principal, 'public', null),
  ).rejects.toMatchObject({ code: 'FILE_NOT_READY' });
  reference.mockResolvedValue({ id: 'pdf', bucket: 'PRIVATE', mime: 'application/pdf' });
  await expect(registrationPhotoReference(tx, files, principal, 'pdf', null)).rejects.toMatchObject(
    { code: 'FILE_NOT_READY' },
  );
});

test('legacy photos stay only on their original registration; replacements are revalidated', async () => {
  await expect(registrationPhotoReference(tx, files, principal, 'old', 'old')).resolves.toBe('old');
  await expect(registrationPhotoReference(tx, files, principal, undefined, 'old')).resolves.toBe(
    'old',
  );
  await expect(registrationPhotoReference(tx, files, principal, null, 'old')).resolves.toBeNull();
  expect(reference).not.toHaveBeenCalled();
  reference.mockRejectedValue(new Error('FILE_NOT_READY'));
  await expect(registrationPhotoReference(tx, files, principal, 'old', null)).rejects.toThrow(
    'FILE_NOT_READY',
  );
  expect(reference).toHaveBeenCalledWith(tx, principal, 'old', ['REGISTRATION_ATTACHMENT']);
});
