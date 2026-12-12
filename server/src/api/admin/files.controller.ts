import { Body, Controller, Get, HttpCode, Param, Patch, Post, Query, Req } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { AdminAudience, RequireAnyPermissions, RequirePermissions } from '../../common/security';
import { auditActor, TransactionalAudit } from '../../common/audit';
import { ApiDataResponse } from '../../common/openapi';
import { HttpRequest } from '../../common/http';
import { Files } from '../../domain/files/files';
import {
  AdminUploadDto,
  AdminFileViewDto,
  FileAltDto,
  FileQueryDto,
  FileUrlDto,
  FileViewDto,
  UploadPolicyDto,
} from '../../domain/files/dto';
@ApiTags('File library')
@AdminAudience()
@TransactionalAudit()
@Controller('api/admin/v1')
export class AdminFilesController {
  constructor(private readonly files: Files) {}
  @RequireAnyPermissions('file:write', 'file:content')
  @Post('uploads/policy')
  @HttpCode(200)
  @ApiDataResponse(UploadPolicyDto)
  policy(@Body() input: AdminUploadDto, @Req() req: HttpRequest) {
    return this.files.policy(req.principal!, input.purpose, input, auditActor(req));
  }
  @RequireAnyPermissions('file:write', 'file:content')
  @Post('uploads/:fileId/complete')
  @HttpCode(200)
  @ApiDataResponse(FileViewDto)
  complete(@Param('fileId') id: string, @Req() req: HttpRequest) {
    return this.files.complete(req.principal!, id, auditActor(req));
  }
  @RequireAnyPermissions('file:read', 'file:content')
  @Get('files')
  @ApiDataResponse(AdminFileViewDto, { page: true })
  list(@Query() q: FileQueryDto, @Req() req: HttpRequest) {
    return this.files.list(q, req.principal!);
  }
  @RequirePermissions('file:write')
  @Patch('files/:id')
  @ApiDataResponse(AdminFileViewDto)
  alt(@Param('id') id: string, @Body() input: FileAltDto, @Req() req: HttpRequest) {
    return this.files.alt(req.principal!, id, input.alt, auditActor(req));
  }
  @Get('files/:id/url')
  @ApiDataResponse(FileUrlDto)
  url(@Param('id') id: string, @Req() req: HttpRequest) {
    return this.files.url(req.principal!, id);
  }
}
