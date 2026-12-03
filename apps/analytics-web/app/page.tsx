import {redirect} from 'next/navigation';
export default function Page(){const url=new URL(process.env.ADMIN_APP_ORIGIN||'http://localhost:3044');if(!['http:','https:'].includes(url.protocol)||url.username||url.password)throw new Error('Invalid Admin origin');redirect(new URL('/analytics',url).href);}
