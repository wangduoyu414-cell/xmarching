import { readFileSync } from 'node:fs';

const [profile, output, ...extras] = process.argv.slice(2);
const hosts = new Map([
  ['current', ['xmarching.wangduoyu.online', 'xmarching-admin.wangduoyu.online']],
  ['official', ['www.xmarching.com', 'admin.xmarching.com', 'xmarching.com']],
]);

if (!hosts.has(profile) || !['origins', 'nginx'].includes(output) || extras.length) {
  console.error('用法：node prepare-domain.mjs <current|official> <origins|nginx>');
  process.exit(2);
}

const [site, admin, root] = hosts.get(profile);
if (output === 'origins') {
  for (const name of ['SITE_ORIGIN', 'APP_BASE_URL', 'WEB_ORIGIN', 'VITE_WEB_ORIGIN']) {
    console.log(name + '=https://' + site);
  }
  console.log('ADMIN_ORIGIN=https://' + admin);
} else {
  const template = readFileSync(
    new URL('../../../../deploy/nginx/production.conf', import.meta.url),
    'utf8',
  );
  for (const line of [
    'server_name www.example.com admin.example.com;',
    'server_name www.example.com;',
    'server_name admin.example.com;',
  ]) {
    if (template.split(line).length !== 2) {
      throw new Error('生产网关模板已变化，请先核对域名与网关规则');
    }
  }
  let config = template
    .replace(/^# Replace example\.com .*\n/, '')
    .replaceAll('www.example.com', site)
    .replaceAll('admin.example.com', admin);
  if (config.includes('example.com')) throw new Error('生产模板仍有示例域名');
  if (root) {
    config += `
server {
    listen 80;
    server_name ${root};
    return 308 https://${site}$request_uri;
}
server {
    listen 443 ssl;
    http2 on;
    server_name ${root};
    ssl_certificate /etc/nginx/certs/www/fullchain.pem;
    ssl_certificate_key /etc/nginx/certs/www/privkey.pem;
    ssl_protocols TLSv1.2 TLSv1.3;
    return 308 https://${site}$request_uri;
}
`;
  } else {
    config = config.replaceAll(
      '    http2 on;',
      '    http2 on;\n    add_header X-Robots-Tag "noindex, nofollow" always;',
    );
  }
  process.stdout.write(config);
}
