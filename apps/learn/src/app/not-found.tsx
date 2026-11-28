import Link from 'next/link';
import { Empty } from '@/components/States';

export default function NotFound() {
  return (
    <main className="pt-10">
      <Empty
        art="lost"
        title="没有找到这一页"
        body="链接可能过期了，或者内容已经下线。"
        action={
          <Link href="/" className="btn btn-flag">
            回到学堂首页
          </Link>
        }
      />
    </main>
  );
}
