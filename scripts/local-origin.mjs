export function loopback(source) {
  const u = new URL(source);
  if (
    !['127.0.0.1', 'localhost', '[::1]'].includes(u.hostname) ||
    !['http:', 'https:'].includes(u.protocol) ||
    u.username ||
    u.password ||
    u.href !== u.origin + '/'
  )
    throw new Error('Use a local HTTP(S) origin without path or credentials.');
  return u.origin;
}
