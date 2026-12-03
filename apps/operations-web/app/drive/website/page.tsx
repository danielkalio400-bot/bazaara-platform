"use client";

import { OpsShell } from "../../components/OpsShell";
import { WebsiteManagement } from "./WebsiteManagement";

export default function DriveWebsite() {
  return <OpsShell active="/drive"><main className="ops-reset-main">
    <a href="/drive?section=website">Back to Drive Operations</a>
    <h1>Drive website content</h1>
    <WebsiteManagement />
  </main></OpsShell>;
}

