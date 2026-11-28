import { Idempotency } from './redis-tools';
import { HttpRequest } from './http';
import { sha256 } from './crypto';
import { applyDecorators, SetMetadata } from '@nestjs/common';
import { ApiHeader } from '@nestjs/swagger';
/** New plan mutations share the existing UUID-v4 transport contract. */
export const PlanMutation = () =>
  applyDecorators(
    SetMetadata('planMutation', true),
    ApiHeader({
      name: 'Idempotency-Key',
      required: true,
      description: 'UUID v4; reuse only for retrying the same actor, operation and payload.',
      schema: { type: 'string', format: 'uuid' },
    }),
  );

/** Keep actor, operation and body bound to the shared retry key. */
export async function planWrite<T>(
  idem: Idempotency,
  req: HttpRequest,
  action: () => Promise<T>,
): Promise<T> {
  const p = req.principal!;
  const scope = `plan:${p.typ}:${p.id}:${sha256(req.method + ':' + req.path)}`;
  return (
    await idem.execute(
      scope,
      req.get('Idempotency-Key') ?? '',
      { body: req.body, query: req.query },
      async () => ({ httpStatus: 200, body: await action() }),
    )
  ).body;
}
