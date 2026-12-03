'use client';
export default function Error({ reset }: { reset: () => void }) {
  return <main className="platform-loading"><span aria-hidden="true">B</span><h1>Let’s try that again.</h1><p>The platform couldn’t open. Please retry.</p><button onClick={reset}>Try again</button><a href="/">Open Workspace</a></main>;
}
