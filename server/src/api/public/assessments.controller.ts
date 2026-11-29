import { Body, Controller, Delete, Get, Header, Param, Patch, Query, Req } from '@nestjs/common';
import { ApiExtension, ApiOperation, ApiTags } from '@nestjs/swagger';
import { auditActor, TransactionalAudit } from '../../common/audit';
import { HttpRequest } from '../../common/http';
import { ApiDataResponse } from '../../common/openapi';
import { PlanMutation, planWrite } from '../../common/plan-mutation';
import { Idempotency } from '../../common/redis-tools';
import { Assessments } from '../../domain/courses/assessments';
import {
  AssessmentConsentDto,
  AssessmentConsentInputDto,
  AssessmentQueryDto,
} from '../../domain/courses/assessments.dto';
import { AssessmentDto } from '../../domain/ecosystem/learning.dto';
import { PlanOkDto } from '../../domain/ecosystem/shared.dto';
import { FileUrlDto } from '../../domain/files/dto';
@ApiTags('Learning assessments')
@Controller('/api/v1')
export class AssessmentsPublicController {
  constructor(
    private readonly assessments: Assessments,
    private readonly idem: Idempotency,
  ) {}
  @Get('me/assessments')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ operationId: 'AssessmentsPublicController_mine' })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(AssessmentDto, { page: true })
  mine(@Req() req: HttpRequest, @Query() q: AssessmentQueryDto) {
    return this.assessments.list(req.principal!, q);
  }
  @Get('me/assessments/:id/audio')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ operationId: 'AssessmentsPublicController_audio' })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(FileUrlDto)
  audio(@Req() req: HttpRequest, @Param('id') id: string) {
    return this.assessments.media(req.principal!, id);
  }
  @Delete('me/assessments/:id')
  @PlanMutation()
  @TransactionalAudit()
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ operationId: 'AssessmentsPublicController_remove' })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(PlanOkDto)
  remove(@Req() req: HttpRequest, @Param('id') id: string) {
    return planWrite(this.idem, req, () =>
      this.assessments.remove(req.principal!, id, auditActor(req)),
    );
  }
  @Get('me/assessment-consents')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ operationId: 'AssessmentsPublicController_consents' })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(AssessmentConsentDto, { array: true })
  consents(@Req() req: HttpRequest) {
    return this.assessments.consent(req.principal!);
  }
  @Patch('me/assessment-consents')
  @PlanMutation()
  @TransactionalAudit()
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ operationId: 'AssessmentsPublicController_consent' })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(AssessmentConsentDto, { array: true })
  consent(@Req() req: HttpRequest, @Body() input: AssessmentConsentInputDto) {
    return planWrite(this.idem, req, () =>
      this.assessments.consent(req.principal!, input, auditActor(req)),
    );
  }
}
