import "server-only";

import {
  getOpenAiApiMode,
  getOpenAiBaseUrl,
  getProviderTimeoutMs,
  requireProviderApiKey,
} from "@/lib/ai/provider-config";
import type { AiTask } from "@/types/ai";

interface VisionResponse {
  model?: unknown;
  created?: unknown;
  created_at?: unknown;
  choices?: Array<{ message?: { content?: unknown } }>;
  output_text?: unknown;
  output?: Array<{ content?: Array<{ text?: unknown }> }>;
}

function responsesText(payload: VisionResponse | null) {
  if (typeof payload?.output_text === "string" && payload.output_text.trim()) {
    return payload.output_text;
  }

  return Array.isArray(payload?.output)
    ? payload.output
        .flatMap((item) => Array.isArray(item?.content) ? item.content : [])
        .map((block) => typeof block?.text === "string" ? block.text.trim() : "")
        .filter(Boolean)
        .join("\n")
    : "";
}

export async function requestOpenAiVision(input: {
  task: AiTask;
  model: string;
  system: string;
  prompt: string;
  images: string[];
  schemaName: string;
  schema: object;
}) {
  const apiKey = requireProviderApiKey("openai");
  const chat = getOpenAiApiMode() === "chat-completions";
  const schema = { name: input.schemaName, schema: input.schema, strict: true };
  const system = { role: "system", content: input.system };
  const body = chat ? {
    messages: [
      system,
      {
        role: "user",
        content: [
          { type: "text", text: input.prompt },
          ...input.images.map((url) => ({ type: "image_url", image_url: { url } })),
        ],
      },
    ],
    response_format: { type: "json_schema", json_schema: schema },
  } : {
    input: [
      system,
      {
        role: "user",
        content: [
          { type: "input_text", text: input.prompt },
          ...input.images.map((url) => ({ type: "input_image", image_url: url })),
        ],
      },
    ],
    text: { format: { type: "json_schema", ...schema } },
  };
  const endpoint = chat ? "chat/completions" : "responses";
  const signal = AbortSignal.timeout(getProviderTimeoutMs("openai", input.task));
  const response = await fetch(`${getOpenAiBaseUrl()}/${endpoint}`, {
    method: "POST",
    headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
    body: JSON.stringify({ model: input.model, ...body }),
    redirect: "error",
    signal,
  }).catch(() => {
    throw new Error(signal.aborted ? "OpenAI vision request timed out." : "Could not reach the OpenAI API.");
  });
  if (!response.ok) {
    throw new Error(`OpenAI vision request failed (HTTP ${response.status}).`);
  }

  const payload = await response.json().catch(() => {
    throw new Error(signal.aborted ? "OpenAI vision request timed out." : "OpenAI returned an invalid vision response.");
  }) as VisionResponse | null;
  const text = chat ? payload?.choices?.[0]?.message?.content : responsesText(payload);
  if (typeof text !== "string" || !text.trim()) {
    throw new Error("OpenAI returned an empty response.");
  }

  const createdAt = chat ? payload?.created : payload?.created_at;
  const model = typeof payload?.model === "string" && payload.model ? payload.model : input.model;
  // Provider responses can echo request data. Never surface the configured key.
  if ([text, model, createdAt].some((value) => typeof value === "string" && value.includes(apiKey))) {
    throw new Error("OpenAI returned unsafe response data.");
  }
  return { text, model, createdAt };
}
