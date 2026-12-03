import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';
export default function NotFound(){return <section className="not-found container"><span>404 / WRONG TURN</span><h1>Looks like this road ends here.</h1><p>The page you're looking for couldn't be found.</p><Link href="/" className="btn btn-dark"><ArrowLeft size={18}/> Back to Drive</Link></section>}
