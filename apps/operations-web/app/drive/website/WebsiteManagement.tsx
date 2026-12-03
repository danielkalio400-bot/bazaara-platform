"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { driveReleaseTargets, driveWebsiteSections, isDriveReleaseSection, type DriveWebsiteContent, type DriveWebsiteMarket, type DriveWebsiteSection } from "@bazaara/contracts";
import { createApiClient } from "../../../lib/operations-api";
import styles from "./website.module.css";

const api = createApiClient({ baseUrl: "http://operations.invalid" });
const endpoint = "/v1/admin/drive/website";
type Revision = { id: string; content: DriveWebsiteContent; createdAt: string; approvedAt: string | null; mine: boolean; reason: string; restoredFromId: string | null };
type History = { currentId: string | null; canPublish: boolean; revisions: Revision[] };
const initial: DriveWebsiteContent = { title: "", body: "", links: [] };
const message = (error: unknown) => error instanceof Error ? error.message : "Could not complete the request.";

export function WebsiteManagement() {
  const [market, setMarket] = useState<DriveWebsiteMarket>("NG");
  const [section, setSection] = useState<DriveWebsiteSection>("home");
  return <section aria-label="Website management">
    <div className={styles.filters}>
      <label>Market <select value={market} onChange={e => setMarket(e.target.value === "GH" ? "GH" : "NG")}>
        <option value="NG">Nigeria</option><option value="GH">Ghana</option>
      </select></label>
      <label>Section <select value={section} onChange={e => setSection(e.target.value as DriveWebsiteSection)}>
        {Object.entries(driveWebsiteSections).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
      </select></label>
    </div>
    <Editor key={market + ":" + section} market={market} section={section} />
  </section>;
}

function Editor({ market, section }: { market: DriveWebsiteMarket; section: DriveWebsiteSection }) {
  const [history, setHistory] = useState<History | null>(null);
  const [content, setContent] = useState(initial);
  const [reason, setReason] = useState("");
  const [reviewReason, setReviewReason] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [refresh, setRefresh] = useState(0);
  const target = isDriveReleaseSection(section) ? driveReleaseTargets[section] : null;
  const release = content.release ?? { version: "", releaseDate: "", storeUrl: "" };
  const achievement = section === "achievements";
  const allowLinks = !target && section !== "downloads" && section !== "seo";
  const write = useRef<{ request: string; key: string } | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    void api.get<History>(endpoint, { query: { market, section }, signal: controller.signal, maxRetries: 0 })
      .then(result => { if (!controller.signal.aborted) setHistory(result); })
      .catch(error => {
        if (controller.signal.aborted) return;
        setHistory(null);
        setError(message(error));
      });
    return () => controller.abort();
  }, [market, section, refresh]);

  async function save(url: string, data: unknown, success: string) {
    if (busy) return;
    const request = url + JSON.stringify(data);
    if (write.current?.request !== request) write.current = { request, key: crypto.randomUUID() };
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await api.post(url, data, { idempotencyKey: write.current.key, maxRetries: 0 });
      write.current = null;
      setNotice(success);
      setRefresh(previous => previous + 1);
    } catch (error) { setError(message(error)); }
    finally { setBusy(false); }
  }

  function saveDraft(event: FormEvent) {
    event.preventDefault();
    const { verifiedAt: _verifiedAt, ...releaseDraft } = release;
    void save(endpoint, { market, section, content: { ...content, links: allowLinks ? content.links : [], release: target ? releaseDraft : undefined }, reason }, "Draft saved for review.");
  }

  async function checkListing(revisionId: string) {
    if (busy) return;
    setBusy(true);
    setNotice("");
    setError("");
    try {
      const result = await api.get<{ verifiedAt: string }>(endpoint + "/" + revisionId + "/check", { maxRetries: 0 });
      setNotice("Storefront listing confirmed at " + new Date(result.verifiedAt).toLocaleString() + ".");
    } catch (error) { setError(message(error)); }
    finally { setBusy(false); }
  }

  return <>
    {error && <p role="alert" className="ops-v31-alert">{error}</p>}
    {notice && <p role="status">{notice}</p>}
    <button type="button" onClick={() => { setError(""); setRefresh(value => value + 1); }}>Refresh history</button>
    {!history && !error && <p role="status" className="console-loading">Loading content history…</p>}
    {history && <div className={styles.panels}>
      <section className="ops-panel">
        <h2>New draft</h2>
        <form onSubmit={saveDraft} className={styles.editor}>
          <label>Title<input required maxLength={120} value={content.title} onChange={e => setContent({ ...content, title: e.target.value })} /></label>
          <label>{section === "seo" ? "Search description" : "Text"}<textarea required rows={section === "seo" ? 3 : 8} maxLength={section === "seo" ? 160 : 12000} value={content.body} onChange={e => setContent({ ...content, body: e.target.value })} /></label>
          {target && <fieldset><legend>Public store release · {target.identifier}</legend>
            <label>Version<input required placeholder="2.6.0" value={release.version} onChange={e => setContent({ ...content, release: { ...release, version: e.target.value } })} /></label>
            <label>Release date<input type="date" required value={release.releaseDate} onChange={e => setContent({ ...content, release: { ...release, releaseDate: e.target.value } })} /></label>
            <label>Official store address<input type="url" required maxLength={500} value={release.storeUrl} onChange={e => setContent({ ...content, release: { ...release, storeUrl: e.target.value } })} /></label>
          </fieldset>}
          {achievement && <label>Milestone date<input type="date" required value={content.achievementDate ?? ""} onChange={e => setContent({ ...content, achievementDate: e.target.value })} /></label>}
          {(target || achievement) && <label>Evidence reference (reviewers only)<input type="url" required maxLength={500} value={content.evidence ?? ""} onChange={e => setContent({ ...content, evidence: e.target.value })} /></label>}
          {allowLinks && content.links.map((link, index) => <fieldset key={index}>
            <legend>Link {index + 1}</legend>
            <label>Label<input required maxLength={80} value={link.label} onChange={e => setContent({ ...content, links: content.links.map((item, i) => i === index ? { ...item, label: e.target.value } : item) })} /></label>
            <label>Address<input required maxLength={500} value={link.href} onChange={e => setContent({ ...content, links: content.links.map((item, i) => i === index ? { ...item, href: e.target.value } : item) })} /></label>
            <button type="button" onClick={() => setContent({ ...content, links: content.links.filter((_, i) => i !== index) })}>Remove link</button>
          </fieldset>)}
          {allowLinks && <button type="button" disabled={content.links.length >= 8} onClick={() => setContent({ ...content, links: [...content.links, { label: "", href: "" }] })}>Add link</button>}
          <label>Reason<input required minLength={10} maxLength={500} value={reason} onChange={e => setReason(e.target.value)} /></label>
          {content.title && content.body && <details><summary>Preview draft</summary><Preview content={content} /></details>}
          <button type="submit" aria-busy={busy} disabled={busy}>Save draft</button>
        </form>
      </section>
      <section className="ops-panel">
        <h2>Version history</h2>
        {history.canPublish && <label className={styles.editor}>Decision reason<input minLength={10} maxLength={500} value={reviewReason} onChange={e => setReviewReason(e.target.value)} /></label>}
        {!history.revisions.length && <p>No revisions for this section.</p>}
        {history.revisions.map(row => <details key={row.id} className={styles.revision}>
          <summary>{row.content.title} · {row.id === history.currentId ? "Published" : row.approvedAt ? "Previously published" : "Draft"}</summary>
          <p>{new Date(row.createdAt).toLocaleString()} · {row.reason}</p>
          <Preview content={row.content} />
          <button type="button" onClick={() => setContent(row.content)}>Copy to a new draft</button>
          {target && row.content.release && <button type="button" aria-busy={busy} disabled={busy} onClick={() => void checkListing(row.id)}>Check storefront listing</button>}
          {history.canPublish && row.id !== history.currentId && (!row.mine || row.approvedAt) && (
            <button type="button" disabled={busy || reviewReason.trim().length < 10} onClick={() => void save(
              endpoint + "/" + row.id + "/decision",
              { action: row.approvedAt ? "RESTORE" : "PUBLISH", expectedCurrentId: history.currentId, reason: reviewReason },
              row.approvedAt ? "Previous version restored." : "Draft published.",
            )}>{row.approvedAt ? "Restore this version" : "Approve and publish"}</button>
          )}
        </details>)}
      </section>
    </div>}
  </>;
}

function Preview({ content }: { content: DriveWebsiteContent }) {
  return <div className={styles.preview}><h3>{content.title}</h3><p>{content.body}</p>
    {content.release && <p>Version {content.release.version} · {content.release.releaseDate}<br />{content.release.storeUrl}</p>}
    {content.achievementDate && <p>Milestone date: {content.achievementDate}</p>}
    {content.evidence && <p>Private evidence reference: {content.evidence}</p>}
    {content.links.length > 0 && <ul>{content.links.map((link, i) => <li key={i}>{link.label} · {link.href}</li>)}</ul>}
  </div>;
}
