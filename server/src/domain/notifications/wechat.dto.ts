import { ApiProperty } from '@nestjs/swagger';
export class WechatSubscriptionDto {
  @ApiProperty() key!: string;
  @ApiProperty() templateId!: string;
  @ApiProperty() requiresWechatLogin!: boolean;
  @ApiProperty({
    enum: [0, 1],
    description: 'Conservative one-time quota; grant only from signed native events.',
  })
  remaining!: number;
}
export class WechatNoticeDto {
  @ApiProperty() id!: string;
  @ApiProperty() appId!: string;
  @ApiProperty() notificationId!: string;
  @ApiProperty() templateId!: string;
  @ApiProperty() userId!: string;
  @ApiProperty({
    enum: ['QUEUED', 'SENDING', 'ACCEPTED', 'SKIPPED', 'FAILED', 'UNCERTAIN'],
    description: 'ACCEPTED means the send API accepted it, not confirmed delivery.',
  })
  status!: string;
  @ApiProperty({ type: String, nullable: true }) errorCode!: string | null;
  @ApiProperty({ format: 'date-time' }) notBefore!: Date;
  @ApiProperty({ format: 'date-time' }) createdAt!: Date;
  @ApiProperty({ format: 'date-time' }) updatedAt!: Date;
}
export class WechatReceiptDto {
  @ApiProperty() id!: string;
  @ApiProperty() appId!: string;
  @ApiProperty() templateId!: string;
  @ApiProperty({ type: String, nullable: true }) vendorMessageId!: string | null;
  @ApiProperty({
    description:
      'Native ErrorCode. Not automatically correlated with a local send, since bizsend does not return MsgID.',
  })
  result!: string;
  @ApiProperty({ format: 'date-time' }) createdAt!: Date;
}
