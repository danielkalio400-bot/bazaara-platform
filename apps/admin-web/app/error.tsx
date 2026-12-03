'use client';

import RouteFallback from '../../../packages/drive-ui/src/RouteFallback';

export default function ErrorPage({ retry }: { retry: () => void }) {
  return <div className="admin-route-status">
    <RouteFallback name="Bazaara Admin" failed onRetry={retry} guidance="Review current records before repeating an action."/>
  </div>;
}
