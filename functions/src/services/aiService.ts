import { GoogleGenerativeAI } from "@google/generative-ai";
import {
  groqChatCompletion,
  hasGroqConfigured,
  sanitizeGroqReplyText,
} from "./groqClient";

export type Intent = "request_invoice" | "human_support" | "other" | "greeting";

export interface AiResponse {
  intent: Intent;
  explanation: string;
  data?: {
    cpf_cnpj?: string;
  };
}

function parseJsonSafe(raw: string): Record<string, any> {
  const cleaned = String(raw || "")
    .replace(/```json/gi, "")
    .replace(/```/g, "")
    .trim();
  const firstBrace = cleaned.indexOf("{");
  const lastBrace = cleaned.lastIndexOf("}");
  const slice =
    firstBrace !== -1 && lastBrace > firstBrace
      ? cleaned.slice(firstBrace, lastBrace + 1)
      : cleaned;
  return JSON.parse(slice);
}

export class AiService {
  private genAI: GoogleGenerativeAI | null = null;
  private model: any = null;

  constructor(geminiApiKey?: string) {
    const cleanKey = geminiApiKey?.trim() || process.env.GEMINI_API_KEY?.trim();
    if (cleanKey) {
      this.genAI = new GoogleGenerativeAI(cleanKey);
      this.model = this.genAI.getGenerativeModel({ model: "gemini-2.5-flash" });
    }
  }

  private async runJsonPrompt(
    systemPrompt: string,
    userPrompt: string,
    fast: boolean,
    maxTokens: number
  ): Promise<string> {
    if (hasGroqConfigured()) {
      try {
        const res = await groqChatCompletion({
          fast,
          jsonMode: true,
          temperature: fast ? 0.1 : 0.4,
          maxTokens,
          messages: [
            { role: "system", content: systemPrompt },
            { role: "user", content: userPrompt },
          ],
        });
        if (res.content) {
          return res.content;
        }
      } catch (groqErr: any) {
        console.warn(
          `⚠️ [AiService] Groq falhou (${groqErr?.message || groqErr}), tentando fallback Gemini...`
        );
      }
    }

    if (this.model) {
      const result = await this.model.generateContent(`${systemPrompt}\n\n${userPrompt}`);
      const response = await result.response;
      return response.text();
    }

    throw new Error("Nenhum provedor de IA (Groq/Gemini) disponível no servidor.");
  }

  async detectIntent(message: string): Promise<AiResponse> {
    const systemPrompt = `Você é um classificador de intenções do atendimento de um provedor de internet (AVL Telecom).
Analise a mensagem do cliente e retorne APENAS um JSON válido no formato:
{
  "intent": "request_invoice" | "human_support" | "greeting" | "other",
  "explanation": "breve explicação",
  "data": {
    "cpf_cnpj": "apenas números se encontrado, ou string vazia"
  }
}

Categorias:
- "request_invoice": O cliente quer boleto, fatura, segunda via, pagamento, código pix, código de barras.
- "human_support": O cliente quer falar com atendente, suporte técnico, reclamação, lentidão, queda ou problema de sinal.
- "greeting": Apenas saudação (oi, olá, bom dia, boa tarde, boa noite).
- "other": Outros assuntos.`;

    const userPrompt = `Mensagem do cliente: "${message}"`;

    try {
      const text = await this.runJsonPrompt(systemPrompt, userPrompt, true, 350);
      const parsed = parseJsonSafe(text);
      const validIntents: Intent[] = [
        "request_invoice",
        "human_support",
        "greeting",
        "other",
      ];
      const intent: Intent = validIntents.includes(parsed.intent)
        ? parsed.intent
        : "other";
      return {
        intent,
        explanation: String(parsed.explanation || ""),
        data: parsed.data?.cpf_cnpj
          ? { cpf_cnpj: String(parsed.data.cpf_cnpj).replace(/\D/g, "") }
          : undefined,
      };
    } catch (error) {
      console.error("Erro no AiService detectIntent:", error);
      return { intent: "other", explanation: "Erro ao processar IA" };
    }
  }

  async answerGeneralQuestion(
    message: string,
    clientName?: string
  ): Promise<{ response: string; shouldEscalate: boolean }> {
    const nameIntro = clientName ? `O nome do cliente é ${clientName}. ` : "";

    const systemPrompt = `Você é a ARIA, assistente virtual inteligente da AVL Telecom, um provedor de internet de alta velocidade em fibra óptica.
Responda à mensagem do cliente de forma simpática, prestativa e profissional em português do Brasil.

${nameIntro}

### Informações sobre a AVL Telecom:
- Serviços: Planos de internet banda larga residencial e corporativa via fibra óptica ultrarrápida (FTTH).
- Diferenciais: Fibra óptica de ponta a ponta, estabilidade de conexão, suporte rápido e atendimento humanizado.
- Horário de Atendimento Humano: Segunda a Sexta das 08h às 20h, e Sábados das 08h às 18h. Aos domingos e feriados, plantão para casos graves de queda de sinal.
- Formas de Pagamento: PIX (baixa automática imediata), boleto bancário e cartão.
- Desbloqueio de Confiança: Clientes bloqueados por atraso podem liberar o sinal temporariamente por 3 dias (Desbloqueio de Confiança), disponível no menu principal (opção 3).
- Aplicativo Mobile (Pre-Mix): Aplicativo onde clientes cadastrados concorrem a sorteios de prêmios mensais.

### Diretrizes de Resposta:
1. Use o nome do cliente se fornecido. Mantenha tom profissional, prestativo e caloroso, com emojis moderados.
2. Responda diretamente e em parágrafos curtos.
3. Se o cliente solicitar falar com um atendente/suporte humano ou reclamar de problema técnico específico, defina "shouldEscalate" como true.
4. Se a pergunta exigir dados restritos do contrato/fatura não disponíveis aqui, diga que vai transferir para o suporte humano e defina "shouldEscalate" como true.
5. Para dúvidas gerais sobre planos ou funcionamento, responda e defina "shouldEscalate" como false.
6. Se perguntar sobre fatura/boleto/2ª via, oriente a usar a opção 1 do menu ("Minha Fatura") e defina "shouldEscalate" como false.

Responda APENAS com um JSON válido contendo:
{
  "response": "sua resposta formatada para WhatsApp (use *negrito* simples, nunca asteriscos duplos)",
  "shouldEscalate": true ou false
}`;

    const userPrompt = `Mensagem do cliente: "${message}"`;

    try {
      const text = await this.runJsonPrompt(systemPrompt, userPrompt, false, 700);
      const parsed = parseJsonSafe(text);
      const reply = parsed.response
        ? sanitizeGroqReplyText(String(parsed.response), true)
        : "Entendi. Vou te passar para um de nossos especialistas. Aguarde um instante.";

      return {
        response: reply,
        shouldEscalate:
          typeof parsed.shouldEscalate === "boolean" ? parsed.shouldEscalate : true,
      };
    } catch (error) {
      console.error("Erro no AiService answerGeneralQuestion:", error);
      return {
        response:
          "Entendi. Vou transferir você para um atendente para te ajudar melhor. Aguarde um momento. 🎧",
        shouldEscalate: true,
      };
    }
  }
}
