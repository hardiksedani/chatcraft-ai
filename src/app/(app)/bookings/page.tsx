"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { CalendarCheck2, CalendarDays, Clock, Plus, Trash2 } from "lucide-react";
import { PageHeader } from "@/components/layout/page-header";
import { Panel, Select, Switch, Tabs } from "@/components/app/fields";
import { useCurrentWorkspace } from "@/components/app/workspace-context";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { avatarTone, nameInitials } from "@/lib/avatar";
import { cn, parseListInput } from "@/lib/utils";
import { waFetch } from "@/lib/whatsapp/client-fetch";
import type { WaBooking, WaBookingSettings, WaContact, WaService, WaTemplate, Weekday } from "@/lib/whatsapp/types";

type BookingRow = WaBooking & { contact: Pick<WaContact, "id" | "name" | "phone"> | null };
type Slot = { startsAt: string; endsAt: string; label: string };
type Tab = "calendar" | "services" | "settings";

const WEEK: { id: Weekday; label: string }[] = [
  { id: "mon", label: "Monday" },
  { id: "tue", label: "Tuesday" },
  { id: "wed", label: "Wednesday" },
  { id: "thu", label: "Thursday" },
  { id: "fri", label: "Friday" },
  { id: "sat", label: "Saturday" },
  { id: "sun", label: "Sunday" },
];
const STATUS: Record<WaBooking["status"], { label: string; variant: "success" | "secondary" | "coral" | "sky" }> = {
  confirmed: { label: "Confirmed", variant: "sky" },
  completed: { label: "Done", variant: "success" },
  cancelled: { label: "Cancelled", variant: "secondary" },
  no_show: { label: "No-show", variant: "coral" },
};

function dayKey(iso: string, tz: string) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(iso));
}
function dayTitle(day: string) {
  const [y, m, d] = day.split("-").map(Number);
  return new Intl.DateTimeFormat("en-IN", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" }).format(new Date(Date.UTC(y, m - 1, d)));
}
function time(iso: string, tz: string) {
  return new Intl.DateTimeFormat("en-IN", { hour: "numeric", minute: "2-digit", hour12: true, timeZone: tz }).format(new Date(iso));
}

export default function BookingsPage() {
  const { id: workspaceId, role } = useCurrentWorkspace();
  const isAdmin = role !== "agent";
  const [tab, setTab] = useState<Tab>("calendar");
  const [bookings, setBookings] = useState<BookingRow[] | null>(null);
  const [services, setServices] = useState<WaService[]>([]);
  const [settings, setSettings] = useState<WaBookingSettings | null>(null);
  const [contacts, setContacts] = useState<WaContact[]>([]);
  const [templates, setTemplates] = useState<WaTemplate[]>([]);
  const [draft, setDraft] = useState({ contactId: "", serviceId: "", day: "", startsAt: "", notify: true });
  const [slots, setSlots] = useState<Record<string, Slot[]>>({});
  const [now, setNow] = useState(0);
  const [svc, setSvc] = useState({ name: "", duration_minutes: 30, price: "" });

  const tz = settings?.timezone ?? "Asia/Kolkata";

  const load = useCallback(async () => {
    if (!workspaceId) return;
    try {
      const [b, s, st] = await Promise.all([
        waFetch<{ bookings: BookingRow[] }>(`/api/whatsapp/bookings?workspaceId=${workspaceId}`),
        waFetch<{ services: WaService[] }>(`/api/whatsapp/services?workspaceId=${workspaceId}`),
        waFetch<{ settings: WaBookingSettings }>(`/api/whatsapp/bookings/settings?workspaceId=${workspaceId}`),
      ]);
      setBookings(b.bookings);
      setNow(Date.now());
      setServices(s.services);
      setSettings(st.settings);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not load bookings");
    }
  }, [workspaceId]);

  useEffect(() => {
    const t = setTimeout(() => void load(), 0);
    if (workspaceId) {
      waFetch<{ contacts: WaContact[] }>(`/api/whatsapp/contacts?workspaceId=${workspaceId}`).then((d) => setContacts(d.contacts)).catch(() => undefined);
      waFetch<{ templates: WaTemplate[] }>(`/api/whatsapp/templates?workspaceId=${workspaceId}&status=approved`).then((d) => setTemplates(d.templates)).catch(() => undefined);
    }
    return () => clearTimeout(t);
  }, [load, workspaceId]);

  // Free times for the manual booking form.
  useEffect(() => {
    if (!workspaceId || !draft.serviceId) return;
    waFetch<{ days: Record<string, Slot[]> }>(`/api/whatsapp/bookings/slots?workspaceId=${workspaceId}&serviceId=${draft.serviceId}`)
      .then((d) => setSlots(d.days))
      .catch(() => setSlots({}));
  }, [workspaceId, draft.serviceId, bookings]);

  const byDay = useMemo(() => {
    const map = new Map<string, BookingRow[]>();
    for (const b of bookings ?? []) {
      const k = dayKey(b.starts_at, tz);
      map.set(k, [...(map.get(k) ?? []), b]);
    }
    return map;
  }, [bookings, tz]);

  const upcoming = (bookings ?? []).filter((b) => b.status === "confirmed" && new Date(b.starts_at).getTime() > now);

  async function book(e: React.FormEvent) {
    e.preventDefault();
    try {
      await waFetch("/api/whatsapp/bookings", {
        method: "POST",
        body: JSON.stringify({ workspaceId, contactId: draft.contactId, serviceId: draft.serviceId, startsAt: draft.startsAt, notify: draft.notify }),
      });
      toast.success("Booked");
      setDraft({ ...draft, startsAt: "" });
      void load();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not book");
    }
  }

  async function setStatus(b: BookingRow, status: WaBooking["status"]) {
    if (status === "cancelled" && !window.confirm("Cancel this booking? The customer is told on WhatsApp if their chat window is open.")) return;
    try {
      await waFetch(`/api/whatsapp/bookings/${b.id}`, { method: "PATCH", body: JSON.stringify({ workspaceId, status, notify: true }) });
      void load();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not update");
    }
  }

  async function addService(e: React.FormEvent) {
    e.preventDefault();
    try {
      await waFetch("/api/whatsapp/services", {
        method: "POST",
        body: JSON.stringify({ workspaceId, name: svc.name, duration_minutes: svc.duration_minutes, price: svc.price === "" ? null : Number(svc.price) }),
      });
      setSvc({ name: "", duration_minutes: 30, price: "" });
      void load();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not add the service");
    }
  }

  async function patchService(s: WaService, patch: Partial<WaService>) {
    try {
      await waFetch(`/api/whatsapp/services/${s.id}`, { method: "PATCH", body: JSON.stringify({ workspaceId, ...patch }) });
      void load();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not update");
    }
  }

  async function deleteService(s: WaService) {
    if (!window.confirm(`Delete "${s.name}"? Past bookings keep its name.`)) return;
    try {
      await waFetch(`/api/whatsapp/services/${s.id}?workspaceId=${workspaceId}`, { method: "DELETE" });
      void load();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not delete");
    }
  }

  async function saveSettings(patch: Partial<WaBookingSettings>) {
    if (!settings) return;
    const next = { ...settings, ...patch };
    setSettings(next);
    try {
      const d = await waFetch<{ settings: WaBookingSettings }>("/api/whatsapp/bookings/settings", {
        method: "PUT",
        body: JSON.stringify({ workspaceId, ...patch }),
      });
      setSettings(d.settings);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not save");
      void load();
    }
  }

  return (
    <>
      <PageHeader
        title="Bookings"
        description="Customers book appointments in WhatsApp by sending a keyword like “book”. Reminders go out before each visit."
        actions={
          <Tabs
            label="Bookings sections"
            value={tab}
            onChange={setTab}
            options={[
              { value: "calendar", label: "Calendar", count: upcoming.length },
              { value: "services", label: "Services" },
              { value: "settings", label: "Hours & settings" },
            ]}
          />
        }
      />

      {settings && !settings.enabled && (
        <div className="mb-[18px] flex flex-wrap items-center gap-3 rounded-2xl border border-sun/40 bg-sun-soft px-4 py-3 text-sm text-sun-text">
          Booking over WhatsApp is off. Add a service, check your hours, then turn it on.
          {isAdmin && (
            <Button size="sm" variant="outline" className="ml-auto" onClick={() => void saveSettings({ enabled: true })} disabled={!services.some((s) => s.active)}>
              Turn on
            </Button>
          )}
        </div>
      )}

      {tab === "calendar" && (
        <div className="grid gap-[18px] xl:grid-cols-[minmax(0,1fr)_360px]">
          <Panel title="Next two weeks">
            {bookings === null ? (
              <p className="py-6 text-sm text-subtle">Loading…</p>
            ) : byDay.size === 0 ? (
              <div className="flex flex-col items-center gap-3 py-10 text-center">
                <span className="cc-sphere cc-sphere-mint flex h-14 w-14 items-center justify-center" aria-hidden>
                  <CalendarDays className="h-6 w-6 text-white" />
                </span>
                <p className="font-semibold text-ink">No bookings yet</p>
                <p className="max-w-sm text-sm text-subtle">When customers book in WhatsApp, their appointments show up here.</p>
              </div>
            ) : (
              <div className="space-y-5">
                {[...byDay.entries()].map(([day, list]) => (
                  <section key={day}>
                    <h3 className="mb-2 text-xs font-bold uppercase tracking-wide text-violet">{dayTitle(day)}</h3>
                    <ul className="space-y-2">
                      {list.map((b) => (
                        <li key={b.id} className={cn("flex flex-wrap items-center gap-3 rounded-2xl border border-line p-3", b.status === "cancelled" && "opacity-60")}>
                          <div className="w-[84px] flex-none">
                            <p className="font-display text-base font-extrabold text-ink">{time(b.starts_at, tz)}</p>
                            <p className="text-xs text-subtle">to {time(b.ends_at, tz)}</p>
                          </div>
                          <span className={cn("flex h-9 w-9 flex-none items-center justify-center rounded-full text-xs font-bold", avatarTone(b.contact_id))}>
                            {nameInitials(b.contact?.name, b.contact?.phone)}
                          </span>
                          <div className="min-w-0 flex-1">
                            <p className="truncate font-semibold text-ink">{b.contact?.name || `+${b.contact?.phone ?? ""}`}</p>
                            <p className="truncate text-[13px] text-subtle">
                              {b.service_name}
                              {b.source === "whatsapp" ? " · booked on WhatsApp" : " · added by the team"}
                            </p>
                          </div>
                          <Badge variant={STATUS[b.status].variant}>{STATUS[b.status].label}</Badge>
                          {b.status === "confirmed" && (
                            <Select aria-label="Change booking" className="h-9 w-auto" value="" onChange={(e) => e.target.value && void setStatus(b, e.target.value as WaBooking["status"])}>
                              <option value="">Update…</option>
                              <option value="completed">Mark done</option>
                              <option value="no_show">No-show</option>
                              <option value="cancelled">Cancel</option>
                            </Select>
                          )}
                        </li>
                      ))}
                    </ul>
                  </section>
                ))}
              </div>
            )}
          </Panel>

          <Panel title={<span className="flex items-center gap-2"><CalendarCheck2 className="h-5 w-5 text-violet" /> Book someone in</span>} className="h-fit">
            <form onSubmit={book} className="space-y-3">
              <Select aria-label="Customer" required value={draft.contactId} onChange={(e) => setDraft({ ...draft, contactId: e.target.value })}>
                <option value="">Pick a customer</option>
                {contacts.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name ? `${c.name} (+${c.phone})` : `+${c.phone}`}
                  </option>
                ))}
              </Select>
              <Select aria-label="Service" required value={draft.serviceId} onChange={(e) => setDraft({ ...draft, serviceId: e.target.value, day: "", startsAt: "" })}>
                <option value="">Pick a service</option>
                {services.filter((s) => s.active).map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name} · {s.duration_minutes} min
                  </option>
                ))}
              </Select>
              {draft.serviceId && (
                <Select aria-label="Day" required value={draft.day} onChange={(e) => setDraft({ ...draft, day: e.target.value, startsAt: "" })}>
                  <option value="">{Object.keys(slots).length ? "Pick a day" : "No free days in range"}</option>
                  {Object.keys(slots).map((d) => (
                    <option key={d} value={d}>
                      {dayTitle(d)}
                    </option>
                  ))}
                </Select>
              )}
              {draft.day && (
                <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Time">
                  {(slots[draft.day] ?? []).map((s) => (
                    <button
                      key={s.startsAt}
                      type="button"
                      role="radio"
                      aria-checked={draft.startsAt === s.startsAt}
                      onClick={() => setDraft({ ...draft, startsAt: s.startsAt })}
                      className={cn(
                        "rounded-xl border px-3 py-1.5 text-[13px] font-semibold",
                        draft.startsAt === s.startsAt ? "border-violet bg-violet text-white" : "border-line bg-white text-body hover:bg-violet-wash",
                      )}
                    >
                      {s.label}
                    </button>
                  ))}
                </div>
              )}
              <label className="flex items-center gap-2 text-[13px] text-body">
                <input type="checkbox" checked={draft.notify} onChange={(e) => setDraft({ ...draft, notify: e.target.checked })} />
                Send a confirmation on WhatsApp (inside the 24-hour window)
              </label>
              <Button type="submit" className="w-full" disabled={!draft.startsAt}>
                Book
              </Button>
            </form>
          </Panel>
        </div>
      )}

      {tab === "services" && (
        <div className="grid gap-[18px] xl:grid-cols-[minmax(0,1fr)_360px]">
          <Panel title="Services" description="What customers can book. Each one sets how long the appointment takes.">
            {services.length === 0 ? (
              <p className="py-6 text-sm text-subtle">No services yet. Add your first one on the right.</p>
            ) : (
              <ul className="divide-y divide-line">
                {services.map((s) => (
                  <li key={s.id} className="flex flex-wrap items-center gap-3 py-3">
                    <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-violet-soft text-violet-dark">
                      <Clock className="h-5 w-5" aria-hidden />
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="font-semibold text-ink">{s.name}</p>
                      <p className="text-[13px] text-subtle">
                        {s.duration_minutes} minutes{s.price !== null ? ` · ₹${Number(s.price).toLocaleString("en-IN")}` : ""}
                      </p>
                    </div>
                    {isAdmin && (
                      <>
                        <Switch checked={s.active} onChange={(v) => void patchService(s, { active: v })} label={s.active ? "Bookable" : "Hidden"} />
                        <Button variant="ghost" size="icon" aria-label={`Delete ${s.name}`} onClick={() => void deleteService(s)}>
                          <Trash2 />
                        </Button>
                      </>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </Panel>
          {isAdmin && (
            <Panel title={<span className="flex items-center gap-2"><Plus className="h-5 w-5 text-violet" /> New service</span>} className="h-fit">
              <form onSubmit={addService} className="space-y-3">
                <div className="space-y-1.5">
                  <Label htmlFor="s-name">Name</Label>
                  <Input id="s-name" required value={svc.name} onChange={(e) => setSvc({ ...svc, name: e.target.value })} placeholder="Cake tasting" />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <Label htmlFor="s-len">Minutes</Label>
                    <Input id="s-len" type="number" min={5} max={720} value={svc.duration_minutes} onChange={(e) => setSvc({ ...svc, duration_minutes: Number(e.target.value) })} />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="s-price">Price (₹, optional)</Label>
                    <Input id="s-price" type="number" min={0} value={svc.price} onChange={(e) => setSvc({ ...svc, price: e.target.value })} />
                  </div>
                </div>
                <Button type="submit" className="w-full">Add service</Button>
              </form>
            </Panel>
          )}
        </div>
      )}

      {tab === "settings" && settings && (
        <div className="grid gap-[18px] xl:grid-cols-2">
          <Panel title="Opening hours" description={`Times are in ${settings.timezone}.`}>
            <ul className="space-y-2">
              {WEEK.map((d) => {
                const win = settings.hours[d.id]?.[0];
                return (
                  <li key={d.id} className="flex flex-wrap items-center gap-3">
                    <span className="w-24 text-sm font-semibold text-ink">{d.label}</span>
                    <Switch
                      checked={!!win}
                      disabled={!isAdmin}
                      label={win ? "Open" : "Closed"}
                      onChange={(open) => void saveSettings({ hours: { ...settings.hours, [d.id]: open ? [["10:00", "18:00"]] : [] } })}
                    />
                    {win && (
                      <div className="flex items-center gap-2">
                        <Input
                          type="time"
                          aria-label={`${d.label} opens`}
                          className="h-9 w-[120px]"
                          disabled={!isAdmin}
                          defaultValue={win[0]}
                          onBlur={(e) => void saveSettings({ hours: { ...settings.hours, [d.id]: [[e.target.value, win[1]]] } })}
                        />
                        <span className="text-subtle">to</span>
                        <Input
                          type="time"
                          aria-label={`${d.label} closes`}
                          className="h-9 w-[120px]"
                          disabled={!isAdmin}
                          defaultValue={win[1]}
                          onBlur={(e) => void saveSettings({ hours: { ...settings.hours, [d.id]: [[win[0], e.target.value]] } })}
                        />
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          </Panel>
          <Panel title="Booking rules">
            <div className="space-y-4">
              <Switch checked={settings.enabled} disabled={!isAdmin} onChange={(v) => void saveSettings({ enabled: v })} label={settings.enabled ? "Booking over WhatsApp is on" : "Booking over WhatsApp is off"} />
              <div className="grid gap-3 sm:grid-cols-2">
                {(
                  [
                    ["slot_minutes", "Slot every (minutes)"],
                    ["lead_minutes", "Earliest booking (minutes from now)"],
                    ["days_ahead", "Days customers can book ahead"],
                    ["reminder_minutes", "Reminder (minutes before)"],
                  ] as const
                ).map(([key, label]) => (
                  <div key={key} className="space-y-1.5">
                    <Label htmlFor={`b-${key}`}>{label}</Label>
                    <Input
                      id={`b-${key}`}
                      type="number"
                      disabled={!isAdmin}
                      defaultValue={settings[key]}
                      onBlur={(e) => void saveSettings({ [key]: Number(e.target.value) } as Partial<WaBookingSettings>)}
                    />
                  </div>
                ))}
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="b-kw">Keywords that start a booking</Label>
                <Input id="b-kw" disabled={!isAdmin} defaultValue={settings.keywords.join(", ")} onBlur={(e) => void saveSettings({ keywords: parseListInput(e.target.value) })} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="b-tz">Time zone</Label>
                <Input id="b-tz" disabled={!isAdmin} defaultValue={settings.timezone} onBlur={(e) => void saveSettings({ timezone: e.target.value.trim() })} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="b-tpl">Reminder template (for chats older than 24 hours)</Label>
                <Select id="b-tpl" disabled={!isAdmin} value={settings.reminder_template ?? ""} onChange={(e) => void saveSettings({ reminder_template: e.target.value || null })}>
                  <option value="">None: only remind inside the 24-hour window</option>
                  {templates.map((t) => (
                    <option key={t.id} value={t.name}>
                      {t.name}
                    </option>
                  ))}
                </Select>
                <p className="text-xs text-subtle">Its variables are filled in order: first name, service, date, time.</p>
              </div>
            </div>
          </Panel>
        </div>
      )}
    </>
  );
}
