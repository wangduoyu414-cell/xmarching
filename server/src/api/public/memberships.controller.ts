import { Body, Controller, Get, HttpCode, Param, Post, Req } from '@nestjs/common';
import { ApiHeader, ApiTags } from '@nestjs/swagger';
import { Public, RequireConsents } from '../../common/security';
import { ApiDataResponse } from '../../common/openapi';
import { HttpRequest } from '../../common/http';
import { Idempotency } from '../../common/redis-tools';
import { Settings } from '../../domain/site/settings';
import { Memberships } from '../../domain/memberships/memberships';
import {
  MembershipInputDto,
  MembershipLevelViewDto,
  MembershipViewDto,
} from '../../domain/memberships/dto';
@ApiTags('Memberships')
@Controller('api/v1')
export class MembershipsController {
  constructor(
    private readonly members: Memberships,
    private readonly settings: Settings,
    private readonly idem: Idempotency,
  ) {}
  @Public()
  @Get('membership-levels')
  @ApiDataResponse(MembershipLevelViewDto, { array: true })
  async levels(@Req() req: HttpRequest) {
    return this.members.levels(await this.settings.language(req));
  }
  @Get('me/membership') @ApiDataResponse(MembershipViewDto, { nullable: true }) async latest(
    @Req() req: HttpRequest,
  ) {
    return this.members.latest(req.principal!.id, await this.settings.language(req));
  }
  @Post('memberships')
  @RequireConsents()
  @ApiHeader({ name: 'Idempotency-Key', required: true, description: 'UUID v4' })
  @ApiDataResponse(MembershipViewDto, { status: 201 })
  async submit(@Body() input: MembershipInputDto, @Req() req: HttpRequest) {
    const lang = await this.settings.language(req);
    return (
      await this.idem.execute(
        'membership:' + req.principal!.id,
        req.get('idempotency-key') ?? '',
        input,
        async () => ({ httpStatus: 201, body: await this.members.submit(input, req, lang) }),
      )
    ).body;
  }
  @Post('memberships/:id/withdraw')
  @HttpCode(200)
  @ApiDataResponse(MembershipViewDto)
  async withdraw(@Param('id') id: string, @Req() req: HttpRequest) {
    return this.members.withdraw(id, req, await this.settings.language(req));
  }
}
