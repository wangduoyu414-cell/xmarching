import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';
import { Env } from '../config/env';
export const token = () => randomBytes(32).toString('base64url');
export const sha256 = (value: string) => createHash('sha256').update(value).digest('hex');
export function encrypt(value: string, env: Env) {
  const version = env.get('ID_ENCRYPTION_ACTIVE_KEY');
  const key = Buffer.from(JSON.parse(env.get('ID_ENCRYPTION_KEYS'))[version] as string, 'base64');
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  const ciphertext = Buffer.concat([cipher.update(value, 'utf8'), cipher.final()]);
  return version + ':' + Buffer.concat([iv, cipher.getAuthTag(), ciphertext]).toString('base64');
}
export function decrypt(value: string, env: Env) {
  const [version, data] = value.split(':');
  const key = Buffer.from(JSON.parse(env.get('ID_ENCRYPTION_KEYS'))[version] as string, 'base64');
  const buf = Buffer.from(data, 'base64');
  const decipher = createDecipheriv('aes-256-gcm', key, buf.subarray(0, 12));
  decipher.setAuthTag(buf.subarray(12, 28));
  return Buffer.concat([decipher.update(buf.subarray(28)), decipher.final()]).toString('utf8');
}
