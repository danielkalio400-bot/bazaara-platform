import type {Metadata} from 'next';
import './globals.css';
export const metadata:Metadata={title:'Bicord · Your people, your place',description:'Bazaara communities, conversations and shared interests.'};
export default function Layout({children}:{children:React.ReactNode}){return <html lang="en"><body data-product-release="bazaara-unified-v17">{children}</body></html>}
