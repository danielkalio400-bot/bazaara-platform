'use client';
export default function Error({ reset }: { reset: () => void }) {
  return <main className="workspace-loading"><span className="loading-mark" aria-hidden="true">B</span><h1>Your workspace couldn’t open.</h1><p>Please try again. Your apps and account data haven’t changed.</p><button type="button" className="primary-button" onClick={reset}>Try again</button><a href="http://localhost:3005">Back to Bazaara</a></main>;
}
