"use client";

import { useEffect, useState } from "react";
import { PageHeader } from "@/components/layout/page-header";
import { Tabs } from "@/components/app/fields";
import { Broadcasts } from "@/components/app/campaigns/broadcasts";
import { Drips } from "@/components/app/campaigns/drips";
import { useCurrentWorkspace } from "@/components/app/workspace-context";
import { waFetch } from "@/lib/whatsapp/client-fetch";

type Tab = "broadcasts" | "drips";

export default function CampaignsPage() {
  const { id: workspaceId } = useCurrentWorkspace();
  const [tab, setTab] = useState<Tab>("broadcasts");
  const [schedulerReady, setSchedulerReady] = useState<boolean | null>(null);

  useEffect(() => {
    const initial = new URLSearchParams(window.location.search).get("tab");
    const timer = setTimeout(() => {
      if (initial === "drips") setTab("drips");
    }, 0);
    if (workspaceId) {
      waFetch<{ scheduler?: { configured: boolean } }>(`/api/whatsapp/account?workspaceId=${workspaceId}`)
        .then((d) => setSchedulerReady(d.scheduler?.configured ?? null))
        .catch(() => undefined);
    }
    return () => clearTimeout(timer);
  }, [workspaceId]);

  return (
    <>
      <PageHeader
        title="Campaigns"
        description="Broadcast a template to many contacts, or send a series of messages over time."
        actions={
          <Tabs
            label="Campaign type"
            value={tab}
            onChange={setTab}
            options={[
              { value: "broadcasts", label: "Broadcasts" },
              { value: "drips", label: "Drip sequences" },
            ]}
          />
        }
      />
      {tab === "broadcasts" ? <Broadcasts schedulerReady={schedulerReady} /> : <Drips />}
    </>
  );
}
