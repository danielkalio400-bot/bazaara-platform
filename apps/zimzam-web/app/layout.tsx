import type {Metadata} from 'next';
import './globals.css';
export const metadata:Metadata={title:'ZimZam · Find your next moment',description:'Original videos and creators from the Bazaara ecosystem.'};
export default function Layout({children}:{children:React.ReactNode}){return <html lang="en"><body data-product-release="bazaara-unified-v17">{children}</body></html>}
