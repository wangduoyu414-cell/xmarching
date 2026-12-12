import { ApiProperty } from '@nestjs/swagger';

export class ScheduleSnapshotDto {
  @ApiProperty() title!: string;
  @ApiProperty() description!: string;
  @ApiProperty({ type: String, format: 'date-time' }) startAt!: string;
  @ApiProperty({ type: String, format: 'date-time', nullable: true }) endAt!: string | null;
}
export class ScheduleChangeDto {
  @ApiProperty() id!: string;
  @ApiProperty() itemId!: string;
  @ApiProperty() timezone!: string;
  @ApiProperty({ type: String, format: 'date-time' }) createdAt!: Date;
  @ApiProperty({ type: ScheduleSnapshotDto, nullable: true }) before!: ScheduleSnapshotDto | null;
  @ApiProperty({ type: ScheduleSnapshotDto, nullable: true }) after!: ScheduleSnapshotDto | null;
}
export class RegistrationScheduleChangeDto extends ScheduleChangeDto {
  @ApiProperty({
    description: 'True only for a current, unacknowledged receipt of a published event.',
  })
  canAcknowledge!: boolean;
  @ApiProperty({ type: String, format: 'date-time', nullable: true }) acknowledgedAt!: Date | null;
  @ApiProperty({ type: String, format: 'date-time', nullable: true }) supersededAt!: Date | null;
}
export class ScheduleRecipientDto {
  @ApiProperty({
    description: 'Only pending recipients can acknowledge. Notify only if also not yet notified.',
  })
  canAcknowledge!: boolean;
  @ApiProperty() no!: string;
  @ApiProperty() teamName!: string;
  @ApiProperty({ type: String, format: 'date-time', nullable: true }) notifiedAt!: Date | null;
  @ApiProperty({ type: String, format: 'date-time', nullable: true }) acknowledgedAt!: Date | null;
}
export class AdminScheduleChangeDto extends ScheduleChangeDto {
  @ApiProperty({ type: [ScheduleRecipientDto] }) recipients!: ScheduleRecipientDto[];
}
