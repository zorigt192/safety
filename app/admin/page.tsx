import type { Metadata } from 'next';
import { AdminConsole } from '@/components/AdminConsole';

export const metadata: Metadata = {
  title: 'Админ удирдлага — ARAAP UB',
  description: 'ARAAP UB агаарын чанарын хяналт болон зарын удирдлагын хэсэг.',
};

export default function AdminPage() {
  return <AdminConsole />;
}
