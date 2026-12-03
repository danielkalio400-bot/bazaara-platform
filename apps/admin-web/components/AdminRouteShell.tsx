'use client';

import {usePathname} from 'next/navigation';
import type {ReactNode} from 'react';
import {sections} from '../../../packages/management-console/src/areas';
import AdminConsole from './AdminConsole';

export default function AdminRouteShell({children}:{children:ReactNode}) {
  const path = usePathname();
  const section = sections.find(([id])=>path === '/'+id)?.[0];
  return <>{section !== undefined && <AdminConsole section={section}/>} {children}</>;
}
