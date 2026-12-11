import { httpsCallable } from "firebase/functions";
import { functions } from "@/config/firebase";
import { Message } from "@/types/dashboard";

export interface AiStagedPdfPayload {
  url: string;
  name: string;
  mimeType: string;
  invoiceId?: string;
  caption?: string;
}

interface AiChatRequest {
  messages: Array<{ content: string; isAdmin: boolean; user?: string }>;
  clientName: string;
  contextInfo?: string;
  mode?: "autonomous" | "copilot";
  chatId?: string;
  clientPhone?: string;
}

export interface AiChatResponse {
  text: string;
  provider?: "groq" | "gemini";
  model?: string;
  stagedPdf?: AiStagedPdfPayload;
}

export interface AiGenerateOptions {
  contextInfo?: string;
  mode?: "autonomous" | "copilot";
  chatId?: string;
  clientPhone?: string;
}

/**
 * Encaminha o chat do assistente "Josué" e do Copiloto IA para a Cloud Function autenticada (aiChatJosue),
 * usando Groq como motor primário no servidor (com fallback Gemini) e Function Calling ISPFY.
 */
export const aiService = {
  generateResponseDetailed: async (
    messages: Message[],
    clientName: string,
    options?: AiGenerateOptions
  ): Promise<AiChatResponse> => {
    try {
      const callable = httpsCallable<AiChatRequest, AiChatResponse>(
        functions,
        "aiChatJosue"
      );
      const serialized = messages
        .filter((m) => !m.isPrivate)
        .slice(-15)
        .map((m) => ({
          content: m.content || "",
          isAdmin: Boolean(m.isAdmin),
          user: m.user || undefined,
        }));

      const result = await callable({
        messages: serialized,
        clientName,
        contextInfo: options?.contextInfo,
        mode: options?.mode,
        chatId: options?.chatId,
        clientPhone: options?.clientPhone,
      });

      if (result.data?.text) {
        return {
          text: result.data.text,
          provider: result.data.provider,
          model: result.data.model,
          ...(result.data.stagedPdf ? { stagedPdf: result.data.stagedPdf } : {}),
        };
      }

      return {
        text: "Puxa, deu um tilt aqui no meu sistema... 😵 Pode repetir o que você precisa? O Josué aqui está pronto para tentar de novo!",
      };
    } catch (error: unknown) {
      console.error("❌ Erro no Josué IA:", error);
      const msg = error instanceof Error ? error.message : String(error || "");
      if (msg.includes("503") || msg.includes("429")) {
        return {
          text: "Puxa, meus servidores estão passando por uma instabilidade momentânea (muito movimento hoje!). Você poderia mandar um 'Oi' de novo daqui a um minutinho? 🙏",
        };
      }
      return {
        text: "Puxa, deu um tilt aqui no meu sistema... 😵 Pode repetir o que você precisa? O Josué aqui está pronto para tentar de novo!",
      };
    }
  },

  generateResponse: async (
    messages: Message[],
    clientName: string,
    options?: AiGenerateOptions
  ): Promise<string> => {
    const res = await aiService.generateResponseDetailed(messages, clientName, options);
    return res.text;
  },
};
