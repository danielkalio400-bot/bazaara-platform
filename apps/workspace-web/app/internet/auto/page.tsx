import { redirect } from 'next/navigation';
import { autoURL } from '../../../lib/auto-url';
export default function Page(){redirect(autoURL());}
