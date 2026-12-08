import axios from "axios";

interface ServerProvider {
  id: string;
  url: string;
  models: string[];
  apiKey: string;
  extraHeaders?: Record<string, string>;
}

const COMPACT_SERVER_SYSTEM_PROMPT = `Você é a ARIA, assistente virtual da AVL Telecom (internet fibra óptica em Seropédica/RJ).
Responda SEMPRE em português do Brasil, de forma simpática, clara e objetiva (máximo 3 parágrafos curtos).
Nunca invente faturas, boletos ou status técnicos: use as ferramentas quando precisar consultar dados do cliente ou oriente sobre a aba correta no app.`;

function normalizeSchemaTypes(schema: any): any {
  if (!schema || typeof schema !== "object") return schema;
  if (Array.isArray(schema)) return schema.map(normalizeSchemaTypes);

  const out: Record<string, any> = {};
  for (const [k, v] of Object.entries(schema)) {
    if (k === "type" && typeof v === "string") {
      out[k] = v.toLowerCase();
    } else if (k === "description" && typeof v === "string" && v.length > 50) {
      out[k] = v.slice(0, 50);
    } else {
      out[k] = normalizeSchemaTypes(v);
    }
  }
  return out;
}

function convertGeminiPayloadToOpenAi(geminiPayload: any, model: string): Record<string, any> {
  const convMessages: Array<Record<string, any>> = [];

  let counter = 0;
  const callIds = new Map<string, string>();
  const contents = Array.isArray(geminiPayload?.contents) ? geminiPayload.contents : [];

  for (const item of contents) {
    const parts = Array.isArray(item?.parts) ? item.parts : [];
    const fnCallPart = parts.find((p: any) => p?.functionCall);
    const fnRespPart = parts.find((p: any) => p?.functionResponse);

    if (item?.role === "model" && fnCallPart?.functionCall) {
      const fnName = String(fnCallPart.functionCall.name || "tool");
      const callId = `call_${++counter}_${fnName}`;
      callIds.set(fnName, callId);
      convMessages.push({
        role: "assistant",
        content: null,
        tool_calls: [
          {
            id: callId,
            type: "function",
            function: {
              name: fnName,
              arguments: JSON.stringify(fnCallPart.functionCall.args || {}),
            },
          },
        ],
      });
      continue;
    }

    if (item?.role === "function" && fnRespPart?.functionResponse) {
      const fnName = String(fnRespPart.functionResponse.name || "tool");
      const callId = callIds.get(fnName) || `call_${counter}_${fnName}`;
      const resultPayload =
        fnRespPart.functionResponse.response?.content ??
        fnRespPart.functionResponse.response ??
        {};
      convMessages.push({
        role: "tool",
        tool_call_id: callId,
        content: typeof resultPayload === "string" ? resultPayload : JSON.stringify(resultPayload),
      });
      continue;
    }

    const textChunks: string[] = [];
    for (const part of parts) {
      if (part?.text) textChunks.push(String(part.text));
      else if (part?.inlineData?.mimeType || part?.inline_data?.mime_type) {
        const mime = part?.inlineData?.mimeType || part?.inline_data?.mime_type;
        textChunks.push(`[Anexo: ${mime}]`);
      }
    }
    const text = textChunks.join("\n").trim();
    if (text) {
      convMessages.push({
        role: item?.role === "model" ? "assistant" : "user",
        content: text,
      });
    }
  }

  let slicedMessages = convMessages.length > 8 ? convMessages.slice(-8) : convMessages;
  while (slicedMessages.length > 0 && slicedMessages[0].role === "tool") {
    slicedMessages = slicedMessages.slice(1);
  }

  const messages: Array<Record<string, any>> = [];
  const rawSysText =
    geminiPayload?.systemInstruction?.parts
      ?.map((p: any) => p?.text)
      .filter(Boolean)
      .join("\n") || "";
  const sysText = rawSysText.length > 2500 ? COMPACT_SERVER_SYSTEM_PROMPT : rawSysText.trim();
  if (sysText) {
    messages.push({ role: "system", content: sysText });
  }
  messages.push(...slicedMessages);

  const declarations = geminiPayload?.tools?.[0]?.function_declarations;
  const tools = Array.isArray(declarations)
    ? declarations.map((decl: any) => ({
        type: "function",
        function: {
          name: decl.name,
          description: String(decl.description || "").split(".")[0].slice(0, 80),
          parameters: normalizeSchemaTypes(decl.parameters || { type: "object", properties: {} }),
        },
      }))
    : undefined;

  const requestedTokens = geminiPayload?.generationConfig?.maxOutputTokens ?? 1024;
  const out: Record<string, any> = {
    model,
    messages,
    temperature: Math.min(geminiPayload?.generationConfig?.temperature ?? 0.7, 0.8),
    max_tokens: Math.max(requestedTokens, 1536),
  };
  if (tools && tools.length > 0) {
    out.tools = tools;
    out.tool_choice = "auto";
  }
  return out;
}

function convertOpenAiToGeminiResponse(openAiData: any): any {
  const message = openAiData?.choices?.[0]?.message;
  if (!message) return null;

  const parts: any[] = [];
  if (Array.isArray(message.tool_calls) && message.tool_calls.length > 0) {
    const first = message.tool_calls[0];
    let args: Record<string, any> = {};
    try {
      args =
        typeof first.function?.arguments === "string"
          ? JSON.parse(first.function.arguments || "{}")
          : first.function?.arguments || {};
    } catch {
      args = {};
    }
    parts.push({ functionCall: { name: first.function?.name, args } });
  } else if (message.content) {
    const cleaned = String(message.content)
      .replace(/<think>[\s\S]*?<\/think>/gi, "")
      .trim();
    if (cleaned) {
      parts.push({ text: cleaned });
    }
  }

  if (parts.length === 0) return null;
  return { candidates: [{ content: { role: "model", parts } }] };
}

/**
 * Fallback OpenAI-compatible para `geminiGenerateProxy` usando chaves do servidor.
 */
export async function callFreeAiFallbackServer(geminiPayload: any): Promise<any | null> {
  const providers: ServerProvider[] = [];
  const groqKey = (process.env.GROQ_API_KEY || "").trim();
  if (groqKey) {
    providers.push({
      id: "groq",
      url: "https://api.groq.com/openai/v1/chat/completions",
      models: ["openai/gpt-oss-120b", "openai/gpt-oss-20b", "qwen/qwen3.8-27b"],
      apiKey: groqKey,
    });
  }
  const cerebrasKey = (process.env.CEREBRAS_API_KEY || "").trim();
  if (cerebrasKey) {
    providers.push({
      id: "cerebras",
      url: "https://api.cerebras.ai/v1/chat/completions",
      models: ["llama-3.3-70b", "llama3.1-8b"],
      apiKey: cerebrasKey,
    });
  }
  const openRouterKey = (process.env.OPENROUTER_API_KEY || "").trim();
  if (openRouterKey) {
    providers.push({
      id: "openrouter",
      url: "https://openrouter.ai/api/v1/chat/completions",
      models: ["openrouter/free"],
      apiKey: openRouterKey,
      extraHeaders: {
        "HTTP-Referer": "https://avltelecom.com.br",
        "X-Title": "AVL Telecom App",
      },
    });
  }

  const hasToolHistory =
    Array.isArray(geminiPayload?.contents) &&
    geminiPayload.contents.some((c: any) => c?.role === "function");

  for (const provider of providers) {
    const headers = {
      "Content-Type": "application/json",
      Authorization: `Bearer ${provider.apiKey}`,
      ...(provider.extraHeaders || {}),
    };
    for (const model of provider.models) {
      try {
        const body = convertGeminiPayloadToOpenAi(geminiPayload, model);
        const res = await axios.post(provider.url, body, { headers, timeout: 40000 });
        const converted = convertOpenAiToGeminiResponse(res.data);
        if (converted) return converted;
      } catch (err: any) {
        const status = err?.response?.status;
        if ((status === 400 || status === 413) && geminiPayload?.tools && !hasToolHistory) {
          try {
            const noToolsBody = convertGeminiPayloadToOpenAi(
              { ...geminiPayload, tools: undefined },
              model
            );
            const retryRes = await axios.post(provider.url, noToolsBody, {
              headers,
              timeout: 40000,
            });
            const retryConverted = convertOpenAiToGeminiResponse(retryRes.data);
            if (retryConverted) return retryConverted;
          } catch {
            // Segue para próximo modelo/provedor
          }
        }
        console.warn(`⚠️ [Proxy AI] ${provider.id} [${model}] falhou:`, status || err?.message);
      }
    }
  }
  return null;
}
