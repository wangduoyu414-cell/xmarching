import { createDecipheriv, createHash, timingSafeEqual } from 'node:crypto';
import { XMLParser, XMLValidator } from 'fast-xml-parser';
import { BizException } from '../common/errors/biz.exception';
const denied = () => new BizException('FORBIDDEN');
export function wechatXml(xml: string): Record<string, unknown> {
  if (
    Buffer.byteLength(xml) > 65536 ||
    /<!DOCTYPE|<!ENTITY/i.test(xml) ||
    XMLValidator.validate(xml) !== true
  )
    throw denied();
  const root = new XMLParser({
    processEntities: false,
    parseTagValue: false,
    ignoreAttributes: false,
  }).parse(xml).xml;
  if (!root || typeof root !== 'object' || Array.isArray(root)) throw denied();
  return root;
}
/** WeChat native safe mode: SHA1(sorted parameters), AES-256-CBC and PKCS#7 with block size 32. */
export function decryptWechat(input: {
  token: string;
  aesKey: string;
  receiver: string;
  timestamp: string;
  nonce: string;
  signature: string;
  encrypted: string;
}) {
  const { timestamp, nonce, signature, encrypted } = input;
  if (
    !/^\d{10}$/.test(timestamp) ||
    Math.abs(Date.now() / 1000 - Number(timestamp)) > 300 ||
    !/^[A-Za-z0-9_-]{1,128}$/.test(nonce) ||
    !/^[a-f0-9]{40}$/.test(signature) ||
    !/^[A-Za-z0-9+/]+={0,2}$/.test(encrypted) ||
    encrypted.length > 90000
  )
    throw denied();
  const digest = createHash('sha1')
    .update([input.token, timestamp, nonce, encrypted].sort().join(''))
    .digest();
  if (!timingSafeEqual(digest, Buffer.from(signature, 'hex'))) throw denied();
  try {
    const key = Buffer.from(input.aesKey + '=', 'base64'),
      decipher = createDecipheriv('aes-256-cbc', key, key.subarray(0, 16));
    decipher.setAutoPadding(false);
    const bytes = Buffer.concat([
      decipher.update(Buffer.from(encrypted, 'base64')),
      decipher.final(),
    ]);
    const pad = bytes.at(-1)!;
    if (pad < 1 || pad > 32 || bytes.subarray(-pad).some((v) => v !== pad)) throw denied();
    const data = bytes.subarray(0, -pad);
    if (data.length < 20) throw denied();
    const length = data.readUInt32BE(16);
    if (length > 65536 || data.subarray(20 + length).toString() !== input.receiver) throw denied();
    const body = data.subarray(20, 20 + length);
    if (!Buffer.from(body.toString('utf8')).equals(body)) throw denied();
    return body.toString('utf8');
  } catch {
    throw denied();
  }
}
