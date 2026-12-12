export type IntakeBusiness =
  'ORDER' | 'MARKET_ORDER' | 'LEARN_ORDER' | 'MATCHING_DEAL' | 'REGISTRATION' | 'ORG_SUBSCRIPTION';
export interface IntakeStatus {
  writeEnabled: boolean;
  registrationEnabled: boolean;
  oauthEnabled: boolean;
  closedOrderTypes: IntakeBusiness[];
}
export type IntakeIntent =
  | { kind: 'registration' | 'oauth' | 'write' }
  | { kind: 'order'; business: IntakeBusiness; amount?: number; existing?: boolean };
export type IntakeBlock = 'unknown' | 'registration' | 'oauth' | 'write' | 'order' | null;

/** Advisory UI gate mirrors creation boundaries; existing rights are not new orders. */
export function intakeBlock(status: IntakeStatus | undefined, intent: IntakeIntent): IntakeBlock {
  if (!status) return 'unknown';
  if (intent.kind === 'registration') return status.registrationEnabled ? null : 'registration';
  if (intent.kind === 'oauth') return status.oauthEnabled ? null : 'oauth';
  if (!status.writeEnabled) return 'write';
  if (intent.kind !== 'order') return null;
  if (intent.existing || !status.closedOrderTypes.includes(intent.business)) return null;
  if (
    intent.amount === 0 &&
    ['LEARN_ORDER', 'REGISTRATION', 'ORG_SUBSCRIPTION'].includes(intent.business)
  )
    return null;
  return 'order';
}

export function intakeMessage(block: Exclude<IntakeBlock, null>, chinese: boolean) {
  const messages = {
    unknown: [
      '暂时无法确认办理状态，请重新核对后继续。',
      'Availability is not confirmed. Check again before continuing.',
    ],
    registration: [
      '新账号注册暂未开放。已有账号仍可登录。',
      'New account registration is paused. Existing accounts can still sign in.',
    ],
    oauth: [
      '第三方登录暂未开放，请使用已有账号的密码或验证码登录。',
      'Third-party sign-in is paused. Use your existing account password or verification code.',
    ],
    write: [
      '当前账号暂不能提交新操作，仍可浏览和查看已有记录。',
      'Submissions are unavailable for this account. You can still browse and view existing records.',
    ],
    order: [
      '此业务暂停新单，已有订单和已获权益仍可查看。',
      'New orders are paused for this service. Existing orders and access remain available.',
    ],
  };
  return messages[block][chinese ? 0 : 1];
}
