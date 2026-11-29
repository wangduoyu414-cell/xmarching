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
} from '@nestjs/common';
import { ApiExtension, ApiOperation, ApiTags } from '@nestjs/swagger';
import { auditActor, TransactionalAudit } from '../../common/audit';
import { HttpRequest } from '../../common/http';
import { ApiDataResponse } from '../../common/openapi';
import { PlanMutation, planWrite } from '../../common/plan-mutation';
import { Idempotency } from '../../common/redis-tools';
import { Alumni } from '../../domain/ecosystem/alumni';
import {
  AlumniPosterInputDto,
  AlumniPreferenceDto,
  AlumniPreferenceInputDto,
  AlumniQueryDto,
  GraduationInputDto,
  GraduationMemberDto,
  GraduationQueryDto,
  GraduationRevokeDto,
} from '../../domain/ecosystem/alumni.dto';
import { OpportunityDto } from '../../domain/ecosystem/matching.dto';
import { ResumeExportDto } from '../../domain/ecosystem/resume.dto';
@ApiTags('Alumni')
@Controller('/api/v1')
export class AlumniPublicController {
  constructor(
    private readonly alumni: Alumni,
    private readonly idem: Idempotency,
  ) {}
  @Header('Cache-Control', 'no-store')
  @Get('teams/:id/graduations')
  @ApiOperation({ operationId: 'AlumniPublicController_teamMembers' })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(GraduationMemberDto, { page: true })
  teamMembers(@Req() req: HttpRequest, @Param('id') id: string, @Query() q: GraduationQueryDto) {
    return this.alumni.list(req.principal!, q, id, q.state);
  }
  @Header('Cache-Control', 'no-store')
  @Post('teams/:id/graduations')
  @HttpCode(200)
  @PlanMutation()
  @TransactionalAudit()
  @ApiOperation({ operationId: 'AlumniPublicController_graduate' })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(GraduationMemberDto, { array: true })
  async graduate(
    @Req() req: HttpRequest,
    @Param('id') id: string,
    @Body() input: GraduationInputDto,
  ) {
    await this.alumni.authorize(req.principal!, id);
    return planWrite(this.idem, req, () =>
      this.alumni.graduate(req.principal!, id, input, auditActor(req)),
    );
  }
  @Header('Cache-Control', 'no-store')
  @Post('team-members/:id/graduation/revoke')
  @HttpCode(200)
  @PlanMutation()
  @TransactionalAudit()
  @ApiOperation({ operationId: 'AlumniPublicController_revoke' })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(GraduationMemberDto)
  async revoke(
    @Req() req: HttpRequest,
    @Param('id') id: string,
    @Body() input: GraduationRevokeDto,
  ) {
    await this.alumni.authorizeMember(req.principal!, id);
    return planWrite(this.idem, req, () =>
      this.alumni.revoke(req.principal!, id, input, auditActor(req)),
    );
  }
  @Header('Cache-Control', 'no-store')
  @Get('me/alumni')
  @ApiOperation({ operationId: 'AlumniPublicController_mine' })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(GraduationMemberDto, { page: true })
  mine(@Req() req: HttpRequest, @Query() q: AlumniQueryDto) {
    return this.alumni.list(req.principal!, q);
  }
  @Header('Cache-Control', 'no-store')
  @Post('me/alumni/:id/poster')
  @HttpCode(200)
  @PlanMutation()
  @TransactionalAudit()
  @ApiOperation({ operationId: 'AlumniPublicController_poster' })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(ResumeExportDto)
  async poster(
    @Req() req: HttpRequest,
    @Param('id') id: string,
    @Body() input: AlumniPosterInputDto,
  ) {
    await this.alumni.own(req.principal!, id);
    return planWrite(this.idem, req, () =>
      this.alumni.poster(req.principal!, id, input.lang, auditActor(req)),
    );
  }
  @Header('Cache-Control', 'no-store')
  @Get('me/alumni/preferences')
  @ApiOperation({ operationId: 'AlumniPublicController_preferences' })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(AlumniPreferenceDto)
  preferences(@Req() req: HttpRequest) {
    return this.alumni.preference(req.principal!);
  }
  @Header('Cache-Control', 'no-store')
  @Patch('me/alumni/preferences')
  @PlanMutation()
  @TransactionalAudit()
  @ApiOperation({ operationId: 'AlumniPublicController_savePreferences' })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(AlumniPreferenceDto)
  async savePreferences(@Req() req: HttpRequest, @Body() input: AlumniPreferenceInputDto) {
    await this.alumni.preference(req.principal!);
    return planWrite(this.idem, req, () =>
      this.alumni.preference(req.principal!, input, auditActor(req)),
    );
  }
  @Header('Cache-Control', 'no-store')
  @Get('me/alumni/opportunities')
  @ApiOperation({ operationId: 'AlumniPublicController_opportunities' })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(OpportunityDto, { page: true })
  opportunities(@Req() req: HttpRequest, @Query() q: AlumniQueryDto) {
    return this.alumni.feed(req.principal!, q);
  }
}
