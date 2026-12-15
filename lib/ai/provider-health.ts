import "server-only";

import {
  buildOllamaPullCommand,
  getOllamaCompatibilityIssue,
} from "@/lib/ai/ollama-presets";
import {
  getAnthropicBaseUrl,
  getGroupingProviderConfig,
  getListingProviderConfig,
  getLocalCliEnabled,
  getLocalCliEngine,
  getOllamaBaseUrl,
  getOpenAiApiMode,
  getOpenAiBaseUrl,
  requireProviderApiKey,
  requireProviderModel,
} from "@/lib/ai/provider-config";
import { runLocalCliCommand } from "@/lib/ai/local-cli-command-runner";
import type { AiProvider, AiProviderTestResult, AiTask } from "@/types/ai";

function getTasksUsingProvider(provider: AiProvider): AiTask[] {
  const tasks: AiTask[] = [];

  if (getListingProviderConfig().provider === provider) {
    tasks.push("listing");
  }

  if (getGroupingProviderConfig().provider === provider) {
    tasks.push("grouping");
  }

  return tasks;
}

function getModelsUsingProvider(provider: AiProvider) {
  const taskModels: Array<{ task: AiTask; model: string }> = [];

  for (const task of getTasksUsingProvider(provider)) {
    taskModels.push({
      task,
      model: requireProviderModel(task, provider),
    });
  }

  return taskModels;
}

function createResult(
  provider: AiProvider,
  status: AiProviderTestResult["status"],
  message: string
): AiProviderTestResult {
  return {
    provider,
    status,
    message,
    testedAt: new Date().toISOString(),
  };
}

async function testOllamaProvider() {
  const response = await fetch(`${getOllamaBaseUrl()}/api/tags`, {
    signal: AbortSignal.timeout(15_000),
  });

  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(`Ollama request failed (${response.status}): ${errorText || "unknown error"}`);
  }

  const payload = (await response.json()) as {
    models?: Array<{ name?: string }>;
  };
  const availableModels = new Set(
    (payload.models ?? [])
      .map((model) => model.name?.trim())
      .filter((value): value is string => Boolean(value))
  );
  const taskModels = getModelsUsingProvider("ollama");
  const compatibilityIssues = taskModels
    .map((entry) => {
      const issue = getOllamaCompatibilityIssue(entry.task, entry.model);

      if (!issue) {
        return null;
      }

      return `${entry.task}:${issue}`;
    })
    .filter((value): value is string => Boolean(value));

  if (compatibilityIssues.length > 0) {
    throw new Error(compatibilityIssues.join(" "));
  }

  const missingModels = taskModels
    .map((entry) => entry.model)
    .filter((model) => !availableModels.has(model));

  if (missingModels.length > 0) {
    const pullCommands = missingModels.map((model) => buildOllamaPullCommand(model));
    throw new Error(
      `Connected to Ollama, but these configured models are missing: ${missingModels.join(
        ", "
      )}. Run ${pullCommands.join(" and ")}.`
    );
  }

  return createResult(
    "ollama",
    "success",
    taskModels.length > 0
      ? `Connected. Ready for ${taskModels.map((entry) => `${entry.task}:${entry.model}`).join(", ")}.`
      : "Connected. No active task is currently using Ollama."
  );
}

async function testOpenAiProvider() {
  const apiKey = requireProviderApiKey("openai");
  const taskModels = getModelsUsingProvider("openai");
  const baseUrl = getOpenAiBaseUrl();
  const chat = getOpenAiApiMode() === "chat-completions";
  const checks = taskModels.length > 0 ? taskModels : [{ task: null, model: null }];

  for (const { task, model } of checks) {
    const path = model ? `models/${encodeURIComponent(model)}` : "models";
    const label = task ? `OpenAI ${task} model` : "OpenAI catalog";
    const signal = AbortSignal.timeout(15_000);
    const response = await fetch(`${baseUrl}/${path}`, {
      headers: { Authorization: `Bearer ${apiKey}` },
      redirect: "error",
      signal,
    }).catch(() => {
      throw new Error(signal.aborted ? `${label} check timed out.` : "Could not reach the OpenAI API.");
    });
    if (!response.ok) {
      throw new Error(`${label} check failed (HTTP ${response.status}).`);
    }

    const payload = await response.json().catch(() => null) as {
      id?: unknown;
      data?: unknown;
      execution_status?: unknown;
      available?: unknown;
    } | null;
    if (model ? typeof payload?.id !== "string" || !payload.id.trim() : !Array.isArray(payload?.data)) {
      throw new Error(`${label} returned an invalid catalog response.`);
    }
    if (chat && model && (
      payload?.available === false || payload?.execution_status === "needsKey" || payload?.execution_status === "exhausted"
    )) {
      throw new Error(`${label} is listed as unavailable by the gateway. Check its enabled models, keys and quota.`);
    }
  }

  return createResult(
    "openai",
    "success",
    taskModels.length === 0
      ? "Connected to the model catalog. No active task is using OpenAI."
      : `Catalog check passed for ${taskModels.map(({ task }) => task).join(" and ")}. Use the vision test to verify image generation.`
  );
}

async function testAnthropicProvider() {
  const apiKey = requireProviderApiKey("anthropic");
  const taskModels = getModelsUsingProvider("anthropic");

  if (taskModels.length === 0) {
    const response = await fetch(`${getAnthropicBaseUrl()}/models`, {
      headers: {
        "anthropic-version": "2023-06-01",
        "x-api-key": apiKey,
      },
      signal: AbortSignal.timeout(15_000),
    });

    if (!response.ok) {
      const errorText = await response.text();
      throw new Error(`Anthropic request failed (${response.status}): ${errorText || "unknown error"}`);
    }

    return createResult(
      "anthropic",
      "success",
      "Connected. No active task is currently using Anthropic."
    );
  }

  for (const taskModel of taskModels) {
    const response = await fetch(
      `${getAnthropicBaseUrl()}/models/${encodeURIComponent(taskModel.model)}`,
      {
        headers: {
          "anthropic-version": "2023-06-01",
          "x-api-key": apiKey,
        },
        signal: AbortSignal.timeout(15_000),
      }
    );

    if (!response.ok) {
      const errorText = await response.text();
      throw new Error(
        `Anthropic model check failed for ${taskModel.model} (${response.status}): ${errorText || "unknown error"}`
      );
    }
  }

  return createResult(
    "anthropic",
    "success",
    `Connected. Ready for ${taskModels.map((entry) => `${entry.task}:${entry.model}`).join(", ")}.`
  );
}

async function testLocalCliProvider() {
  if (!getLocalCliEnabled()) {
    throw new Error(
      "Local CLI provider is disabled. Enable LOCAL_CLI_ENABLED before using local agent CLI generation."
    );
  }

  if (getGroupingProviderConfig().provider === "local-cli") {
    throw new Error(
      "Local CLI provider currently supports listing only. Keep grouping provider on Ollama."
    );
  }

  const engine = getLocalCliEngine();
  const executable = engine === "claude" ? "claude" : "codex";
  const engineLabel = engine === "claude" ? "Claude Code CLI" : "Codex CLI";

  const versionResult = await runLocalCliCommand({
    executable,
    args: ["--version"],
    timeoutMs: 15_000,
  });

  if (versionResult.exitCode !== 0) {
    throw new Error(
      `${engineLabel} version check failed: ${versionResult.stderr || versionResult.stdout || "unknown error"}`
    );
  }

  if (engine === "codex") {
    const helpResult = await runLocalCliCommand({
      executable: "codex",
      args: ["exec", "--help"],
      timeoutMs: 15_000,
    });

    if (helpResult.exitCode !== 0) {
      throw new Error(
        `Codex CLI exec check failed: ${helpResult.stderr || helpResult.stdout || "unknown error"}`
      );
    }
  }

  const taskModels = getModelsUsingProvider("local-cli");
  const version = versionResult.stdout.trim() || executable;

  return createResult(
    "local-cli",
    "success",
    taskModels.length > 0
      ? `Connected to ${version}. Ready for ${taskModels.map((entry) => `${entry.task}:${entry.model}`).join(", ")}.`
      : `Connected to ${version}. No active task is currently using Local CLI.`
  );
}

export async function testAiProviderConnection(provider: AiProvider) {
  try {
    switch (provider) {
      case "ollama":
        return await testOllamaProvider();
      case "openai":
        return await testOpenAiProvider();
      case "anthropic":
        return await testAnthropicProvider();
      case "local-cli":
        return await testLocalCliProvider();
    }
  } catch (error) {
    return createResult(
      provider,
      "failed",
      error instanceof Error ? error.message : "Connection test failed."
    );
  }
}
