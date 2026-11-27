import type { SiteView } from '@/lib/types';
import { AccountList } from '../social/SocialHub';
export function SocialAccounts({
  accounts,
  dark = false,
}: {
  accounts: SiteView['social'];
  dark?: boolean;
}) {
  return <AccountList accounts={accounts} placement={dark ? 'FOOTER' : 'ABOUT'} />;
}
