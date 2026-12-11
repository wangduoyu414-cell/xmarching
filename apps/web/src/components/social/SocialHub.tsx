'use client';
import {
  accountsAt,
  markPath,
  platformLabel,
  type Placement,
  type SocialAccount,
} from '@xmarching/api-types/social';
import {
  ArrowLeft,
  ArrowUpRight,
  Check,
  ChevronRight,
  Copy,
  Ellipsis,
  Mail,
  Radio,
  X,
} from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { Dialog } from 'radix-ui';
import {
  createContext,
  useContext,
  useId,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from 'react';
import { usePathname } from '@/i18n/navigation';
import { useSite } from '../providers/AppProviders';
import css from './social.module.css';

type Choice = { placement: Placement; id?: string };
type Open = (choice: Choice, trigger: HTMLElement) => void;
const Context = createContext<Open | null>(null);
function useOpen() {
  const open = useContext(Context);
  if (!open) throw new Error('Missing SocialHub');
  return open;
}
const keyOf = (a: SocialAccount) => a.id ?? a.platform;
const localKeys = {
  WECHAT_OFFICIAL: 'platformWechatOfficial',
  WECHAT_CHANNELS: 'platformWechatChannels',
  XIAOHONGSHU: 'platformXiaohongshu',
  DOUYIN: 'platformDouyin',
  WEIBO: 'platformWeibo',
} as const;
function useLabel() {
  const t = useTranslations('footer'),
    locale = useLocale();
  return (a: SocialAccount) =>
    a.label ||
    (Object.hasOwn(localKeys, a.platform)
      ? t(localKeys[a.platform as keyof typeof localKeys])
      : platformLabel(a.platform, locale));
}
export function SocialMark({ a }: { a: SocialAccount }) {
  const [bad, setBad] = useState('');
  if (a.icon?.url && bad !== a.icon.url)
    return (
      <span className={css.customMark}>
        {/* eslint-disable-next-line @next/next/no-img-element -- Keep the operator-supplied brand mark intact. */}
        <img src={a.icon.url} alt="" onError={() => setBad(a.icon!.url)} />
      </span>
    );
  return (
    <span
      aria-hidden="true"
      className={css.mark}
      style={{ '--social-icon': 'url(' + markPath(a.platform) + ')' } as CSSProperties}
    />
  );
}
function taskRoute(path: string) {
  return (
    /^\/(?:me|login|register|forgot-password|reset-password|oauth|checkout|payment|pay)(?:\/|$)/.test(
      path,
    ) || /\/(?:register|checkout|pay|payment)(?:\/|$)/.test(path)
  );
}
export function SocialHub({ children }: { children: ReactNode }) {
  const { social } = useSite(),
    label = useLabel(),
    t = useTranslations('socialHub'),
    tf = useTranslations('form'),
    path = usePathname();
  const [session, setSession] = useState<(Choice & { path: string }) | null>(null);
  const trigger = useRef<HTMLElement | null>(null),
    titleRef = useRef<HTMLHeadingElement>(null);
  const open: Open = (choice, element) => {
    trigger.current = element;
    setSession({ ...choice, path });
  };
  const visible = session?.path === path ? session : null,
    accounts = visible ? accountsAt(social, visible.placement) : [];
  const selected = accounts.find((a) => keyOf(a) === visible?.id);
  const choose = (id?: string) => {
    if (visible) setSession({ ...visible, id });
    requestAnimationFrame(() => titleRef.current?.focus());
  };
  return (
    <Context.Provider value={open}>
      {children}
      <Dialog.Root
        open={!!visible}
        onOpenChange={(v) => {
          if (!v) setSession(null);
        }}
      >
        <Dialog.Portal>
          <Dialog.Overlay className={css.overlay} />
          <Dialog.Content
            className={css.panel}
            onCloseAutoFocus={(e) => {
              e.preventDefault();
              trigger.current?.focus();
            }}
          >
            <div className={css.panelHead}>
              <span className={css.kicker} aria-hidden="true">
                XMarching / Social
              </span>
              <Dialog.Close className={css.close} aria-label={tf('close')}>
                <X size={19} />
              </Dialog.Close>
              <Dialog.Title ref={titleRef} tabIndex={-1}>
                {selected ? label(selected) : t('title')}
              </Dialog.Title>
              <Dialog.Description>{selected ? t('profileIntro') : t('intro')}</Dialog.Description>
            </div>
            {selected ? (
              <div className={css.panelBody}>
                <Profile key={keyOf(selected)} a={selected} label={label(selected)} />
                {accounts.length > 1 && (
                  <button type="button" className={css.back} onClick={() => choose()}>
                    <ArrowLeft size={15} />
                    {t('all')}
                  </button>
                )}
              </div>
            ) : (
              <ul className={css.directory}>
                {accounts.map((a) => (
                  <li key={keyOf(a)}>
                    <button type="button" onClick={() => choose(keyOf(a))}>
                      <SocialMark a={a} />
                      <span>
                        <strong>{label(a)}</strong>
                        {a.accountName && <small>{a.accountName}</small>}
                      </span>
                      <ChevronRight size={16} />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
    </Context.Provider>
  );
}
function Profile({ a, label }: { a: SocialAccount; label: string }) {
  const t = useTranslations('socialHub'),
    [copied, setCopied] = useState(false),
    [manual, setManual] = useState(false),
    [qrMissing, setMissing] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(a.accountName!);
      setCopied(true);
    } catch {
      setManual(true);
    }
  };
  return (
    <>
      {a.accountName && (
        <div className={css.identity}>
          <SocialMark a={a} />
          <div>
            <small>{t('name')}</small>
            <strong dir="auto">{a.accountName}</strong>
          </div>
        </div>
      )}
      {a.qr && !qrMissing && (
        <figure className={css.qr}>
          {/* eslint-disable-next-line @next/next/no-img-element -- Display the original QR pixels without cropping or transformations. */}
          <img
            src={a.qr.url}
            alt={t('qr', { platform: label })}
            width={192}
            height={192}
            onError={() => setMissing(true)}
          />
          <figcaption>{t('scan')}</figcaption>
        </figure>
      )}
      {qrMissing && <p role="status">{t('qrMissing')}</p>}
      {!a.url && !a.qr && a.accountName && (
        <p className={css.help}>{t('searchHint', { platform: label })}</p>
      )}
      <div className={css.actions}>
        {a.url && (
          <a className="btn btn-navy" href={a.url} target="_blank" rel="noopener noreferrer">
            {t('visit')}
            <ArrowUpRight size={16} />
          </a>
        )}
        {a.accountName && (
          <button
            type="button"
            className={'btn ' + (a.url ? 'btn-outline' : 'btn-navy')}
            onClick={() => void copy()}
          >
            {copied ? <Check size={16} /> : <Copy size={16} />}
            <span aria-live="polite">{copied ? t('copied') : t('copy')}</span>
          </button>
        )}
      </div>
      {manual && (
        <label className={css.manual}>
          {t('manual')}
          <input
            readOnly
            value={a.accountName ?? ''}
            ref={(el) => {
              if (el) {
                el.focus();
                el.select();
              }
            }}
          />
        </label>
      )}
    </>
  );
}
export function HeaderSocial() {
  const { social } = useSite(),
    open = useOpen(),
    t = useTranslations('socialHub'),
    path = usePathname();
  if (!accountsAt(social, 'QUICK').length || taskRoute(path)) return null;
  return (
    <button
      type="button"
      className={css.headerTrigger}
      aria-label={t('title')}
      aria-haspopup="dialog"
      onClick={(e) => open({ placement: 'QUICK' }, e.currentTarget)}
    >
      <Radio size={18} />
      <span>{t('short')}</span>
    </button>
  );
}
export function SocialRail() {
  const { social, contact } = useSite(),
    open = useOpen(),
    t = useTranslations('socialHub'),
    label = useLabel(),
    path = usePathname();
  const accounts = accountsAt(social, 'QUICK');
  if (!accounts.length || taskRoute(path)) return null;
  return (
    <aside className={css.rail} aria-label={t('title')}>
      <span className={css.railCap} aria-hidden="true">
        <Radio size={14} />
      </span>
      {accounts.slice(0, 4).map((a) => (
        <button
          key={keyOf(a)}
          type="button"
          aria-label={[label(a), a.accountName].filter(Boolean).join(' · ')}
          aria-haspopup="dialog"
          onClick={(e) => open({ placement: 'QUICK', id: keyOf(a) }, e.currentTarget)}
        >
          <SocialMark a={a} />
          <span className={css.tip} aria-hidden="true">
            {label(a)}
          </span>
        </button>
      ))}
      {accounts.length > 4 && (
        <button
          type="button"
          aria-label={t('all')}
          aria-haspopup="dialog"
          onClick={(e) => open({ placement: 'QUICK' }, e.currentTarget)}
        >
          <Ellipsis size={19} />
          <span className={css.tip}>{t('all')}</span>
        </button>
      )}
      {contact.email && (
        <a href={'mailto:' + contact.email} aria-label={t('mail')}>
          <Mail size={18} />
          <span className={css.tip}>{t('mail')}</span>
        </a>
      )}
    </aside>
  );
}
export function AccountList({
  accounts,
  placement,
}: {
  accounts: SocialAccount[];
  placement: 'ABOUT' | 'FOOTER';
}) {
  const open = useOpen(),
    t = useTranslations('socialHub'),
    label = useLabel();
  const rows = accountsAt(accounts, placement);
  if (!rows.length) return null;
  const footer = placement === 'FOOTER';
  return (
    <div className={footer ? css.footer : css.about}>
      {footer && <h2>{t('title')}</h2>}
      <ul aria-label={t('title')}>
        {(footer ? rows.slice(0, 4) : rows).map((a) => (
          <li key={keyOf(a)}>
            <button
              type="button"
              aria-haspopup="dialog"
              onClick={(e) => open({ placement, id: keyOf(a) }, e.currentTarget)}
            >
              <SocialMark a={a} />
              <span>
                <strong>{label(a)}</strong>
                {!footer && <small>{a.accountName || t('view')}</small>}
              </span>
              <ChevronRight size={15} />
            </button>
          </li>
        ))}
      </ul>
      {footer && rows.length > 4 && (
        <button
          type="button"
          className={css.all}
          onClick={(e) => open({ placement }, e.currentTarget)}
        >
          {t('all')} →
        </button>
      )}
    </div>
  );
}
export function ContentSocial({ accounts }: { accounts: SocialAccount[] }) {
  const open = useOpen(),
    t = useTranslations('socialHub'),
    id = useId(),
    rows = accountsAt(accounts, 'DETAIL');
  if (!rows.length) return null;
  return (
    <aside className={'container-content ' + css.content} aria-labelledby={id}>
      <div>
        <span className={css.contentMarks} aria-hidden="true">
          {rows.slice(0, 3).map((a) => (
            <SocialMark key={keyOf(a)} a={a} />
          ))}
        </span>
        <h2 id={id}>{t('title')}</h2>
        <button
          type="button"
          aria-haspopup="dialog"
          onClick={(e) => open({ placement: 'DETAIL' }, e.currentTarget)}
        >
          {t('all')}
          <ChevronRight size={15} />
        </button>
      </div>
    </aside>
  );
}
