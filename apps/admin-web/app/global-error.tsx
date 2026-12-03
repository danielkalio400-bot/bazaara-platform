'use client';

import RouteFallback from '../../../packages/drive-ui/src/RouteFallback';
import { adminDocumentStyle } from './document-theme';
import '../../../packages/drive-ui/src/route-fallback.css';
import './globals.css';
import './admin-workspace.css';

export default function GlobalError({ retry }: { retry: () => void }) {
  return <html lang="en" style={adminDocumentStyle}>
    <body>
      <main className="admin-route-status">
        <RouteFallback name="Bazaara Admin" failed onRetry={retry} guidance="Review current records before repeating an action."/>
      </main>
    </body>
  </html>;
}
