import { ApiProperty } from '@nestjs/swagger';

export const INTAKE_BUSINESSES = [
  'ORDER',
  'MARKET_ORDER',
  'LEARN_ORDER',
  'MATCHING_DEAL',
  'REGISTRATION',
  'ORG_SUBSCRIPTION',
] as const;
export type IntakeBusiness = (typeof INTAKE_BUSINESSES)[number];

/** Public capabilities only; never expose invited identities or operational configuration. */
export class IntakeDto {
  @ApiProperty() writeEnabled!: boolean;
  @ApiProperty() registrationEnabled!: boolean;
  @ApiProperty() oauthEnabled!: boolean;
  @ApiProperty({ enum: INTAKE_BUSINESSES, isArray: true }) closedOrderTypes!: IntakeBusiness[];
}
