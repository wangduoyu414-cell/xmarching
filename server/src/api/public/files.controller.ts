import { Body, Controller, Get, HttpCode, Param, Post, Req } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { ApiDataResponse } from '../../common/openapi';
import { HttpRequest } from '../../common/http';
import { Files } from '../../domain/files/files';
import { FileUrlDto, FileViewDto, UploadPolicyDto, UserUploadDto } from '../../domain/files/dto';
@ApiTags('User files')
@Controller('api/v1')
export class UserFilesController {
  constructor(private readonly files: Files) {}
  @Post('uploads/policy')
  @HttpCode(200)
  @ApiDataResponse(UploadPolicyDto)
  policy(@Body() input: UserUploadDto, @Req() req: HttpRequest) {
    return this.files.policy(req.principal!, input.purpose, input);
  }
  @Post('uploads/:fileId/complete')
  @HttpCode(200)
  @ApiDataResponse(FileViewDto)
  complete(@Param('fileId') id: string, @Req() req: HttpRequest) {
    return this.files.complete(req.principal!, id);
  }
  @Get('files/:fileId/url')
  @ApiDataResponse(FileUrlDto)
  url(@Param('fileId') id: string, @Req() req: HttpRequest) {
    return this.files.url(req.principal!, id);
  }
}
