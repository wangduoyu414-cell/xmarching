import { useQuery } from '@tanstack/react-query';
import type { Schemas } from '@xmarching/api-types';
import { useState } from 'react';
import { IntakeNotice, useIntake } from '@/components/IntakeNotice';
import { api, call } from '@/lib/client';
import { payMethod, runPayment, yuan } from '@/lib/pay';
import { action, Dialog, Pager, primary } from './Dialog';
import { type Drive, MiB, message, retryKey, storageSize, when } from './transfer';

type Order = Schemas['DriveOrderDto'];
const label = {
  AWAITING_PAYMENT: '待付款',
  PAID: '使用中',
  CANCELLED: '已取消',
  REFUNDED: '已退款',
  EXPIRED: '已到期',
};
const names = {
  JSAPI: '微信支付',
  NATIVE: '微信扫码',
  H5: '微信 H5',
  PC: '支付宝',
  WAP: '支付宝手机支付',
  PAYPAL: 'PayPal',
};
type Method = keyof typeof names;
function methodsFor(methods: string[]) {
  const priority: Method[] =
    payMethod() === 'WECHAT_JSAPI'
      ? ['JSAPI', 'NATIVE', 'PC', 'WAP']
      : payMethod() === 'ALIPAY_PAGE'
        ? ['WAP', 'H5', 'PC', 'NATIVE']
        : ['NATIVE', 'PC'];
  return priority.filter((k) => methods.includes(k));
}
export function Expansion({
  drive,
  userId,
  refresh,
  close,
}: {
  drive: Drive;
  userId: string;
  refresh: () => Promise<void>;
  close: () => void;
}) {
  const [page, setPage] = useState(1);
  const [busy, setBusy] = useState(false);
  const [error, fail] = useState('');
  const [cancelId, requestCancel] = useState('');
  const [qr, setQr] = useState('');
  const [selected, select] = useState<{ index: number; version: number } | null>(null);
  const intake = useIntake({ kind: 'write' });
  const orders = useQuery({
    queryKey: ['drive', userId, 'orders', page],
    queryFn: () =>
      call(() =>
        api.GET('/api/v1/me/drive/orders', {
          params: { query: { page, pageSize: 5 } },
          cache: 'no-store',
        }),
      ),
    retry: false,
    gcTime: 0,
  });
  const pending = orders.data?.items.find((r) => r.status === 'AWAITING_PAYMENT');
  const pack = selected && selected.version === drive.version ? drive.packs[selected.index] : null;
  const methods = methodsFor(drive.methods);
  async function execute(task: () => Promise<void>) {
    setBusy(true);
    fail('');
    try {
      await task();
    } catch (e) {
      fail(message(e));
    } finally {
      setBusy(false);
      await refresh();
    }
  }
  async function create() {
    if (!pack || !selected) return;
    const header = retryKey();
    const body = {
      packIndex: selected.index,
      version: selected.version,
      expectedAmount: pack.amount,
    };
    await call(() => api.POST('/api/v1/me/drive/orders', { params: { header }, body }));
    select(null);
    setPage(1);
  }
  async function sync(id: string) {
    const status = await call(() =>
      api.GET('/api/v1/me/drive/orders/{id}/payment', {
        params: { path: { id } },
        cache: 'no-store',
      }),
    );
    if (status?.status === 'PAID') setQr('');
  }
  async function pay(order: Order, method: Method) {
    if (!order.amount) return;
    const header = retryKey();
    const body = {
      method,
      returnUrl: '/learn/me/drive?tab=orders',
      expectedAmountBase: order.amount,
    };
    const result = await call(() =>
      api.POST('/api/v1/me/drive/orders/{id}/pay', {
        params: { header, path: { id: order.id } },
        body,
      }),
    );
    const code = await runPayment(result, () => void execute(() => sync(order.id)));
    setQr(code ?? '');
  }
  async function cancel(id: string) {
    const header = retryKey();
    await call(() =>
      api.POST('/api/v1/me/drive/orders/{id}/cancel', { params: { header, path: { id } } }),
    );
    requestCancel('');
    setQr('');
  }
  return (
    <Dialog title={drive.packs.length ? '扩容与订单' : '空间明细'} close={close} busy={busy}>
      <p className="text-sm leading-6 text-muted">
        {drive.memberLevel ?? '基础空间'} {storageSize(drive.baseMiB * MiB)} · 已扩容{' '}
        {storageSize(drive.extraMiB * MiB)}
        <br />
        容量包可叠加，付款成功后分别计时，不自动续费。到期或退款后超额，仍可下载和删除已有文件。
      </p>
      {drive.simulation && (drive.packs.length > 0 || pending) && (
        <p className="rounded-btn bg-teng-soft px-3 py-2 text-sm text-ink">
          本地模拟支付，不会收取真实费用。
        </p>
      )}
      {drive.saleState === 'INELIGIBLE' && (
        <p className="text-sm text-muted">
          当前账号未满足购买条件。扩容需已确认成年的账号，并符合平台购买设置。
        </p>
      )}
      <IntakeNotice state={intake} />
      {error && (
        <p role="alert" className="rounded-btn bg-zhu-soft p-3 text-sm text-zhu-text">
          {error}
        </p>
      )}
      {orders.isPending ? (
        <p role="status">正在核对订单…</p>
      ) : orders.isError ? (
        <button className={action} onClick={() => void orders.refetch()}>
          重新加载订单
        </button>
      ) : null}
      {orders.isSuccess &&
        page === 1 &&
        !pending &&
        !intake.block &&
        drive.packs.length > 0 &&
        (methods.length ? (
          <section className="space-y-2">
            <h3 className="title">选择容量包</h3>
            {drive.packs.map((p, index) => (
              <button
                key={index}
                disabled={busy}
                onClick={() => select({ index, version: drive.version })}
                aria-pressed={!!pack && index === selected?.index}
                className="flex w-full items-center justify-between gap-2 rounded-card border border-line px-3 py-3 text-left hover:bg-paper aria-pressed:border-qing aria-pressed:bg-qing-soft"
              >
                <span className="min-w-0 [overflow-wrap:anywhere]">
                  <strong>{p.name}</strong>
                  <span className="mt-1 block text-sm">
                    {storageSize(p.sizeMiB * MiB)} · {p.days} 天
                  </span>
                </span>
                <b>{yuan(p.amount)}</b>
              </button>
            ))}
            {pack && (
              <button
                className={primary + ' w-full'}
                disabled={busy}
                onClick={() => void execute(create)}
              >
                确认下单 · {yuan(pack.amount)}
              </button>
            )}
          </section>
        ) : (
          <p className="text-sm">当前设备没有可用支付方式。</p>
        ))}
      {pending && (
        <section className="space-y-2 rounded-card border border-line p-3">
          <h3 className="title [overflow-wrap:anywhere]">
            待付款 · {pending.packName} {pending.amount !== null && yuan(pending.amount)}
          </h3>
          <p className="text-sm">
            {storageSize(pending.sizeMiB * MiB)} · {pending.days} 天 · 请在{' '}
            {when(pending.paymentDeadlineAt)} 前付款
          </p>
          <p className="select-all text-xs text-muted [overflow-wrap:anywhere]">
            订单号 {pending.id}
          </p>
          {qr && (
            <div>
              <div
                role="img"
                aria-label="微信扫码付款"
                className="mx-auto size-48 bg-contain bg-center bg-no-repeat"
                style={{ backgroundImage: 'url(' + qr + ')' }}
              />
              <p className="text-center text-sm">微信扫码后请刷新支付结果</p>
            </div>
          )}
          <div className="flex flex-wrap gap-1">
            {!intake.block &&
              !cancelId &&
              methods.map((method) => (
                <button
                  className={primary}
                  disabled={busy}
                  key={method}
                  onClick={() => void execute(() => pay(pending, method))}
                >
                  {names[method]}
                </button>
              ))}
            {pending.amount !== null && (
              <button
                className={action}
                disabled={busy}
                onClick={() => void execute(() => sync(pending.id))}
              >
                刷新支付结果
              </button>
            )}
            {!intake.block &&
              (cancelId === pending.id ? (
                <>
                  <button className={action} disabled={busy} onClick={() => requestCancel('')}>
                    保留订单
                  </button>
                  <button
                    className={action + ' text-zhu-text'}
                    disabled={busy}
                    onClick={() => void execute(() => cancel(pending.id))}
                  >
                    确认取消订单
                  </button>
                </>
              ) : (
                <button
                  className={action}
                  disabled={busy}
                  onClick={() => requestCancel(pending.id)}
                >
                  取消订单
                </button>
              ))}
          </div>
        </section>
      )}
      {orders.isSuccess && (
        <section>
          <div className="flex items-center justify-between">
            <h3 className="title">扩容记录</h3>
            <button className={action} disabled={busy} onClick={() => void refresh()}>
              刷新
            </button>
          </div>
          {!orders.data.total && (
            <p className="text-sm text-muted">
              {drive.packs.length ? '暂无扩容记录' : '暂无扩容记录，当前没有可购买的容量包。'}
            </p>
          )}
          <ul className="divide-y divide-line">
            {orders.data.items
              .filter((r) => r.id !== pending?.id)
              .map((r) => (
                <li key={r.id} className="py-3 text-sm leading-6">
                  <div className="flex justify-between gap-2">
                    <strong className="min-w-0 [overflow-wrap:anywhere]">
                      {r.packName} · {storageSize(r.sizeMiB * MiB)} · {r.days} 天
                    </strong>
                    <span className="shrink-0">{label[r.status]}</span>
                  </div>
                  <p>
                    {r.amount !== null && yuan(r.amount) + ' · '}
                    {r.refundedAt
                      ? when(r.refundedAt) + ' 退款'
                      : r.expiresAt
                        ? when(r.expiresAt) + ' 到期'
                        : when(r.createdAt) + ' 下单'}
                  </p>
                  <p className="select-all text-xs text-muted [overflow-wrap:anywhere]">
                    订单号 {r.id}
                  </p>
                </li>
              ))}
          </ul>
          <Pager page={page} pages={Math.ceil(orders.data.total / 5)} set={setPage} />
        </section>
      )}
    </Dialog>
  );
}
