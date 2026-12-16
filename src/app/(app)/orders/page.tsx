"use client";

import { useCallback, useEffect, useState } from "react";
import { PageHeader } from "@/components/layout/page-header";
import { Tabs } from "@/components/app/fields";
import { Orders } from "@/components/app/commerce/orders";
import { Payments } from "@/components/app/commerce/payments";
import { Products } from "@/components/app/commerce/products";
import { useCurrentWorkspace } from "@/components/app/workspace-context";
import { waFetch } from "@/lib/whatsapp/client-fetch";

type Tab = "orders" | "products" | "payments";

export default function OrdersPage() {
  const { id: workspaceId } = useCurrentWorkspace();
  const [tab, setTab] = useState<Tab>("orders");
  const [razorpay, setRazorpay] = useState<boolean | null>(null);
  const onConnected = useCallback((v: boolean) => setRazorpay(v), []);

  useEffect(() => {
    const initial = new URLSearchParams(window.location.search).get("tab");
    const t = setTimeout(() => {
      if (initial === "products" || initial === "payments") setTab(initial);
    }, 0);
    if (workspaceId) {
      waFetch<{ razorpay: { connected: boolean } }>(`/api/whatsapp/payments?workspaceId=${workspaceId}`)
        .then((d) => setRazorpay(d.razorpay.connected))
        .catch(() => undefined);
    }
    return () => clearTimeout(t);
  }, [workspaceId]);

  return (
    <>
      <PageHeader
        title="Orders"
        description="Take orders from chats, send Razorpay payment links on WhatsApp, and keep customers posted."
        actions={
          <Tabs
            label="Orders sections"
            value={tab}
            onChange={setTab}
            options={[
              { value: "orders", label: "Orders" },
              { value: "products", label: "Products" },
              { value: "payments", label: "Payments" },
            ]}
          />
        }
      />
      {tab === "orders" && <Orders razorpayReady={razorpay} />}
      {tab === "products" && <Products />}
      {tab === "payments" && <Payments onConnected={onConnected} />}
    </>
  );
}
