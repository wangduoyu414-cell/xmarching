import type { Metadata } from 'next';
import { DeviceCheckView } from '@/components/device/DeviceCheckView';

export const metadata: Metadata = { title: '设备自检' };

export default function DeviceCheckPage() {
  return <DeviceCheckView />;
}
