import Link from 'next/link';
import type { Metadata } from 'next';
import LegalShell from '../../components/legal/LegalShell';
import LegalPrintButton from '../../components/legal/LegalPrintButton';
import styles from '../../components/legal/legal.module.css';

export const metadata: Metadata = { title: 'Your data in Bazaara Search', description: 'How searches, local history, images and files are handled in Bazaara Search.', robots: { index: false, follow: false } };

const sections = [
  { id: 'submitting-a-search', title: 'Submitting a search', text: 'Your query and supported options pass through the same-origin Search route to the configured gateway. The Bazaara public index is the primary source. Per-query logging and external fallback are off by default. A deployment can explicitly enable an external provider with valid credentials; the results then identify that provider. Deployment access logs and provider retention depend on their configuration. Suggestions can send the partial query to the owned index while you type; turn suggestions off in Settings or use private search to stop this.' },
  { id: 'browser-saved-history', title: 'Browser-saved history', text: 'Local history is off by default. If enabled, this browser stores at most 80 recent unique terms. Settings can export them, delete individual entries or a date range, and choose a retention period. Expired entries are removed when history is accessed. Disabling history stops future saving; it does not erase existing entries. Private search skips local history and suggestions, but is not an anonymity service and still sends a submitted query to the search gateway. Clearing browser history does not remove server, provider or BazID records.' },
  { id: 'private-owned-index', title: 'Your private owned index', text: 'Choosing Your private content searches only documents explicitly placed in your permitted private index. It requires BazID sign-in and a configured private Search connection. The server verifies your session and uses your account scope; the browser cannot select another owner. Queries use a private request body, stay out of shared links and local query history, and do not request public suggestions, overviews or external fallback. Switching back to a public source clears the private query. Private result previews are not automatically fetched from third-party image hosts. This connection does not search your mailbox, Cloud files or enterprise workspace unless their separate product connectors are implemented and authorized. Deployment logs must still be configured to exclude private request bodies, cookies and credentials.' },
  { id: 'visual-search-and-files', title: 'Visual search and local files', text: 'BazLens images are transmitted only when you explicitly request image analysis. The text attachment tool reads TXT, Markdown, CSV and JSON files locally; only the excerpt you choose to insert is sent when you submit your search. PDF and DOCX files are not supported by this tool.' },
  { id: 'voice-input-and-ai', title: 'Voice input and AI', text: 'Speech recognition requires browser support and microphone permission. Your browser or device may process audio through its speech provider; Bazaara does not record or store that microphone audio. You can review and edit the transcript before submitting it. Spoken answers use browser speech synthesis. Nova shows labelled source excerpts by default. If a generation model is configured, the query and retrieved public source passages can be sent to that model; the answer must include valid source citations. Private content is excluded from the public retrieval path.' },
  { id: 'result-reports', title: 'Reporting a result', text: 'Submitting a report sends the result URL, selected reason and optional notes to the owned Search service. Do not include passwords, payment details or other private information in the notes. The report store does not record your query, account or IP address. Its default retention is 30 days, configurable by the deployment; expired reports are purged when reporting or review runs. A reference confirms receipt, not a review outcome. Operators review reports separately, and reporting does not automatically remove a page.' },
  { id: 'region-preferences', title: 'Region preferences', text: 'Where a trusted deployment supplies a country code, Search can use it as an approximate network country. Otherwise it may fall back to the browser locale. Network region can be inaccurate and is not precise geolocation.' },
  { id: 'account-and-legal-documents', title: 'Account and legal documents', text: 'BazID manages supported Bazaara account features separately. This release does not claim to synchronize local Search history with BazID or implement account-wide provider data deletion. Deployment-approved privacy and terms documents must be reviewed before a public launch.' },
];

export default function SearchDataPage() {
  return <LegalShell active="data">
    <div className={styles.breadcrumb}><Link href="/policies">Legal Center</Link><span aria-hidden="true">/</span><span>Search data</span></div>
    <div className={styles.reader}>
      <aside className={styles.toc}><h2>ON THIS PAGE</h2><nav aria-label="Search data contents">{sections.map(section => <a key={section.id} href={`#${section.id}`}>{section.title}</a>)}</nav><details><summary>Contents · {sections.length} sections</summary><nav aria-label="Mobile search data contents">{sections.map(section => <a key={section.id} href={`#${section.id}`}>{section.title}</a>)}</nav></details></aside>
      <article className={styles.article}>
        <header className={styles.intro}><span className={styles.eyebrow}>Privacy &amp; your choices</span><h1>Your data in Bazaara Search</h1><p>What happens when you search, use visual input or choose to save history on this device.</p><div className={styles.actions}><LegalPrintButton /></div></header>
        <aside className={styles.notice}><p>This page describes the current Search preview. It is not a complete platform-wide Privacy Policy.</p></aside>
        {sections.map(section => <section key={section.id} id={section.id} className={styles.section}><h2>{section.title}</h2><p>{section.text}</p></section>)}
        <nav className={styles.nextPolicy} aria-label="Related policies"><Link href="/policies"><small>Legal Policy Suite</small>Browse all Bazaara policies →</Link></nav>
      </article>
    </div>
  </LegalShell>;
}
