import type { Metadata } from 'next';
import { ProjectDrive } from '@/components/drive/ProjectDrive';

export const metadata: Metadata = { title: '作品云盘' };
export default function DrivePage() {
  return <ProjectDrive />;
}
