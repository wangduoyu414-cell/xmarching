import { expect, it } from 'vitest';
import { loginHref, loginReturnPath } from './session';

it('顶栏登录保留绑定所需的孩子和一次性码，忽略无关查询', () => {
  const path = loginReturnPath(
    '/children/bind',
    new URLSearchParams('child=C1&code=X_y-Z&token=none&from=elsewhere'),
  );
  const url = new URL(loginHref(path, 'zh-cn'), 'https://example.test');
  expect(url.searchParams.get('from')).toBe('/learn/children/bind?child=C1&code=X_y-Z');
});
it('顶栏保留投递与消息位置，普通页面不附带查询', () => {
  const query = new URLSearchParams('tab=applied&apply=O1&extra=x');
  expect(loginReturnPath('/opportunities', query)).toBe('/opportunities?apply=O1&tab=applied');
  expect(loginReturnPath('/messages', new URLSearchParams('tab=chat&chat=C1'))).toBe(
    '/messages?tab=chat&chat=C1',
  );
  expect(loginReturnPath('/me', query)).toBe('/me');
});
