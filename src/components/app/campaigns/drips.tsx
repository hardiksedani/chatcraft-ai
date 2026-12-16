"use client";

import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { Clock, MessageSquareText, Pencil, Plus, Trash2, Workflow } from "lucide-react";
import { useCurrentWorkspace } from "@/components/app/workspace-context";
import { Panel, Select, Switch } from "@/components/app/fields";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { parseListInput } from "@/lib/utils";
import { waFetch } from "@/lib/whatsapp/client-fetch";
import type { DripStep, WaDrip, WaTemplate } from "@/lib/whatsapp/types";

type DripRow = WaDrip & { active: number };
type Unit = "minutes" | "hours" | "days";
type StepForm = { delay: number; unit: Unit; type: "template" | "text"; template: string; params: string; text: string };

const FACTOR: Record<Unit, number> = { minutes: 1, hours: 60, days: 1440 };
const TRIGGERS: Record<WaDrip["trigger_type"], string> = {
  new_contact: "Someone messages you for the first time",
  tag_added: "A tag is added to a contact",
  keyword: "A message has a keyword",
};

function toForm(step: DripStep): StepForm {
  const m = step.delay_minutes;
  const unit: Unit = m && m % 1440 === 0 ? "days" : m && m % 60 === 0 ? "hours" : "minutes";
  return {
    delay: m / FACTOR[unit],
    unit,
    type: step.type,
    template: step.template ?? "",
    params: (step.params ?? []).join(", "),
    text: step.text ?? "",
  };
}

export function describeDelay(minutes: number): string {
  if (!minutes) return "Right away";
  if (minutes % 1440 === 0) return `${minutes / 1440} day${minutes === 1440 ? "" : "s"} later`;
  if (minutes % 60 === 0) return `${minutes / 60} hour${minutes === 60 ? "" : "s"} later`;
  return `${minutes} min later`;
}

const NEW_STEP: StepForm = { delay: 0, unit: "minutes", type: "template", template: "", params: "", text: "" };
const EMPTY = { id: null as string | null, name: "", trigger_type: "new_contact" as WaDrip["trigger_type"], trigger_value: "", steps: [NEW_STEP] };

export function Drips() {
  const { id: workspaceId } = useCurrentWorkspace();
  const [drips, setDrips] = useState<DripRow[] | null>(null);
  const [templates, setTemplates] = useState<WaTemplate[]>([]);
  const [form, setForm] = useState(EMPTY);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    if (!workspaceId) return;
    try {
      const data = await waFetch<{ drips: DripRow[] }>(`/api/whatsapp/drips?workspaceId=${workspaceId}`);
      setDrips(data.drips);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not load sequences");
    }
  }, [workspaceId]);

  useEffect(() => {
    const timer = setTimeout(() => void load(), 0);
    if (workspaceId) {
      waFetch<{ templates: WaTemplate[] }>(`/api/whatsapp/templates?workspaceId=${workspaceId}&status=approved`)
        .then((d) => setTemplates(d.templates))
        .catch(() => undefined);
    }
    return () => clearTimeout(timer);
  }, [load, workspaceId]);

  function setStep(i: number, patch: Partial<StepForm>) {
    setForm((f) => ({ ...f, steps: f.steps.map((s, j) => (j === i ? { ...s, ...patch } : s)) }));
  }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!workspaceId) return;
    setSaving(true);
    try {
      const body = {
        workspaceId,
        name: form.name,
        trigger_type: form.trigger_type,
        trigger_value: form.trigger_type === "new_contact" ? null : form.trigger_value,
        steps: form.steps.map((s) => ({
          delay_minutes: Math.round((Number(s.delay) || 0) * FACTOR[s.unit]),
          type: s.type,
          template: s.template,
          params: parseListInput(s.params),
          text: s.text,
        })),
      };
      if (form.id) {
        await waFetch(`/api/whatsapp/drips/${form.id}`, { method: "PATCH", body: JSON.stringify(body) });
        toast.success("Sequence saved");
      } else {
        await waFetch("/api/whatsapp/drips", { method: "POST", body: JSON.stringify(body) });
        toast.success("Sequence created. Turn it on when you're ready.");
      }
      setForm(EMPTY);
      void load();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not save");
    } finally {
      setSaving(false);
    }
  }

  async function toggle(d: DripRow) {
    if (!workspaceId) return;
    try {
      await waFetch(`/api/whatsapp/drips/${d.id}`, { method: "PATCH", body: JSON.stringify({ workspaceId, enabled: !d.enabled }) });
      setDrips((prev) => prev?.map((x) => (x.id === d.id ? { ...x, enabled: !d.enabled } : x)) ?? null);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not update");
    }
  }

  async function remove(d: DripRow) {
    if (!workspaceId || !window.confirm(`Delete "${d.name}"? Contacts in it stop getting its messages.`)) return;
    try {
      await waFetch(`/api/whatsapp/drips/${d.id}?workspaceId=${workspaceId}`, { method: "DELETE" });
      setDrips((prev) => prev?.filter((x) => x.id !== d.id) ?? null);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not delete");
    }
  }

  return (
    <div className="grid gap-[18px] xl:grid-cols-[minmax(0,1fr)_420px]">
      <Panel
        title="Drip sequences"
        description="Messages that go out over hours or days after something happens. Each contact goes through a sequence once."
      >
        {drips === null ? (
          <p className="py-6 text-sm text-subtle">Loading…</p>
        ) : drips.length === 0 ? (
          <div className="flex flex-col items-center gap-3 py-10 text-center">
            <span className="cc-sphere cc-sphere-mint h-14 w-14" aria-hidden />
            <p className="font-semibold text-ink">No sequences yet</p>
            <p className="max-w-sm text-sm text-subtle">A welcome series for new contacts is a good first one: a hello now, a tip tomorrow, an offer in three days.</p>
          </div>
        ) : (
          <ul className="space-y-4">
            {drips.map((d) => (
              <li key={d.id} className="rounded-2xl border border-line p-4">
                <div className="flex flex-wrap items-center gap-3">
                  <span className="font-semibold text-ink">{d.name}</span>
                  <span className="text-xs text-subtle">
                    {d.enrolled_count} started · {d.active} in progress
                  </span>
                  <div className="ml-auto flex items-center gap-1">
                    <Switch checked={d.enabled} onChange={() => void toggle(d)} label={d.enabled ? "On" : "Off"} />
                    <Button
                      variant="ghost"
                      size="icon"
                      aria-label={`Edit ${d.name}`}
                      onClick={() =>
                        setForm({
                          id: d.id,
                          name: d.name,
                          trigger_type: d.trigger_type,
                          trigger_value: d.trigger_value ?? "",
                          steps: d.steps.map(toForm),
                        })
                      }
                    >
                      <Pencil />
                    </Button>
                    <Button variant="ghost" size="icon" aria-label={`Delete ${d.name}`} onClick={() => void remove(d)}>
                      <Trash2 />
                    </Button>
                  </div>
                </div>
                <p className="mt-1 text-[13px] text-body">
                  Starts when: {TRIGGERS[d.trigger_type].toLowerCase()}
                  {d.trigger_value ? ` (${d.trigger_value})` : ""}
                </p>
                <ol className="relative mt-3 space-y-2 border-l-2 border-dashed border-line-strong pl-5">
                  {d.steps.map((s, i) => (
                    <li key={i} className="relative">
                      <span className="absolute -left-[27px] top-1 flex h-3 w-3 rounded-full border-2 border-white bg-violet shadow" />
                      <span className="text-xs font-bold text-violet-dark">{describeDelay(s.delay_minutes)}</span>
                      <p className="truncate text-[13.5px] text-ink">{s.type === "template" ? `Template: ${s.template}` : s.text}</p>
                    </li>
                  ))}
                </ol>
              </li>
            ))}
          </ul>
        )}
      </Panel>

      <Panel
        title={<span className="flex items-center gap-2"><Workflow className="h-5 w-5 text-mint-dark" /> {form.id ? "Edit sequence" : "New sequence"}</span>}
        className="h-fit"
        actions={
          form.id ? (
            <Button variant="ghost" size="sm" onClick={() => setForm(EMPTY)}>
              Cancel
            </Button>
          ) : null
        }
      >
        <form onSubmit={save} className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="d-name">Name</Label>
            <Input id="d-name" required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Welcome series" />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="d-trigger">Starts when</Label>
            <Select
              id="d-trigger"
              value={form.trigger_type}
              onChange={(e) => setForm({ ...form, trigger_type: e.target.value as WaDrip["trigger_type"] })}
            >
              {Object.entries(TRIGGERS).map(([v, l]) => (
                <option key={v} value={v}>
                  {l}
                </option>
              ))}
            </Select>
            {form.trigger_type !== "new_contact" && (
              <Input
                required
                aria-label={form.trigger_type === "keyword" ? "Keywords" : "Tag"}
                value={form.trigger_value}
                onChange={(e) => setForm({ ...form, trigger_value: e.target.value })}
                placeholder={form.trigger_type === "keyword" ? "offer, discount" : "lead"}
              />
            )}
          </div>

          <div className="space-y-3">
            {form.steps.map((s, i) => (
              <fieldset key={i} className="space-y-2.5 rounded-2xl border border-line bg-[#FBFAFF] p-3.5">
                <legend className="sr-only">Step {i + 1}</legend>
                <div className="flex items-center gap-2">
                  <span className="flex h-6 w-6 items-center justify-center rounded-full bg-violet text-xs font-bold text-white">{i + 1}</span>
                  <Clock className="h-4 w-4 text-subtle" aria-hidden />
                  <Input
                    type="number"
                    min={0}
                    className="h-9 w-20"
                    aria-label={`Step ${i + 1} delay`}
                    value={s.delay}
                    onChange={(e) => setStep(i, { delay: Number(e.target.value) })}
                  />
                  <Select className="h-9 w-auto" aria-label={`Step ${i + 1} delay unit`} value={s.unit} onChange={(e) => setStep(i, { unit: e.target.value as Unit })}>
                    <option value="minutes">minutes</option>
                    <option value="hours">hours</option>
                    <option value="days">days</option>
                  </Select>
                  <span className="text-xs text-subtle">{i === 0 ? "after start" : "after step " + i}</span>
                  {form.steps.length > 1 && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="ml-auto h-8 w-8"
                      aria-label={`Remove step ${i + 1}`}
                      onClick={() => setForm({ ...form, steps: form.steps.filter((_, j) => j !== i) })}
                    >
                      <Trash2 />
                    </Button>
                  )}
                </div>
                <Select aria-label={`Step ${i + 1} type`} value={s.type} onChange={(e) => setStep(i, { type: e.target.value as StepForm["type"] })}>
                  <option value="template">Approved template (always sends)</option>
                  <option value="text">Text (only inside the 24-hour window)</option>
                </Select>
                {s.type === "template" ? (
                  <>
                    <Select aria-label={`Step ${i + 1} template`} required value={s.template} onChange={(e) => setStep(i, { template: e.target.value })}>
                      <option value="">Pick a template</option>
                      {templates.map((t) => (
                        <option key={t.id} value={t.name}>
                          {t.name}
                        </option>
                      ))}
                    </Select>
                    {(templates.find((t) => t.name === s.template)?.param_count ?? 0) > 0 && (
                      <Input
                        aria-label={`Step ${i + 1} variables`}
                        value={s.params}
                        onChange={(e) => setStep(i, { params: e.target.value })}
                        placeholder="Variables, comma separated: {{first_name}}, 20%"
                      />
                    )}
                  </>
                ) : (
                  <Textarea aria-label={`Step ${i + 1} message`} rows={3} value={s.text} onChange={(e) => setStep(i, { text: e.target.value })} placeholder="Hi {{first_name}}, …" />
                )}
              </fieldset>
            ))}
            {form.steps.length < 20 && (
              <Button
                type="button"
                variant="outline"
                className="w-full"
                onClick={() => setForm({ ...form, steps: [...form.steps, { ...NEW_STEP, delay: 1, unit: "days" }] })}
              >
                <Plus className="h-4 w-4" /> Add step
              </Button>
            )}
          </div>
          <p className="flex gap-2 text-xs text-subtle">
            <MessageSquareText className="h-4 w-4 flex-none" aria-hidden />
            Text steps outside the 24-hour window are skipped, since WhatsApp only allows templates then.
          </p>
          <Button type="submit" className="w-full" disabled={saving}>
            {saving ? "Saving…" : form.id ? "Save sequence" : "Create sequence"}
          </Button>
        </form>
      </Panel>
    </div>
  );
}
