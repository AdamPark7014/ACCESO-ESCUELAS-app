import type { Metadata } from 'next';
import { PantallaConducta } from './pantalla';

export const metadata: Metadata = {
  title: 'Conducta',
};

export default function ConductaPage() {
  return <PantallaConducta />;
}
