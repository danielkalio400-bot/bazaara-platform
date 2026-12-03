import { redirect } from 'next/navigation';
export default function LogisticsOperationsRedirect() {
  const origin = process.env.OPERATIONS_BASE_URL ?? 'http://localhost:3002';
  redirect(origin.replace(/\/$/, '') + '/logistics');
}
