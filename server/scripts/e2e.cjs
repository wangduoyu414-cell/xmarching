const { spawnSync } = require('node:child_process');
require('dotenv').config({ quiet: true });
const url=process.env.TEST_DATABASE_URL;
if(!url || !['localhost','127.0.0.1','mysql'].includes(new URL(url).hostname) || !/^xmarching_test(?:_[a-z0-9]+)?$/.test(new URL(url).pathname.slice(1))){console.error('TEST_DATABASE_URL must target a dedicated xmarching_test database. No migrations were applied.');process.exit(2);}
if(!process.env.TEST_REDIS_URL || !['localhost','127.0.0.1','redis'].includes(new URL(process.env.TEST_REDIS_URL).hostname) || !/\/15$/.test(new URL(process.env.TEST_REDIS_URL).pathname)){console.error('TEST_REDIS_URL must select the dedicated Redis database 15.');process.exit(2);}
// Workflow tests use explicit mocks. Live adapters have separate protocol and opt-in live probes.
const env={...process.env,NODE_ENV:'test',DATABASE_URL:url,REDIS_URL:process.env.TEST_REDIS_URL,SMS_PROVIDER:'MOCK',CAPTCHA_PROVIDER:'MOCK',FX_PROVIDER:'MOCK',TRANSLATE_PROVIDER:'MOCK',VOD_PROVIDER:'MOCK',OAUTH_MODE:'MOCK',COMPANION_MODE:'MOCK',CONTENT_PACK_AI_MODE:'MOCK',CONTENT_SAFETY_MODE:'MOCK',RTC_PROVIDER:'MOCK'};
for (const key of Object.keys(env)) if (key.startsWith('WX_PAY_') || key.startsWith('ALIPAY_')) delete env[key];
env.PAYMENT_MODE='MOCK';
env.OPS_DIGEST_MODE='MOCK';
env.TRTC_RECORDING_MODE='OFF';
env.IM_PROVIDER='MOCK';
env.WECOM_CS_MODE='OFF';
env.WECHAT_NOTIFY_MODE='OFF';
env.CLINIC_AI_MODE='MOCK';
env.WX_PLATFORM_MODE='OFF';
env.ALIPAY_PLATFORM_MODE='OFF';
delete env.OPS_DIGEST_WECOM_WEBHOOK;
env.ALIPAY_ENV='OFF';
for(const args of [['exec','prisma','migrate','deploy'],['exec','node','--experimental-vm-modules','node_modules/jest/bin/jest.js','--runInBand','--config','jest.e2e.config.cjs',...process.argv.slice(2)]]){const r=spawnSync('pnpm',args,{stdio:'inherit',env});if(r.status!==0)process.exit(r.status??1);}
