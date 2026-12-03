import Link from 'next/link';
import Image from 'next/image';
import type { Metadata } from 'next';
import styles from './about.module.css';

export const metadata: Metadata = { title: 'About Bazaara', description: 'Get to know Bazaara: search, visual discovery and connected tools for a world of possibilities.' };

const products = [
  { number: '01', name: 'Bazaara Search', text: 'A starting point for questions, ideas and discovery. Explore the web, find images and follow information back to its original source.', action: 'Explore Search', href: '/', image: '/about/search.png', alt: 'Bazaara Search homepage with its central search bar and discovery shortcuts' },
  { number: '02', name: 'BazLens', text: 'Discovery can start with what you see. Bring an image into Search to explore it, recognize text or look for related information.', action: 'Open BazLens', href: '/?tool=lens', image: '/about/lens.png', alt: 'BazLens image search window with image upload and image link controls' },
  { number: '03', name: 'Bazaara apps', text: 'Find your next destination across the Bazaara ecosystem, from communication and shared work to everyday services.', action: 'Explore the apps', href: '/?tool=apps', image: '/about/apps.png', alt: 'Bazaara app launcher showing its connected apps' },
];

export default function AboutPage() {
  return <div className={styles.page} data-about-release="bazaara-about-v15">
    <a className={styles.skip} href="#about-main">Skip to content</a>
    <header className={styles.header}>
      <Link href="/" className={styles.brand} aria-label="Bazaara Search">Bazaara<span>.</span></Link>
      <nav aria-label="About Bazaara"><Link href="/about" aria-current="page">About</Link><a href="#products">Products</a><a href="#approach">Our approach</a><a href="#choices">Your choices</a></nav>
      <Link href="/" className={styles.searchLink}>Go to Search <span aria-hidden="true">↗</span></Link>
    </header>
    <main id="about-main">
      <section className={styles.introduction} aria-labelledby="about-title">
        <p className={styles.eyebrow}>A world of possibilities.</p><h1 id="about-title">About <span>Bazaara.</span></h1>
        <p className={styles.mission}>Our aim is to make everyday discovery simpler.</p>
        <p className={styles.lead}>Bazaara brings search and connected tools into one place, helping you find information, explore ideas and take your next step.</p>
        <Link className={styles.textLink} href="/">Start exploring <span aria-hidden="true">→</span></Link>
      </section>
      <section id="products" className={styles.products} aria-labelledby="products-title">
        <div className={styles.sectionHeading}><p className={styles.eyebrow}>Our products</p><h2 id="products-title">A little curiosity.<br />A new possibility.</h2><p>Different ways to discover, connected by Bazaara.</p></div>
        <div>{products.map(product => <article className={styles.product} key={product.number}><span className={styles.number}>{product.number}</span><div className={styles.productCopy}><h3>{product.name}</h3><p>{product.text}</p><Link className={styles.textLink} href={product.href}>{product.action} <span aria-hidden="true">↗</span></Link></div><Image className={styles.productImage} src={product.image} alt={product.alt} width={640} height={420} sizes="(max-width: 640px) 120px, (max-width: 900px) 180px, 260px" unoptimized /></article>)}</div>
      </section>
      <section id="approach" className={styles.approach} aria-labelledby="approach-title"><div className={styles.sectionHeading}><p className={styles.eyebrow}>Our approach</p><h2 id="approach-title">Thoughtful tools.<br />Everyday possibilities.</h2></div><div className={styles.principles}>
        <article><span className={styles.principleLine} /><h3>Useful by design</h3><p>A familiar starting point, clear information and space to follow your curiosity.</p></article>
        <article><span className={styles.principleLine} /><h3>Connected by choice</h3><p>Move between Search and Bazaara apps when you are ready to take the next step.</p></article>
        <article><span className={styles.principleLine} /><h3>Clarity comes first</h3><p>Original sources, understandable policies and information about how your data is handled.</p></article>
      </div></section>
      <section id="choices" className={styles.choices} aria-labelledby="choices-title"><div><p className={styles.eyebrow}>Your choices</p><h2 id="choices-title">Know more.<br />Choose with confidence.</h2><p>Learn how Search handles queries, images, local files and browser-saved history. Read the terms and standards behind the Bazaara ecosystem.</p></div><nav aria-label="Data and policies"><Link href="/search-data"><span>Privacy &amp; Search data</span><span aria-hidden="true">↗</span></Link><Link href="/policies"><span>Bazaara Legal Center</span><span aria-hidden="true">↗</span></Link></nav></section>
    </main>
    <footer className={styles.footer}><div className={styles.footerTop}><Link href="/" className={styles.brand}>Bazaara<span>.</span></Link><p>A world of possibilities.</p></div><div className={styles.footerColumns}><div><h2>Explore</h2><Link href="/">Search</Link><Link href="/?tool=lens">BazLens</Link><Link href="/?tool=apps">Bazaara apps</Link></div><div><h2>About Bazaara</h2><a href="#about-title">Our purpose</a><a href="#products">Our products</a><a href="#approach">Our approach</a></div><div><h2>Your information</h2><Link href="/search-data">Search data</Link><Link href="/policies">Policies</Link><a href="/legal/Bazaara-Legal-Policy-Suite.pdf" download>Download policy suite</a></div></div><div className={styles.footerBottom}><span>About Bazaara</span><Link href="/">Back to Search <span aria-hidden="true">↑</span></Link></div></footer>
  </div>;
}
