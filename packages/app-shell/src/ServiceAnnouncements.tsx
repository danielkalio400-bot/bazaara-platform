"use client";

import type {LaunchApp} from "../../contracts/src/ecosystem";
import {usePublishedContent} from "./content";

export default function ServiceAnnouncements({app}:{app:LaunchApp}) {
  const notices = usePublishedContent(app)?.announcements ?? [];
  if (!notices.length) return null;
  return <aside className="bazaara-service-notices" aria-label="Service updates">
    {notices.filter(item=>!item.expiresAt || Date.parse(item.expiresAt)>Date.now()).slice(0,3).map(item=><section key={item.id}>
      <strong>{item.title}</strong><p>{item.message}</p>
    </section>)}
  </aside>;
}
