import { createCipheriv, createHash } from 'node:crypto';
export function nativeWechatEvent(
  body: string,
  receiver: string,
  key: string,
  token: string,
  at = Date.now(),
) {
  const bytes = Buffer.from(body),
    size = Buffer.alloc(4);
  size.writeUInt32BE(bytes.length);
  const plain = Buffer.concat([Buffer.alloc(16, 7), size, bytes, Buffer.from(receiver)]);
  const pad = 32 - (plain.length % 32),
    aes = Buffer.from(key + '=', 'base64');
  const cipher = createCipheriv('aes-256-cbc', aes, aes.subarray(0, 16));
  cipher.setAutoPadding(false);
  const encrypted = Buffer.concat([
    cipher.update(Buffer.concat([plain, Buffer.alloc(pad, pad)])),
    cipher.final(),
  ]).toString('base64');
  const timestamp = String(Math.floor(at / 1000)),
    nonce = '123456';
  return {
    encrypted,
    query: {
      timestamp,
      nonce,
      msg_signature: createHash('sha1')
        .update([token, timestamp, nonce, encrypted].sort().join(''))
        .digest('hex'),
    },
    xml: `<xml><Encrypt><![CDATA[${encrypted}]]></Encrypt></xml>`,
  };
}
