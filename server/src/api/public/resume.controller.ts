import { BizException } from '../../common/errors/biz.exception';
import {
  Body,
  Controller,
  Get,
  Header,
  HttpCode,
  Param,
  Patch,
  Post,
  Query,
  Req,
  Res,
} from '@nestjs/common';
import { ApiExtension, ApiOperation, ApiTags, ApiResponse } from '@nestjs/swagger';
import { Response } from 'express';
import { auditActor, TransactionalAudit } from '../../common/audit';
import { HttpRequest } from '../../common/http';
import { ApiDataResponse } from '../../common/openapi';
import { PaginationDto } from '../../common/pagination';
import { PlanMutation, planWrite } from '../../common/plan-mutation';
import { Idempotency } from '../../common/redis-tools';
import { Resumes } from '../../domain/ecosystem/resume';
import {
  MyResumeDto,
  ResumeEntryDto,
  ResumeExportDto,
  ResumeExportInputDto,
  ResumeLanguageDto,
  ResumePrivacyInputDto,
} from '../../domain/ecosystem/resume.dto';
import { sendAnnualFile } from '../../domain/ecosystem/annual-export';
import { Settings } from '../../domain/site/settings';
@ApiTags('Resume')
@Controller('/api/v1/me/resume')
export class ResumePublicController {
  constructor(
    private readonly resumes: Resumes,
    private readonly idem: Idempotency,
    private readonly settings: Settings,
  ) {}
  @Get()
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ operationId: 'ResumePublicController_get' })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(MyResumeDto)
  async get(@Req() req: HttpRequest, @Query() _q: ResumeLanguageDto) {
    return this.resumes.get(req.principal!, await this.settings.language(req));
  }
  @Patch('items/:key')
  @HttpCode(200)
  @PlanMutation()
  @TransactionalAudit()
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ operationId: 'ResumePublicController_privacy' })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(ResumeEntryDto)
  async privacy(
    @Req() req: HttpRequest,
    @Param('key') key: string,
    @Body() input: ResumePrivacyInputDto,
  ) {
    await planWrite(this.idem, req, () =>
      this.resumes.privacy(req.principal!, key, input, auditActor(req)),
    );
    const item = (
      await this.resumes.get(req.principal!, await this.settings.language(req))
    ).items.find((i) => i.key === key);
    if (!item) throw new BizException('NOT_FOUND');
    return item;
  }
  @Post('exports')
  @HttpCode(200)
  @PlanMutation()
  @TransactionalAudit()
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ operationId: 'ResumePublicController_create' })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(ResumeExportDto)
  async create(@Req() req: HttpRequest, @Body() input: ResumeExportInputDto) {
    const row = await planWrite(this.idem, req, () =>
      this.resumes.create(req.principal!, input, auditActor(req)),
    );
    return this.resumes.getExport(req.principal!, row.id);
  }
  @Get('exports')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ operationId: 'ResumePublicController_exports' })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(ResumeExportDto, { page: true })
  exports(@Req() req: HttpRequest, @Query() q: PaginationDto) {
    return this.resumes.exports(req.principal!, q);
  }
  @Get('exports/:id')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ operationId: 'ResumePublicController_export' })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(ResumeExportDto)
  export(@Req() req: HttpRequest, @Param('id') id: string) {
    return this.resumes.getExport(req.principal!, id);
  }
  @Get('exports/:id/file')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ operationId: 'ResumePublicController_file' })
  @ApiExtension('x-implementation', 'implemented')
  @ApiResponse({
    status: 200,
    content: {
      'application/pdf': { schema: { type: 'string', format: 'binary' } },
      'image/png': { schema: { type: 'string', format: 'binary' } },
    },
  })
  async file(@Req() req: HttpRequest, @Param('id') id: string, @Res() res: Response) {
    const file = await this.resumes.file(req.principal!, id);
    sendAnnualFile(res, file.buffer, file.name, file.mime);
  }
  @Post('exports/:id/revoke')
  @HttpCode(200)
  @PlanMutation()
  @TransactionalAudit()
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ operationId: 'ResumePublicController_revoke' })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(ResumeExportDto)
  revoke(@Req() req: HttpRequest, @Param('id') id: string) {
    return planWrite(this.idem, req, () =>
      this.resumes.revoke(req.principal!, id, auditActor(req)),
    );
  }
}
