/**
 * AI replies with Claude.
 *
 * The workspace writes its own instructions and knowledge (Automations > AI
 * replies). For each inbound message that no chatbot or keyword rule answered,
 * Claude writes a reply or decides a person should take over.
 *
 * Needs ANTHROPIC_API_KEY on the server. ANTHROPIC_MODEL can override the model.
 */

import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { z } from "zod";
import type { WaMessage, WaSettings } from "./types";

const DEFAULT_MODEL = "claude-opus-5-5";
const HISTORY_LIMIT = 24;

const ReplySchema = z.object({
  reply: z
    .string()
    .describe("The WhatsApp message to send to the customer. Empty only when handing off without a message."),
  handoff: z.boolean().describe("True when a person from the business should take over this conversation."),
  reason: z.string().describe("One short line for the team: why you handed off, or what you answered."),
});

export type AiReply = z.infer<typeof ReplySchema>;

let client: Anthropic | null = null;

export function aiAvailable(): boolean {
  return Boolean(process.env.ANTHROPIC_API_KEY);
}

function getClient(): Anthropic {
  client ??= new Anthropic({ timeout: 45_000, maxRetries: 2 });
  return client;
}

function systemPrompt(settings: WaSettings, businessName: string): string {
  const parts = [
    `You reply to customers of ${businessName} on WhatsApp, on behalf of the business.`,
    "Write the way a helpful person on the team would text: short, warm and clear, in the customer's language. Use plain text; WhatsApp shows *bold* and _italics_ but not headings or tables.",
    "Answer from the business information below. When it doesn't cover something, such as a price, a policy, stock or a date, say you'll check with the team rather than guessing, and hand off.",
    "Hand off to a person when the customer asks for one, is upset, wants to complain, wants a refund or a change to an order, or needs something only staff can do. When you hand off, your reply tells the customer someone will follow up.",
  ];
  if (settings.ai_instructions.trim()) {
    parts.push(`Instructions from the business:\n${settings.ai_instructions.trim()}`);
  }
  if (settings.ai_knowledge.trim()) {
    parts.push(`Business information:\n<business_information>\n${settings.ai_knowledge.trim()}\n</business_information>`);
  }
  return parts.join("\n\n");
}

/** The conversation as one transcript, so it never matters who spoke last. */
function transcript(messages: Pick<WaMessage, "direction" | "body" | "via">[], contactName: string | null): string {
  const who = contactName?.trim() || "Customer";
  const lines = messages
    .filter((m) => m.body?.trim())
    .slice(-HISTORY_LIMIT)
    .map((m) => {
      const speaker = m.direction === "in" ? who : m.via === "manual" ? "Team member" : "Business (automated)";
      return `${speaker}: ${m.body.trim().slice(0, 2000)}`;
    });
  return lines.join("\n");
}

export async function writeReply(input: {
  settings: WaSettings;
  businessName: string;
  contactName: string | null;
  messages: Pick<WaMessage, "direction" | "body" | "via">[];
  /** "auto" answers the customer now; "suggest" drafts a reply for an agent to edit. */
  mode: "auto" | "suggest";
}): Promise<AiReply | null> {
  if (!aiAvailable()) return null;
  const conversation = transcript(input.messages, input.contactName);
  if (!conversation) return null;

  const ask =
    input.mode === "auto"
      ? "Write the business's next reply to the customer's latest message, or hand off."
      : "A team member is about to reply. Draft the next message from the business for them to review. Set handoff to false.";

  try {
    const response = await getClient().beta.messages.parse({
      model: process.env.ANTHROPIC_MODEL || DEFAULT_MODEL,
      max_tokens: 2048,
      betas: ["server-side-fallback-2026-07-01"],
      // If the model declines for policy reasons, the API retries on its default fallback model.
      fallbacks: "default",
      output_config: { effort: "low", format: betaZodOutputFormat(ReplySchema) },
      system: systemPrompt(input.settings, input.businessName),
      messages: [
        {
          role: "user",
          content: `<conversation>\n${conversation}\n</conversation>\n\n${ask}`,
        },
      ],
    });
    if (response.stop_reason === "refusal") return null;
    const parsed = response.parsed_output;
    if (!parsed) return null;
    return { reply: parsed.reply.trim().slice(0, 4000), handoff: parsed.handoff, reason: parsed.reason.slice(0, 300) };
  } catch (err) {
    if (err instanceof Anthropic.RateLimitError) console.warn("[chatcraft] AI rate limited");
    else if (err instanceof Anthropic.APIError) console.error("[chatcraft] AI error", err.status, err.message);
    else console.error("[chatcraft] AI error", err);
    return null;
  }
}
