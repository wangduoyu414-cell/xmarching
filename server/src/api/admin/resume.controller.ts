import { Body, Controller, Get, Header, HttpCode, Param, Post, Query, Req } from '@nestjs/common';
import { ApiExtension, ApiOperation, ApiTags } from '@nestjs/swagger';
import { auditActor, TransactionalAudit } from '../../common/audit';
import { HttpRequest } from '../../common/http';
import { ApiDataResponse } from '../../common/openapi';
import { PlanMutation, planWrite } from '../../common/plan-mutation';
import { Idempotency } from '../../common/redis-tools';
import { AdminAudience, RequirePermissions } from '../../common/security';
import { Resumes } from '../../domain/ecosystem/resume';
import {
  MyResumeDto,
  ResumeCertificateDto,
  ResumeCertificateInputDto,
  ResumeCertificateQueryDto,
  ResumeCertificateRevokeDto,
  ResumeLanguageDto,
} from '../../domain/ecosystem/resume.dto';
@ApiTags('Resume admin')
@AdminAudience()
@Controller('/api/admin/v1')
export class ResumeAdminController {
  constructor(
    private readonly resumes: Resumes,
    private readonly idem: Idempotency,
  ) {}
  @Get('resume-certificates')
  @Header('Cache-Control', 'no-store')
  @RequirePermissions('ecosystem_graph:read')
  @ApiOperation({ operationId: 'ResumeAdminController_certificates' })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(ResumeCertificateDto, { page: true })
  certificates(@Req() req: HttpRequest, @Query() q: ResumeCertificateQueryDto) {
    return this.resumes.certificates(req.principal!, q);
  }
  @Get('resumes/:userId')
  @Header('Cache-Control', 'no-store')
  @RequirePermissions('ecosystem_graph:write')
  @ApiOperation({ operationId: 'ResumeAdminController_sources' })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(MyResumeDto)
  sources(@Req() req: HttpRequest, @Param('userId') userId: string, @Query() q: ResumeLanguageDto) {
    return this.resumes.get(req.principal!, q.lang ?? 'zh-CN', userId);
  }
  @Post('resume-certificates')
  @HttpCode(200)
  @PlanMutation()
  @TransactionalAudit()
  @RequirePermissions('ecosystem_graph:write')
  @ApiOperation({ operationId: 'ResumeAdminController_issue' })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(ResumeCertificateDto)
  issue(@Req() req: HttpRequest, @Body() input: ResumeCertificateInputDto) {
    return planWrite(this.idem, req, () =>
      this.resumes.issue(req.principal!, input, auditActor(req)),
    );
  }
  @Post('resume-certificates/:id/revoke')
  @HttpCode(200)
  @PlanMutation()
  @TransactionalAudit()
  @RequirePermissions('ecosystem_graph:write')
  @ApiOperation({ operationId: 'ResumeAdminController_revoke' })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(ResumeCertificateDto)
  revoke(
    @Req() req: HttpRequest,
    @Param('id') id: string,
    @Body() input: ResumeCertificateRevokeDto,
  ) {
    return planWrite(this.idem, req, () =>
      this.resumes.revokeCertificate(
        req.principal!,
        id,
        input.version,
        input.reason,
        auditActor(req),
      ),
    );
  }
}
