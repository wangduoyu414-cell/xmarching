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
