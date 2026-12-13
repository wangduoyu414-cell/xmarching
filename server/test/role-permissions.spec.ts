import 'reflect-metadata';
import { AdminManagement } from '../src/domain/auth/admin-management';
import { PERMISSIONS, permissionsForRoles } from '../src/domain/auth/permissions';

const actor = { adminId: 'admin', ip: 'local', ua: 'unit' };
function fixture(code = 'CUSTOM') {
  const role = { code, permissions: ['article:read', 'future:read'] };
  const tx = {
    $queryRaw: jest.fn(),
    role: {
      findUnique: async () => role,
      update: jest.fn(async ({ data }: { data: object }) => ({ ...role, ...data })),
      create: jest.fn(),
    },
  };
  const service = Object.assign(Object.create(AdminManagement.prototype), {
    db: { client: { $transaction: async (fn: (tx: unknown) => unknown) => fn(tx) } },
    audit: { write: jest.fn() },
  }) as AdminManagement;
  return { service, role, tx };
}

test('existing unrecognized codes survive edits and cannot be newly granted', async () => {
  const { service, role, tx } = fixture();
  for (const permissions of [['course:read'], ['course:read', 'future:read']])
    await expect(
      service.updateRole('id', { permissions, expectedPermissions: role.permissions }, actor),
    ).resolves.toMatchObject({ permissions: ['course:read', 'future:read'] });
  await expect(
    service.updateRole('id', { permissions: ['future:write'] }, actor),
  ).rejects.toMatchObject({ code: 'VALIDATION_FAILED' });
  await expect(
    service.createRole({ code: 'NEW', name: 'new', permissions: ['future:read'] }, actor),
  ).rejects.toMatchObject({ code: 'VALIDATION_FAILED' });
  await expect(
    service.updateRole('id', { permissions: [], expectedPermissions: ['article:read'] }, actor),
  ).rejects.toMatchObject({ code: 'VERSION_CONFLICT' });
  expect(tx.role.update).toHaveBeenCalledTimes(2);
  expect(tx.role.create).not.toHaveBeenCalled();
});

test('super admin always receives the complete catalog and cannot replace it', async () => {
  const { service, role, tx } = fixture('SUPER_ADMIN');
  expect(permissionsForRoles([role])).toEqual([...PERMISSIONS]);
  await expect(service.updateRole('id', { permissions: [] }, actor)).rejects.toMatchObject({
    code: 'FORBIDDEN',
  });
  expect(tx.role.update).not.toHaveBeenCalled();
  await service.updateRole('id', { name: 'root' }, actor);
  expect(tx.role.update).toHaveBeenCalledWith({ where: { id: 'id' }, data: { name: 'root' } });
});
