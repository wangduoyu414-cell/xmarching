"""Create the Hong Kong preview secrets once. Run as root on the target."""
import base64
import json
import os
from pathlib import Path
import secrets

shared = Path('/srv/xmarching-hk-preview/shared')
os.umask(0o077)
shared.mkdir(mode=0o700, parents=True, exist_ok=True)
def write_new(filename, data):
    with (shared / filename).open('x', encoding='utf-8') as output:
        output.write(data)

def token():
    return secrets.token_hex(32)

paths = ['acceptance.env', 'access.txt', 'member-password', 'admin-password']
if any((shared / name).exists() for name in paths):
    raise SystemExit('Existing credentials found. Use the installed set or recover the initial generation.')
web = 'https://xmarching.wangduoyu.online'
admin = 'https://xmarching-admin.wangduoyu.online'
database = token()
bootstrap = 'Aa1' + secrets.token_hex(14)
values = {
    'NODE_ENV': 'development', 'PORT': '3000', 'LOG_LEVEL': 'info',
    'USER_WRITE_MODE': 'READ_ONLY', 'COMMUNITY_READ_ONLY': 'true',
    'WEB_ORIGIN': web, 'ADMIN_ORIGIN': admin, 'APP_BASE_URL': web,
    'DATABASE_URL': f'mysql://xmarching:{database}@mysql:3306/xmarching',
    'MYSQL_PASSWORD': database, 'MYSQL_ROOT_PASSWORD': token(),
    'REDIS_URL': 'redis://redis:6379/0', 'MEILI_HOST': 'http://meilisearch:7700',
    'MEILI_MASTER_KEY': token(), 'JWT_USER_SECRET': token(), 'JWT_ADMIN_SECRET': token(),
    'PREVIEW_SECRET': token(), 'HASH_PEPPER': token(), 'REVALIDATE_SECRET': token(),
    'ID_ENCRYPTION_KEYS': json.dumps({'1': base64.b64encode(secrets.token_bytes(32)).decode()}),
    'ID_ENCRYPTION_ACTIVE_KEY': '1', 'REVALIDATE_URL': 'http://web:3001/api/revalidate',
    'STORAGE_PROVIDER': 'MOCK', 'STORAGE_ENDPOINT': 'http://minio:9000',
    'STORAGE_PUBLIC_ENDPOINT': web, 'STORAGE_REGION': 'us-east-1',
    'STORAGE_ACCESS_KEY_ID': 'xmarching-hk-preview', 'STORAGE_ACCESS_KEY_SECRET': token(),
    'STORAGE_PUBLIC_BUCKET': 'xmarching-public', 'STORAGE_PRIVATE_BUCKET': 'xmarching-private',
    'CDN_BASE_URL': f'{web}/xmarching-public', 'SMTP_HOST': 'mailpit', 'SMTP_PORT': '1025',
    'EMAIL_FROM': 'acceptance@xmarching.test', 'EMAIL_PROVIDER': 'MOCK', 'SMS_PROVIDER': 'MOCK',
    'CAPTCHA_PROVIDER': 'MOCK', 'VOD_PROVIDER': 'MOCK', 'VOD_CALLBACK_SECRET': token(),
    'TRANSLATE_PROVIDER': 'MOCK', 'FX_ENABLED': 'false', 'OAUTH_MODE': 'LIVE',
    'SWAGGER_ENABLED': 'false', 'PAYMENT_MODE': 'OFF', 'ALIPAY_ENV': 'OFF',
    'ADMIN_BOOTSTRAP_USERNAME': 'xmarching_review', 'ADMIN_BOOTSTRAP_PASSWORD': bootstrap,
    'SEED_PUBLIC_CONTENT': 'true', 'SEED_DEMO': 'false', 'TRUST_PROXY': '172.30.99.1',
}
# Single quotes also preserve the encryption-ring JSON during Compose interpolation.
write_new('acceptance.env', ''.join(f"{k}='{v}'\n" for k, v in values.items()))
write_new('member-password', 'Aa1'+secrets.token_hex(14)+'\n')
write_new('admin-password', 'Aa1'+secrets.token_hex(14)+'\n')
write_new('access.txt', f'香港验收站\n官网  {web}/zh-cn\n后台  {admin}/\n'
          f'后台初始账号  xmarching_review\n后台初始密码  {bootstrap}\n'
          '后台首次登录须设置自己的密码；此后初始密码失效。\n'
          '邮件进入隔离收件箱，不向外投递。短信和收款均未接入。\n')
print('Created project-scoped credentials with owner-only permissions.')
