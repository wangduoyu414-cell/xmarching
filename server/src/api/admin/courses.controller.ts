import {
  Body,
  Controller,
  Delete,
  Get,
  Header,
  HttpCode,
  Param,
  Patch,
  Post,
  Put,
  Query,
  Req,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { AdminAudience, RequirePermissions } from '../../common/security';
import { ApiDataResponse, ApiEmptyResponse } from '../../common/openapi';
import { auditActor, TransactionalAudit } from '../../common/audit';
import { HttpRequest } from '../../common/http';
import { ContentCatalog } from '../../domain/content/catalog';
import { ContentSortDto } from '../../domain/content/shared.dto';
import { Videos } from '../../domain/review/videos';
import { VideoUploadAuthDto, VideoUploadDto } from '../../domain/review/review.dto';
import {
  AdminCourseDto,
  AdminCourseQueryDto,
  AdminLessonDto,
  AdminLessonQueryDto,
  CourseInputDto,
  CoursePatchDto,
  LessonInputDto,
  LessonPatchDto,
  WorkshopLessonInputDto,
  WorkshopLessonPatchDto,
  LessonVideoPreviewDto,
} from '../../domain/courses/course.dto';

@ApiTags('Course administration')
@AdminAudience()
@TransactionalAudit()
@Controller('api/admin/v1/courses')
export class AdminCoursesController {
  constructor(private readonly catalog: ContentCatalog) {}
  @Get()
  @RequirePermissions('course:read')
  @ApiDataResponse(AdminCourseDto, { page: true })
  list(@Query() q: AdminCourseQueryDto) {
    return this.catalog.list('COURSE', q);
  }
  @Put('sort')
  @HttpCode(204)
  @RequirePermissions('course:write')
  @ApiEmptyResponse()
  sort(@Body() input: ContentSortDto, @Req() req: HttpRequest) {
    return this.catalog.sort('COURSE', input.items, auditActor(req));
  }
  @Get(':id')
  @RequirePermissions('course:read')
  @ApiDataResponse(AdminCourseDto)
  detail(@Param('id') id: string) {
    return this.catalog.detail('COURSE', id);
  }
  @Post()
  @RequirePermissions('course:write')
  @ApiDataResponse(AdminCourseDto, { status: 201 })
  create(@Body() input: CourseInputDto, @Req() req: HttpRequest) {
    return this.catalog.save('COURSE', input, req.principal!, auditActor(req));
  }
  @Patch(':id')
  @RequirePermissions('course:write')
  @ApiDataResponse(AdminCourseDto)
  update(@Param('id') id: string, @Body() input: CoursePatchDto, @Req() req: HttpRequest) {
    return this.catalog.save('COURSE', input, req.principal!, auditActor(req), id);
  }
  @Delete(':id')
  @HttpCode(204)
  @RequirePermissions('course:write')
  @ApiEmptyResponse()
  async remove(@Param('id') id: string, @Req() req: HttpRequest) {
    await this.catalog.action('COURSE', id, 'delete', req.principal!, auditActor(req));
  }
  @Post(':id/restore')
  @HttpCode(200)
  @RequirePermissions('course:write')
  @ApiDataResponse(AdminCourseDto)
  restore(@Param('id') id: string, @Req() req: HttpRequest) {
    return this.catalog.action('COURSE', id, 'restore', req.principal!, auditActor(req));
  }
  @Post(':id/publish')
  @HttpCode(200)
  @RequirePermissions('course:write')
  @ApiDataResponse(AdminCourseDto)
  publish(@Param('id') id: string, @Req() req: HttpRequest) {
    return this.catalog.action('COURSE', id, 'publish', req.principal!, auditActor(req));
  }
  @Post(':id/offline')
  @HttpCode(200)
  @RequirePermissions('course:write')
  @ApiDataResponse(AdminCourseDto)
  offline(@Param('id') id: string, @Req() req: HttpRequest) {
    return this.catalog.action('COURSE', id, 'offline', req.principal!, auditActor(req));
  }
}

@ApiTags('Course administration')
@AdminAudience()
@TransactionalAudit()
@Controller('api/admin/v1/lessons')
export class AdminLessonsController {
  constructor(
    private readonly catalog: ContentCatalog,
    private readonly videos: Videos,
  ) {}
  @Get()
  @RequirePermissions('course:read')
  @ApiDataResponse(AdminLessonDto, { page: true })
  list(@Query() q: AdminLessonQueryDto) {
    return this.catalog.list('LESSON', q);
  }
  @Put('sort')
  @HttpCode(204)
  @RequirePermissions('course:write')
  @ApiEmptyResponse()
  sort(@Body() input: ContentSortDto, @Req() req: HttpRequest) {
    return this.catalog.sort('LESSON', input.items, auditActor(req));
  }
  @Get(':id')
  @RequirePermissions('course:read')
  @ApiDataResponse(AdminLessonDto)
  detail(@Param('id') id: string) {
    return this.catalog.detail('LESSON', id);
  }
  @Post()
  @RequirePermissions('course:write')
  @ApiDataResponse(AdminLessonDto, { status: 201 })
  create(@Body() input: LessonInputDto, @Req() req: HttpRequest) {
    return this.catalog.save('LESSON', input, req.principal!, auditActor(req));
  }
  @Patch(':id')
  @RequirePermissions('course:write')
  @ApiDataResponse(AdminLessonDto)
  update(@Param('id') id: string, @Body() input: LessonPatchDto, @Req() req: HttpRequest) {
    return this.catalog.save('LESSON', input, req.principal!, auditActor(req), id);
  }
  @Delete(':id')
  @HttpCode(204)
  @RequirePermissions('course:write')
  @ApiEmptyResponse()
  async remove(@Param('id') id: string, @Req() req: HttpRequest) {
    await this.catalog.action('LESSON', id, 'delete', req.principal!, auditActor(req));
  }
  @Post(':id/restore')
  @HttpCode(200)
  @RequirePermissions('course:write')
  @ApiDataResponse(AdminLessonDto)
  restore(@Param('id') id: string, @Req() req: HttpRequest) {
    return this.catalog.action('LESSON', id, 'restore', req.principal!, auditActor(req));
  }
  @Post('workshop')
  @RequirePermissions('course:write', 'ecosystem_learning:write')
  @ApiDataResponse(AdminLessonDto, { status: 201 })
  createInWorkshop(@Body() input: WorkshopLessonInputDto, @Req() req: HttpRequest) {
    return this.catalog.save('LESSON', input, req.principal!, auditActor(req), undefined, input);
  }
  @Patch(':id/workshop')
  @RequirePermissions('course:write', 'ecosystem_learning:write')
  @ApiDataResponse(AdminLessonDto)
  editInWorkshop(
    @Param('id') id: string,
    @Body() input: WorkshopLessonPatchDto,
    @Req() req: HttpRequest,
  ) {
    return this.catalog.save('LESSON', input, req.principal!, auditActor(req), id, input);
  }
  @Get(':id/video/preview')
  @Header('Cache-Control', 'private, no-store')
  @RequirePermissions('course:write', 'ecosystem_learning:read')
  @ApiDataResponse(LessonVideoPreviewDto)
  previewVideo(@Param('id') id: string) {
    return this.videos.previewLesson(id);
  }
  @Post(':id/video/upload-auth')
  @HttpCode(200)
  @RequirePermissions('course:write')
  @ApiDataResponse(VideoUploadAuthDto)
  upload(@Param('id') id: string, @Body() input: VideoUploadDto, @Req() req: HttpRequest) {
    return this.videos.upload(id, input, auditActor(req), 'LESSON');
  }
  @Post(':id/video/renew-upload-auth')
  @HttpCode(200)
  @RequirePermissions('course:write')
  @ApiDataResponse(VideoUploadAuthDto)
  renewUpload(@Param('id') id: string, @Req() req: HttpRequest) {
    return this.videos.renewUpload(id, auditActor(req), 'LESSON');
  }
  @Post(':id/video/refresh')
  @HttpCode(200)
  @RequirePermissions('course:write')
  @ApiDataResponse(AdminLessonDto)
  refresh(@Param('id') id: string, @Req() req: HttpRequest) {
    return this.videos.refresh(id, auditActor(req), 'LESSON');
  }
}
