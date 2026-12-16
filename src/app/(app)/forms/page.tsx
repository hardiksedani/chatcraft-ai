"use client";

import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { ClipboardList, Download, Pencil, Plus, Trash2 } from "lucide-react";
import { PageHeader } from "@/components/layout/page-header";
import { Panel, Select, Switch } from "@/components/app/fields";
import { useCurrentWorkspace } from "@/components/app/workspace-context";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { cn, formatRelativeTime, parseListInput } from "@/lib/utils";
import { waFetch } from "@/lib/whatsapp/client-fetch";
import type { FormField, FormFieldType, WaForm } from "@/lib/whatsapp/types";

type FieldDraft = Omit<FormField, "options"> & { options: string };
type Response = { answers: Record<string, string>; completed_at: string; contact: { name: string | null; phone: string } | null };

const TYPES: Record<FormFieldType, string> = {
  text: "Text",
  number: "Number",
  email: "Email",
  choice: "Choice",
  date: "Date",
};

const NEW_FIELD: FieldDraft = { key: "", label: "", type: "text", options: "", required: true, save_to_contact: false };
const EMPTY = {
  id: null as string | null,
  name: "",
  keywords: "",
  intro: "",
  thank_you: "Thank you! We have your answers.",
  tag_on_submit: "",
  fields: [{ ...NEW_FIELD, key: "name", label: "What's your name?", save_to_contact: true }] as FieldDraft[],
};

export default function FormsPage() {
  const { id: workspaceId } = useCurrentWorkspace();
  const [forms, setForms] = useState<WaForm[] | null>(null);
  const [draft, setDraft] = useState(EMPTY);
  const [saving, setSaving] = useState(false);
  const [viewing, setViewing] = useState<WaForm | null>(null);
  const [responses, setResponses] = useState<Response[] | null>(null);

  const load = useCallback(async () => {
    if (!workspaceId) return;
    try {
      const d = await waFetch<{ forms: WaForm[] }>(`/api/whatsapp/forms?workspaceId=${workspaceId}`);
      setForms(d.forms);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not load forms");
    }
  }, [workspaceId]);

  useEffect(() => {
    const t = setTimeout(() => void load(), 0);
    return () => clearTimeout(t);
  }, [load]);

  useEffect(() => {
    if (!viewing || !workspaceId) return;
    waFetch<{ responses: Response[] }>(`/api/whatsapp/forms/${viewing.id}/responses?workspaceId=${workspaceId}`)
      .then((d) => setResponses(d.responses))
      .catch(() => setResponses([]));
  }, [viewing, workspaceId]);

  function setField(i: number, patch: Partial<FieldDraft>) {
    setDraft((d) => ({ ...d, fields: d.fields.map((f, j) => (j === i ? { ...f, ...patch } : f)) }));
  }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!workspaceId) return;
    setSaving(true);
    const body = JSON.stringify({
      workspaceId,
      name: draft.name,
      keywords: parseListInput(draft.keywords),
      intro: draft.intro,
      thank_you: draft.thank_you,
      tag_on_submit: draft.tag_on_submit,
      fields: draft.fields.map((f) => ({ ...f, key: f.key || f.label, options: parseListInput(f.options) })),
    });
    try {
      if (draft.id) await waFetch(`/api/whatsapp/forms/${draft.id}`, { method: "PATCH", body });
      else await waFetch("/api/whatsapp/forms", { method: "POST", body });
      toast.success(draft.id ? "Form saved" : "Form created. Turn it on when you're ready.");
      setDraft(EMPTY);
      void load();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not save");
    } finally {
      setSaving(false);
    }
  }

  async function toggle(f: WaForm) {
    if (!workspaceId) return;
    try {
      await waFetch(`/api/whatsapp/forms/${f.id}`, { method: "PATCH", body: JSON.stringify({ workspaceId, enabled: !f.enabled }) });
      void load();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not update");
    }
  }

  async function remove(f: WaForm) {
    if (!workspaceId || !window.confirm(`Delete "${f.name}" and all its responses?`)) return;
    try {
      await waFetch(`/api/whatsapp/forms/${f.id}?workspaceId=${workspaceId}`, { method: "DELETE" });
      if (viewing?.id === f.id) setViewing(null);
      void load();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not delete");
    }
  }

  return (
    <>
      <PageHeader title="Forms" description="Collect details inside the chat, one question at a time: leads, feedback, registrations, KYC." />
      <div className="grid gap-[18px] xl:grid-cols-[minmax(0,1fr)_420px]">
        <div className="min-w-0 space-y-[18px]">
          <Panel title="Your forms" description="A form starts when a customer sends one of its keywords, or when you send it from here.">
            {forms === null ? (
              <p className="py-6 text-sm text-subtle">Loading…</p>
            ) : forms.length === 0 ? (
              <div className="flex flex-col items-center gap-3 py-10 text-center">
                <span className="cc-sphere cc-sphere-sky flex h-14 w-14 items-center justify-center" aria-hidden>
                  <ClipboardList className="h-6 w-6 text-white" />
                </span>
                <p className="font-semibold text-ink">No forms yet</p>
                <p className="max-w-sm text-sm text-subtle">Build one on the right. Customers answer in WhatsApp; you get a tidy table and a CSV.</p>
              </div>
            ) : (
              <ul className="grid gap-3 md:grid-cols-2">
                {forms.map((f) => (
                  <li key={f.id} className={cn("flex flex-col gap-2 rounded-2xl border p-4", viewing?.id === f.id ? "border-violet/50 bg-violet-wash" : "border-line")}>
                    <div className="flex items-center gap-2">
                      <span className="min-w-0 flex-1 truncate font-semibold text-ink">{f.name}</span>
                      <Switch checked={f.enabled} onChange={() => void toggle(f)} label={f.enabled ? "On" : "Off"} />
                    </div>
                    <p className="text-[13px] text-subtle">
                      {f.fields.length} questions · {f.keywords.length ? `starts on “${f.keywords.join("”, “")}”` : "no keyword"}
                    </p>
                    <p className="font-display text-2xl font-extrabold text-ink">
                      {f.submissions} <span className="text-sm font-semibold text-subtle">responses</span>
                    </p>
                    <div className="flex gap-1">
                      <Button size="sm" variant="outline" onClick={() => { setResponses(null); setViewing(f); }}>
                        View responses
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon"
                        className="ml-auto h-8 w-8"
                        aria-label={`Edit ${f.name}`}
                        onClick={() =>
                          setDraft({
                            id: f.id,
                            name: f.name,
                            keywords: f.keywords.join(", "),
                            intro: f.intro,
                            thank_you: f.thank_you,
                            tag_on_submit: f.tag_on_submit ?? "",
                            fields: f.fields.map((x) => ({ ...x, options: (x.options ?? []).join(", "), save_to_contact: !!x.save_to_contact })),
                          })
                        }
                      >
                        <Pencil />
                      </Button>
                      <Button variant="ghost" size="icon" className="h-8 w-8" aria-label={`Delete ${f.name}`} onClick={() => void remove(f)}>
                        <Trash2 />
                      </Button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </Panel>

          {viewing && (
            <Panel
              title={`Responses: ${viewing.name}`}
              actions={
                <Button asChild variant="outline" size="sm">
                  <a href={`/api/whatsapp/forms/${viewing.id}/responses?workspaceId=${workspaceId}&format=csv`}>
                    <Download className="h-4 w-4" /> Download CSV
                  </a>
                </Button>
              }
            >
              {responses === null ? (
                <p className="py-4 text-sm text-subtle">Loading…</p>
              ) : responses.length === 0 ? (
                <p className="py-4 text-sm text-subtle">No completed responses yet.</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[560px] text-left text-sm">
                    <thead>
                      <tr className="border-b border-line text-xs uppercase tracking-wide text-subtle">
                        <th className="py-2 pr-4 font-semibold">Customer</th>
                        {viewing.fields.map((f) => (
                          <th key={f.key} className="py-2 pr-4 font-semibold">{f.key.replace(/_/g, " ")}</th>
                        ))}
                        <th className="py-2 font-semibold">When</th>
                      </tr>
                    </thead>
                    <tbody>
                      {responses.map((r, i) => (
                        <tr key={i} className="border-b border-line last:border-0">
                          <td className="py-2.5 pr-4 font-semibold text-ink">{r.contact?.name || `+${r.contact?.phone ?? ""}`}</td>
                          {viewing.fields.map((f) => (
                            <td key={f.key} className="py-2.5 pr-4 text-body">{r.answers?.[f.key] || "—"}</td>
                          ))}
                          <td className="whitespace-nowrap py-2.5 text-subtle">{formatRelativeTime(r.completed_at)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </Panel>
          )}
        </div>

        <Panel
          title={<span className="flex items-center gap-2"><Plus className="h-5 w-5 text-violet" /> {draft.id ? "Edit form" : "New form"}</span>}
          className="h-fit"
          actions={draft.id ? <Button variant="ghost" size="sm" onClick={() => setDraft(EMPTY)}>Cancel</Button> : null}
        >
          <form onSubmit={save} className="space-y-3">
            <div className="space-y-1.5">
              <Label htmlFor="f-name">Name</Label>
              <Input id="f-name" required value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} placeholder="Party order enquiry" />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="f-kw">Start keywords</Label>
              <Input id="f-kw" value={draft.keywords} onChange={(e) => setDraft({ ...draft, keywords: e.target.value })} placeholder="party, bulk order" />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="f-intro">First message (optional)</Label>
              <Textarea id="f-intro" rows={2} value={draft.intro} onChange={(e) => setDraft({ ...draft, intro: e.target.value })} placeholder="Great! A few quick questions so we can quote you." />
            </div>
            <div className="space-y-2.5">
              {draft.fields.map((f, i) => (
                <fieldset key={i} className="space-y-2 rounded-2xl border border-line bg-[#FBFAFF] p-3">
                  <legend className="sr-only">Question {i + 1}</legend>
                  <div className="flex items-center gap-2">
                    <span className="flex h-6 w-6 flex-none items-center justify-center rounded-full bg-violet text-xs font-bold text-white">{i + 1}</span>
                    <Input aria-label={`Question ${i + 1}`} required className="h-9" value={f.label} onChange={(e) => setField(i, { label: e.target.value })} placeholder="Question" />
                    {draft.fields.length > 1 && (
                      <Button type="button" variant="ghost" size="icon" className="h-8 w-8 flex-none" aria-label={`Remove question ${i + 1}`} onClick={() => setDraft({ ...draft, fields: draft.fields.filter((_, j) => j !== i) })}>
                        <Trash2 />
                      </Button>
                    )}
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <Select aria-label={`Question ${i + 1} type`} className="h-9" value={f.type} onChange={(e) => setField(i, { type: e.target.value as FormFieldType })}>
                      {Object.entries(TYPES).map(([v, l]) => (
                        <option key={v} value={v}>
                          {l}
                        </option>
                      ))}
                    </Select>
                    <Input aria-label={`Question ${i + 1} saves as`} className="h-9" value={f.key} onChange={(e) => setField(i, { key: e.target.value })} placeholder="Save as (e.g. city)" />
                  </div>
                  {f.type === "choice" && (
                    <Input aria-label={`Question ${i + 1} options`} className="h-9" value={f.options} onChange={(e) => setField(i, { options: e.target.value })} placeholder="Options, comma separated" />
                  )}
                  <div className="flex flex-wrap gap-4 text-[13px] text-body">
                    <label className="flex items-center gap-1.5">
                      <input type="checkbox" checked={f.required} onChange={(e) => setField(i, { required: e.target.checked })} /> Required
                    </label>
                    <label className="flex items-center gap-1.5">
                      <input type="checkbox" checked={!!f.save_to_contact} onChange={(e) => setField(i, { save_to_contact: e.target.checked })} /> Keep on the contact
                    </label>
                  </div>
                </fieldset>
              ))}
              {draft.fields.length < 25 && (
                <Button type="button" variant="outline" className="w-full" onClick={() => setDraft({ ...draft, fields: [...draft.fields, { ...NEW_FIELD }] })}>
                  <Plus className="h-4 w-4" /> Add question
                </Button>
              )}
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="f-thanks">Thank-you message</Label>
              <Input id="f-thanks" value={draft.thank_you} onChange={(e) => setDraft({ ...draft, thank_you: e.target.value })} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="f-tag">Tag the contact when done (optional)</Label>
              <Input id="f-tag" value={draft.tag_on_submit} onChange={(e) => setDraft({ ...draft, tag_on_submit: e.target.value })} placeholder="party-lead" />
            </div>
            <Button type="submit" className="w-full" disabled={saving}>
              {saving ? "Saving…" : draft.id ? "Save form" : "Create form"}
            </Button>
          </form>
        </Panel>
      </div>
    </>
  );
}
