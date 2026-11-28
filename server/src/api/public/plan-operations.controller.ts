import { PlanMutation, planWrite } from '../../common/plan-mutation';
import { Controller, Body, Post, HttpCode, Req } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiExtension } from '@nestjs/swagger';
import { ApiDataResponse } from '../../common/openapi';
import { HttpRequest } from '../../common/http';
import { Idempotency } from '../../common/redis-tools';
import { EcosystemActivity } from '../../domain/ecosystem/activity';
import { ActivityEventInputDto, ActivityReceiptDto } from '../../domain/ecosystem/operations.dto';

@ApiTags('Plan · operations · public')
@Controller('/api/v1')
export class PlanOperationsPublicController {
  constructor(
    private readonly activity: EcosystemActivity,
    private readonly idem: Idempotency,
  ) {}
  @Post('activity-events')
  @PlanMutation()
  @ApiOperation({
    operationId: 'PlanOperationsPublicController_postActivityEvents',
    summary: 'POST /api/v1/activity-events',
    description:
      'Authenticated browsing events only; lesson starts require an authorized active playback. Business facts cannot be supplied by clients.',
  })
  @ApiExtension('x-implementation', 'implemented')
  @HttpCode(200)
  @ApiDataResponse(ActivityReceiptDto)
  postActivityEvents(@Body() input: ActivityEventInputDto, @Req() req: HttpRequest) {
    return planWrite(this.idem, req, () =>
      this.activity.accept(req.principal!, input, req.get('Idempotency-Key')!),
    );
  }
}
