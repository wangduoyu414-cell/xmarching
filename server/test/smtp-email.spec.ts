import * as nodemailer from 'nodemailer';
import { SmtpEmail } from '../src/infra/smtp-email';
import { Env, validateEnv } from '../src/config/env';
import { testEnv } from './env';

describe('SMTP production transport', () => {
  afterEach(() => jest.restoreAllMocks());
  it('requires credentials and TLS, distinguishes rejections from uncertain DATA outcomes', async () => {
    const settings = {
      ...testEnv(),
      EMAIL_PROVIDER: 'SMTP',
      SMTP_HOST: 'smtpdm-ap-southeast-1.aliyuncs.com',
      SMTP_PORT: '465',
      SMTP_USER: 'sender@example.test',
      SMTP_PASS: 'fixture',
    };
    expect(() => validateEnv({ ...settings, SMTP_PASS: '' })).toThrow('SMTP_PASS');
    const sendMail = jest.fn().mockResolvedValue({
      accepted: ['recipient@example.test'],
      rejected: [],
      messageId: 'smtp-message',
    });
    const create = jest
      .spyOn(nodemailer, 'createTransport')
      .mockReturnValue({ sendMail } as unknown as ReturnType<typeof nodemailer.createTransport>);
    const values = validateEnv(settings);
    const email = new SmtpEmail({ get: (key: string) => values[key] ?? '' } as Env);
    const input = { to: 'recipient@example.test', subject: 'Welcome', html: '<p>Welcome</p>' };
    expect(await email.send(input)).toEqual({ messageId: 'smtp-message' });
    expect(create).toHaveBeenCalledWith(
      expect.objectContaining({ secure: true, requireTLS: true, socketTimeout: 10000 }),
    );
    for (const [detail, message, retryable] of [
      [{ responseCode: 451 }, 'EMAIL_TEMPORARY_REJECTION', true],
      [{ responseCode: 550 }, 'EMAIL_REJECTED', false],
      [{ code: 'EAUTH' }, 'EMAIL_AUTH', false],
      [{ code: 'ETIMEDOUT', command: 'DATA' }, 'DELIVERY_UNCERTAIN', false],
      [{ code: 'ETIMEDOUT', command: 'CONN' }, 'DELIVERY_UNCERTAIN', false],
      [{ code: 'ESOCKET', command: 'CONN' }, 'DELIVERY_UNCERTAIN', false],
      [{ code: 'ECONNECTION', command: 'CONN' }, 'DELIVERY_UNCERTAIN', false],
    ] as const) {
      sendMail.mockRejectedValueOnce({ ...detail, message: 'private SMTP reply' });
      await expect(email.send(input)).rejects.toMatchObject({ message, retryable });
    }
  });
});
