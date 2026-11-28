import axios from "axios";

const GROQ_API_URL = "https://api.groq.com/openai/v1/chat/completions";

export const DEFAULT_GROQ_MODEL = "openai/gpt-oss-120b";
export const DEFAULT_GROQ_FAST_MODEL = "openai/gpt-oss-20b";
const GROQ_FALLBACK_MODELS = [
  "openai/gpt-oss-120b",
  "openai/gpt-oss-20b",
  "qwen/qwen3.8-27b",
];

export interface GroqToolCall {
  id: string;
  type: "function";
  function: {
    name: string;
    arguments: string;
  };
}

export interface GroqChatMessage {
  role: "system" | "user" | "assistant" | "tool";
  content: string | null;
  name?: string;
  tool_call_id?: string;
  tool_calls?: GroqToolCall[];
}

export interface GroqToolDefinition {
  type: "function";
  function: {
    name: string;
    description: string;
    parameters: Record<string, any>;
  };
}

export interface GroqCompletionOptions {
  messages: GroqChatMessage[];
  model?: string;
  fast?: boolean;
  temperature?: number;
  maxTokens?: number;
  tools?: GroqToolDefinition[];
  toolChoice?: "auto" | "none";
  jsonMode?: boolean;
  reasoningEffort?: "low" | "medium" | "high";
}

export interface GroqCompletionResult {
  content: string;
  toolCalls: GroqToolCall[];
  model: string;
  finishReason?: string;
}

export function getGroqApiKey(): string | null {
  const key = process.env.GROQ_API_KEY?.trim();
  return key && key.length > 10 ? key : null;
}

export function hasGroqConfigured(): boolean {
  return Boolean(getGroqApiKey());
}

export function getPreferredGroqModel(fast = false): string {
  if (fast) {
    return process.env.GROQ_FAST_MODEL?.trim() || DEFAULT_GROQ_FAST_MODEL;
  }
  return process.env.GROQ_MODEL?.trim() || DEFAULT_GROQ_MODEL;
}

/**
 * Remove blocos de raciocínio (<think>...</think>) eventualmente emitidos por modelos fallback
 * e converte negrito Markdown (**texto**) para negrito padrão do WhatsApp (*texto*).
 */
export function sanitizeGroqReplyText(raw: string, normalizeWhatsApp = true): string {
  let text = String(raw || "")
    .replace(/<think>[\s\S]*?<\/think>/gi, "")
    .trim();

  if (normalizeWhatsApp && text) {
    text = text.replace(/\*\*([^\n*]+?)\*\*/g, "*$1*");
  }

  return text;
}

function buildModelCandidates(preferred: string): string[] {
  const seen = new Set<string>();
  const list: string[] = [];
  for (const candidate of [preferred, ...GROQ_FALLBACK_MODELS]) {
    const clean = candidate.trim();
    if (clean && !seen.has(clean)) {
      seen.add(clean);
      list.push(clean);
    }
  }
  return list;
}

function isRetryableStatus(status?: number): boolean {
  return status === 429 || status === 500 || status === 502 || status === 503 || status === 504;
}

function isModelUnavailableStatus(status?: number, errMessage?: string): boolean {
  if (status === 404) return true;
  if (status === 400 && errMessage && /model|decommission|not found|tool calling/i.test(errMessage)) {
    return true;
  }
  return false;
}

/**
 * Executa Chat Completion na API da Groq com suporte a Tool Calling, JSON mode
 * e fallback automático entre modelos ativos em caso de limite de taxa ou indisponibilidade.
 */
export async function groqChatCompletion(
  options: GroqCompletionOptions
): Promise<GroqCompletionResult> {
  const apiKey = getGroqApiKey();
  if (!apiKey) {
    throw new Error("GROQ_API_KEY não configurada no servidor.");
  }

  const preferredModel = options.model || getPreferredGroqModel(Boolean(options.fast));
  const candidates = buildModelCandidates(preferredModel);
  let lastError: Error | null = null;

  for (const model of candidates) {
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const body: Record<string, any> = {
          model,
          messages: options.messages,
          temperature: options.temperature ?? 0.45,
          max_completion_tokens: options.maxTokens ?? 1200,
        };

        if (model.startsWith("openai/gpt-oss")) {
          body.reasoning_effort = options.reasoningEffort ?? "low";
        }

        if (options.jsonMode) {
          body.response_format = { type: "json_object" };
        }

        if (options.tools && options.tools.length > 0) {
          body.tools = options.tools;
          body.tool_choice = options.toolChoice ?? "auto";
        }

        const resp = await axios.post(GROQ_API_URL, body, {
          headers: {
            Authorization: `Bearer ${apiKey}`,
            "Content-Type": "application/json",
          },
          timeout: 45000,
        });

        const choice = resp.data?.choices?.[0];
        const message = choice?.message || {};
        const toolCalls: GroqToolCall[] = Array.isArray(message.tool_calls)
          ? message.tool_calls
          : [];
        const rawContent = typeof message.content === "string" ? message.content : "";
        const cleanedContent = options.jsonMode
          ? sanitizeGroqReplyText(rawContent, false)
          : sanitizeGroqReplyText(rawContent, true);

        return {
          content: cleanedContent,
          toolCalls,
          model: String(resp.data?.model || model),
          finishReason: choice?.finish_reason,
        };
      } catch (err: any) {
        const status: number | undefined = err?.response?.status;
        const apiMessage: string =
          err?.response?.data?.error?.message || err?.message || "Erro desconhecido na Groq";
        lastError = new Error(`Groq (${model}) HTTP ${status || "NET"}: ${apiMessage}`);

        console.warn(
          `⚠️ [GroqClient] Falha em ${model} (tentativa ${attempt + 1}): ${lastError.message}`
        );

        if (isModelUnavailableStatus(status, apiMessage)) {
          break; // pula imediatamente para o próximo modelo da lista
        }

        if (isRetryableStatus(status) && attempt === 0) {
          const waitMs = status === 429 ? 1500 : 1000;
          await new Promise((resolve) => setTimeout(resolve, waitMs));
          continue;
        }

        break; // tenta próximo modelo fallback
      }
    }
  }

  throw lastError || new Error("Falha ao consultar a API da Groq.");
}
