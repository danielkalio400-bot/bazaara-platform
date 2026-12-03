'use client';
export default function ErrorPage({ reset }: { reset: () => void }) {
  return <main className="bc-root"><div className="bc-gate" role="alert">
    <h1>BChat could not open this page</h1>
    <p>Try opening the page again.</p>
    <button className="bc-primary" onClick={reset}>Try again</button>
    <a href="/">Back to BChat</a>
  </div></main>;
}

