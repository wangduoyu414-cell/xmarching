import { Controller, Get, Query, Param, Header } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiExtension } from '@nestjs/swagger';
import { Public } from '../../common/security';
import { ApiDataResponse } from '../../common/openapi';
import { IndustryReports } from '../../domain/ecosystem/industry-reports';
import {
  IndustryReportDto,
  IndustryReportQueryDto,
} from '../../domain/ecosystem/industry-reports.dto';
@ApiTags('Industry reports')
@Controller('/api/v1')
export class PlanIndustryReportsPublicController {
  constructor(private readonly service: IndustryReports) {}
  @Get('industry-reports')
  @Header('Cache-Control', 'no-store')
  @Public()
  @ApiOperation({ operationId: 'PlanIndustryReportsPublicController_list' })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(IndustryReportDto, { page: true })
  list(@Query() q: IndustryReportQueryDto) {
    return this.service.list(undefined, q);
  }
  @Get('industry-reports/:year')
  @Header('Cache-Control', 'no-store')
  @Public()
  @ApiOperation({ operationId: 'PlanIndustryReportsPublicController_detail' })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(IndustryReportDto)
  detail(@Param('year') year: string, @Query() q: IndustryReportQueryDto) {
    return this.service.list(undefined, q, year);
  }
}
