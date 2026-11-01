import { TaggedCache } from '../common/redis-tools';
import { Body, Controller, Get, HttpCode, Post, Query, Req } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Public, AdminAudience, RequirePermissions } from '../common/security';
import { ApiDataResponse } from '../common/openapi';
import { TransactionalAudit, auditActor } from '../common/audit';
import { HttpRequest } from '../common/http';
import { PaginationDto } from '../common/pagination';
import { ExchangeRates } from '../domain/site/fx';
import {
  ExchangeRatesDto,
  AdminExchangeRatesDto,
  ExchangeSnapshotDto,
  ManualRatesDto,
} from '../domain/site/fx.dto';
@ApiTags('Exchange rates')
@Public()
@Controller('api/v1/exchange-rates')
export class ExchangeRatesController {
  constructor(
    private readonly fx: ExchangeRates,
    private readonly cache: TaggedCache,
  ) {}
  @Get()
  @ApiDataResponse(ExchangeRatesDto)
  async current(@Req() req: HttpRequest) {
    if (req.principal) return this.fx.current();
    const clock = await this.fx.clockKey();
    return this.cache.remember('/exchange-rates', { clock }, 'none', ['fx', 'site'], 600, () =>
      this.fx.current(),
    );
  }
}
@ApiTags('Exchange rate administration')
@AdminAudience()
@TransactionalAudit()
@Controller('api/admin/v1/fx')
export class AdminExchangeRatesController {
  constructor(private readonly fx: ExchangeRates) {}
  @Get('current')
  @RequirePermissions('setting:read')
  @ApiDataResponse(AdminExchangeRatesDto)
  current() {
    return this.fx.current(true);
  }
  @Get('snapshots')
  @RequirePermissions('setting:read')
  @ApiDataResponse(ExchangeSnapshotDto, { page: true })
  list(@Query() q: PaginationDto) {
    return this.fx.list(q);
  }
  @Post('refresh')
  @HttpCode(200)
  @RequirePermissions('setting:write')
  @ApiDataResponse(ExchangeSnapshotDto)
  refresh(@Req() req: HttpRequest) {
    return this.fx.refresh(true, auditActor(req));
  }
  @Post('manual')
  @RequirePermissions('setting:write')
  @ApiDataResponse(ExchangeSnapshotDto, { status: 201 })
  manual(@Body() input: ManualRatesDto, @Req() req: HttpRequest) {
    return this.fx.manual(input.rates, auditActor(req));
  }
}
