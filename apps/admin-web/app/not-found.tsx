import Link from 'next/link';

export default function NotFound() {
  return <main className="admin-route-status">
    <h1>Admin page not found</h1>
    <p>Check the address or return to your workspace.</p>
    <Link className="button" href="/">Back to overview</Link>
  </main>;
}
