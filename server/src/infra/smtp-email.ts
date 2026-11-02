import { createTransport } from 'nodemailer';
import type { Env } from '../config/env';
import type { EmailProvider } from './providers';
import { DeliveryError } from './delivery-error';

export class SmtpEmail implements EmailProvider {
  private readonly transport;
  constructor(private readonly env: Env) {
    this.transport = createTransport({
      host: env.get('SMTP_HOST'),
      port: +env.get('SMTP_PORT'),
      secure: env.get('SMTP_PORT') === '465',
      requireTLS: env.get('EMAIL_PROVIDER') === 'SMTP',
      auth: env.get('SMTP_USER')
        ? { user: env.get('SMTP_USER'), pass: env.get('SMTP_PASS') }
        : undefined,
      connectionTimeout: 5000,
      greetingTimeout: 5000,
      socketTimeout: 10000,
    });
  }
  async send(p: Parameters<EmailProvider['send']>[0]) {
    try {
      const response = await this.transport.sendMail({ ...p, from: this.env.get('EMAIL_FROM') });
      if (!response.accepted?.length || response.rejected?.length)
        throw new DeliveryError('EMAIL_REJECTED');
      return { messageId: String(response.messageId) };
    } catch (error) {
      if (error instanceof DeliveryError) throw error;
      const detail = error as { code?: string; responseCode?: number; command?: string };
      if (detail.code === 'EAUTH') throw new DeliveryError('EMAIL_AUTH');
      if (detail.responseCode && detail.responseCode >= 400 && detail.responseCode < 500)
        throw new DeliveryError('EMAIL_TEMPORARY_REJECTION', true);
      if (detail.responseCode && detail.responseCode >= 500)
        throw new DeliveryError('EMAIL_REJECTED');
      if (
        ['EHLO', 'HELO', 'STARTTLS', 'AUTH', 'MAIL FROM', 'RCPT TO'].includes(detail.command ?? '')
      )
        throw new DeliveryError('EMAIL_CONNECTION_FAILED', true);
      throw new DeliveryError('DELIVERY_UNCERTAIN');
    }
  }
}
