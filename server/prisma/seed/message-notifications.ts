export function messageTemplate(key: string, locale: string) {
  const en = locale === 'en';
  if (key === 'NEWSLETTER_CONFIRM')
    return {
      subject: en ? 'Confirm your subscription' : '确认邮件订阅',
      body: en
        ? '<p>Confirm your subscription within 24 hours:</p><a href="{{confirmUrl}}">Confirm subscription</a><p>If you did not request this, ignore this email or <a href="{{unsubscribeUrl}}">unsubscribe</a>.</p>'
        : '<p>请在24小时内确认邮件订阅：</p><a href="{{confirmUrl}}">确认订阅</a><p>如非本人操作，请忽略此邮件或<a href="{{unsubscribeUrl}}">退订</a>。</p>',
    };
  if (key === 'ADMIN_NEW_MESSAGE')
    return {
      subject: en ? 'New message' : '收到新留言',
      body: en
        ? 'New message {{messageId}}: {{subject}}. {{content}}. Sign in to administration to reply.'
        : '新留言 {{messageId}}：{{subject}}。{{content}}。请登录后台回复。',
    };
  if (key === 'MESSAGE_REPLIED')
    return {
      subject: en ? 'Your message has a reply' : '您的留言已回复',
      body: en
        ? 'Reply to {{subject}}: {{reply}}. Sign in to My messages to view it.'
        : '您的留言「{{subject}}」已回复：{{reply}}。请登录我的留言查看。',
    };
  return null;
}
