import * as functions from "firebase-functions/v1";
import * as admin from "firebase-admin";
import axios from "axios";
import { GoogleGenerativeAI, SchemaType } from "@google/generative-ai";
import { verifyAuth } from "./config/auth";
import { getIspfyConfig } from "./config/env";
import { IspfyBackendService, formatCpfCnpjMask, normalizeDigits } from "./ispfyBackendService";
import { findClientOnuSummaryForAi, type SmartOltAiMatchSummary } from "./smartOltProxy";
import {
  fetchUnifiedOpenInvoices,
  persistAndBuildInvoicePdf,
  type ResolvedClientInvoice,
} from "./services/invoicePdfServer";
import { sendZapiButtonPix, sendZapiDocument } from "./zapiSuite";
import {
  groqChatCompletion,
  hasGroqConfigured,
  sanitizeGroqReplyText,
  type GroqChatMessage,
  type GroqToolDefinition,
} from "./services/groqClient";
import { callFreeAiFallbackServer } from "./services/openAiBridge";

if (admin.apps.length === 0) {
  admin.initializeApp();
}

const GEMINI_MODEL = "gemini-2.5-flash";

type CopyTaskType =
  | "billing"
  | "blocked"
  | "bulk_campaign"
  | "financial_analysis"
  | "financial_copilot_brief"
  | "financial_qa"
  | "individual_debt";

interface CopyTaskSpec {
  temperature: number;
  maxOutputTokens: number;
  trimQuotes: boolean;
  jsonMode?: boolean;
  buildPrompt: (payload: Record<string, any>) => string;
}

function getOptionalGeminiKey(): string | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  return apiKey && apiKey.length > 10 ? apiKey : null;
}

function requireAnyAiProvider(): void {
  if (!hasGroqConfigured() && !getOptionalGeminiKey()) {
    throw new functions.https.HttpsError(
      "failed-precondition",
      "Nenhuma chave de IA configurada no servidor (GROQ_API_KEY ou GEMINI_API_KEY)."
    );
  }
}

function getIspfyService(): IspfyBackendService {
  const { host, token } = getIspfyConfig();
  return new IspfyBackendService(host, token);
}

function formatDateIso(date: Date): string {
  return date.toISOString().split("T")[0];
}

function formatKbytesToReadable(kbytes: unknown): string {
  const kb = Number(kbytes || 0);
  if (!Number.isFinite(kb) || kb <= 0) return "0 MB";
  if (kb >= 1024 * 1024) {
    return `${(kb / (1024 * 1024)).toFixed(2)} GB`;
  }
  return `${(kb / 1024).toFixed(2)} MB`;
}

function buildBillingPrompt(params: Record<string, any>): string {
  const nomeCliente = String(params.nomeCliente || "");
  const valor = String(params.valor || "");
  const dataVencimento = String(params.dataVencimento || "");
  const diasAtraso = Number(params.diasAtraso || 0);
  const linkBoleto = String(params.linkBoleto || "");
  const primeiroNome = nomeCliente.trim().split(" ")[0] || "Cliente";

  let situacao = "";
  if (diasAtraso > 0) {
    situacao = `A fatura está em atraso há ${diasAtraso} dia${diasAtraso > 1 ? "s" : ""}`;
  } else if (diasAtraso === 0) {
    situacao = "A fatura vence HOJE";
  } else {
    const diasRestantes = Math.abs(diasAtraso);
    situacao = `A fatura vence em ${diasRestantes} dia${diasRestantes > 1 ? "s" : ""}`;
  }

  let tom = "amigável e leve";
  if (diasAtraso > 5) {
    tom = "sério, formal, mas educado e profissional";
  } else if (diasAtraso > 0) {
    tom = "educado, gentil, focado em resolver um possível esquecimento";
  } else if (diasAtraso === 0) {
    tom = "animado e prestativo, como um lembrete amigável do dia";
  } else {
    tom = "agradecido e atencioso, valorizando a antecipação";
  }

  return `Você é um(a) Assistente de Sucesso do Cliente da "AVL Telecom", focado(a) em garantir a melhor experiência para os assinantes de internet.
Sua missão é escrever UMA única mensagem de WhatsApp cobrando o cliente ${nomeCliente}.

CONTEXTO:
- Nome: ${primeiroNome}
- Valor: *${valor}*
- Vencimento: *${dataVencimento}*
- Situação: ${situacao}
- Tom exigido: ${tom}

REGRAS ESTRITAS:
1. Comece com uma saudação calorosa e chame pelo nome (${primeiroNome}).
2. Escreva o valor e a data de vencimento obrigatoriamente.
3. Adapte a mensagem para a situação e o tom exigido. Use gatilhos mentais de reciprocidade (mostrar que valorizamos o cliente) e escassez/urgência (para evitar cortes, se estiver muito atrasado).
4. Varie a mensagem para que cada cliente sinta que foi escrita exclusivamente para ele.
5. A PENÚLTIMA linha da sua mensagem OBRIGATORIAMENTE DEVE SER EXATAMENTE O TEXTO ABAIXO:
${linkBoleto}

6. A ÚLTIMA linha da sua mensagem DEVE SER EXATAMENTE:
_Mensagem automática gerada por IA. Equipe AVL Telecom_`;
}

function buildBlockedPrompt(params: Record<string, any>): string {
  const nomeCliente = String(params.nomeCliente || "");
  const dataVencimento = String(params.dataVencimento || "");
  const totalFaturas = Number(params.totalFaturas || 1);
  const valorTotal = String(params.valorTotal || "");
  const linkBoleto = params.linkBoleto ? String(params.linkBoleto) : "";
  const primeiroNome = nomeCliente.trim().split(" ")[0] || "Cliente";

  const faturasInfo = totalFaturas > 1
    ? `${totalFaturas} faturas em aberto com um total de *${valorTotal}*, sendo a mais antiga com vencimento em *${dataVencimento}*`
    : `1 fatura em aberto no valor de *${valorTotal}* com vencimento em *${dataVencimento}*`;

  const linkLinha = linkBoleto
    ? `\n- Se desejar pagar pelo link direto: ${linkBoleto}`
    : "";

  return `Você é um atendente da AVL Telecom. Gere UMA mensagem de WhatsApp para um cliente cuja internet foi BLOQUEADA por inadimplência.

REGRAS OBRIGATÓRIAS:
1. Tom: Empático, humano e firme. Nunca agressivo ou robótico.
2. DEVE mencionar claramente que a internet está bloqueada por fatura(s) em atraso.
3. DEVE mencionar o número de faturas e o valor total: ${faturasInfo}.
4. Comprimento: Curto e direto (4 a 6 linhas).
5. Gênero: Analise "${primeiroNome}" para adaptar flexões (ex: "Fica tranquilo" vs "Fica tranquila").
6. NUNCA use asteriscos duplos (**texto**). Use apenas *texto* para WhatsApp.
7. Inclua 1 a 2 emojis no máximo.
8. Ação esperada: Peça para responder a mensagem ou usar o link para regularizar e reativar a internet.
9. Use um toque de humor leve e moderado (ex: "queremos te ver navegando de novo e não apenas nas ondas do mar"), mas mantenha o respeito.
10. Varie bem o texto para que não pareça repetitivo.
11. NUNCA encurte ou altere o link de pagamento. Ele deve ser escrito OBRIGATORIAMENTE por extenso exatamente como fornecido.
12. Assine como um nome humano (ex: Estela, Josué, Luan) seguido de " – AVL Telecom".
${linkBoleto ? "13. DEVE incluir o link de pagamento na penúltima linha exatamente assim: 👉 Link para pagamento: " + linkBoleto : "13. NÃO inclua link de pagamento. O cliente deve responder para ser atendido."}
14. A ÚLTIMA linha da sua mensagem DEVE SER EXATAMENTE: "_Mensagem automática gerada por IA. Att, [Nome] – AVL Telecom_"
15. NUNCA PARE DE ESCREVER NO MEIO DA FRASE. Você DEVE terminar a mensagem com a assinatura completa acima.

ESTRUTURA DESEJADA:
{Saudação}, ${primeiroNome}! {Emoji}

{Explicação do bloqueio + ${faturasInfo}}.

{Instrução de como regularizar${linkBoleto ? " (link abaixo + responder a mensagem)" : " (responder a mensagem)"}}.
${linkBoleto ? "👉 Link para pagamento: " + linkBoleto + "\n" : ""}
_Mensagem automática gerada por IA. Att, Nome do Atendente – AVL Telecom_

DADOS DO CLIENTE:
- Nome: ${nomeCliente}${linkLinha}
- Situação financeira: ${faturasInfo}

Retorne APENAS a mensagem final formatada.`;
}

function formatFinancialContextBlock(params: Record<string, any>): string {
  const period = String(params.period || "últimos 30 dias");
  const selectedWallet = String(params.selectedWallet || "Todas as Carteiras");
  const inflow = String(params.inflow || "R$ 0,00");
  const outflow = String(params.outflow || "R$ 0,00");
  const balance = String(params.balance || inflow);
  const debtTotal = String(params.debtTotal || "R$ 0,00");
  const todayRevenue = params.todayRevenue ? String(params.todayRevenue) : undefined;
  const todayCount = params.todayCount !== undefined ? Number(params.todayCount) : undefined;
  const monthRevenue = params.monthRevenue ? String(params.monthRevenue) : undefined;
  const monthCount = params.monthCount !== undefined ? Number(params.monthCount) : undefined;
  const openDueThisMonth = params.openDueThisMonth ? String(params.openDueThisMonth) : undefined;
  const projectedMonthRevenue = params.projectedMonthRevenue
    ? String(params.projectedMonthRevenue)
    : undefined;
  const monthCollectionRate =
    params.monthCollectionRate !== undefined ? Number(params.monthCollectionRate) : undefined;
  const dailyAverage = params.dailyAverage ? String(params.dailyAverage) : undefined;
  const averageTicketPaid = params.averageTicketPaid
    ? String(params.averageTicketPaid)
    : undefined;
  const totalOpen = params.totalOpen ? String(params.totalOpen) : undefined;
  const countOpen = params.countOpen !== undefined ? Number(params.countOpen) : undefined;
  const countOverdue = params.countOverdue !== undefined ? Number(params.countOverdue) : undefined;
  const overdueClientsCount =
    params.overdueClientsCount !== undefined ? Number(params.overdueClientsCount) : undefined;
  const activeContractsCount =
    params.activeContractsCount !== undefined ? Number(params.activeContractsCount) : undefined;
  const delinquencyRate =
    params.delinquencyRate !== undefined ? Number(params.delinquencyRate) : undefined;

  const wallets = Array.isArray(params.walletsBreakdown) ? params.walletsBreakdown : [];
  const walletsText =
    wallets.length > 0
      ? wallets
          .map(
            (w: any) =>
              `- ${w.name}: ${w.total} (${w.sharePercent ?? 0}% | ${w.count ?? 0} baixas | Hoje: ${w.today || "R$ 0,00"})`
          )
          .join("\n")
      : "- Sem detalhamento por carteira informado";

  const topDebtors = Array.isArray(params.topDebtors) ? params.topDebtors : [];
  const debtorsText =
    topDebtors.length > 0
      ? topDebtors
          .map((d: any, idx: number) => {
            const extra: string[] = [];
            if (d.qtdFaturas) extra.push(`${d.qtdFaturas} fat.`);
            if (d.maxDaysOverdue !== undefined) extra.push(`${d.maxDaysOverdue}d atraso`);
            if (d.oldestDueDate) extra.push(`desde ${d.oldestDueDate}`);
            return `${idx + 1}. ${d.nome}: *${d.valor}*${extra.length ? ` (${extra.join(", ")})` : ""}`;
          })
          .join("\n")
      : "- Nenhum devedor listado";

  const peakDay = params.peakDay ? `${params.peakDay.date} (${params.peakDay.value})` : undefined;

  const lines = [
    `VISÃO SELECIONADA: ${selectedWallet} | Período: ${period}`,
    `CAIXA NO PERÍODO -> Entradas: *${inflow}* | Saídas registradas: *${outflow}* | Saldo: *${balance}*`,
  ];
  if (dailyAverage || averageTicketPaid || peakDay) {
    lines.push(
      `RITMO DE CAIXA -> Média diária: ${dailyAverage || "N/D"} | Ticket médio pago: ${averageTicketPaid || "N/D"}${peakDay ? ` | Dia pico: ${peakDay}` : ""}`
    );
  }
  if (monthRevenue || todayRevenue) {
    lines.push(
      `MÊS & HOJE -> Recebido Hoje: ${todayRevenue || "N/D"} (${todayCount ?? 0} pgto) | Recebido no Mês: ${monthRevenue || "N/D"} (${monthCount ?? 0} baixas)`
    );
  }
  if (openDueThisMonth || projectedMonthRevenue || monthCollectionRate !== undefined) {
    lines.push(
      `PROJEÇÃO DO MÊS -> A vencer/aberto no mês: ${openDueThisMonth || "N/D"} | Taxa recebimento mês: ${monthCollectionRate !== undefined ? `${monthCollectionRate.toFixed(1)}%` : "N/D"} | Projeção ritmo atual fim do mês: ${projectedMonthRevenue || "N/D"}`
    );
  }
  lines.push(
    `CARTEIRA & INADIMPLÊNCIA -> Total a receber: ${totalOpen || "N/D"} (${countOpen ?? 0} títulos) | Inadimplência vencida: *${debtTotal}* (${countOverdue ?? 0} títulos em ${overdueClientsCount ?? "?"} clientes)${activeContractsCount ? ` | Contratos ativos: ${activeContractsCount} | Taxa inadimplência base: ${delinquencyRate?.toFixed(1) ?? "?"}%` : ""}`
  );

  return `${lines.join("\n")}\n\nCARTEIRAS BANCÁRIAS:\n${walletsText}\n\nPRINCIPAIS DEVEDORES ATIVOS:\n${debtorsText}`;
}

function buildFinancialAnalysisPrompt(params: Record<string, any>): string {
  const contextBlock = formatFinancialContextBlock(params);

  return `Você é o Diretor Financeiro (CFO) e Consultor Estratégico da AVL Telecom (provedor de internet ISP). Analise os dados REAIS abaixo do ISPFY e entregue um relatório executivo conciso, cirúrgico e acionável para o gestor (Niall) enviar ou ler no WhatsApp.

${contextBlock}

REGRAS ESTRITAS:
1. Saudação breve e natural ("Fala, Niall!"). Use EXCLUSIVAMENTE os números reais fornecidos acima; NUNCA invente ou chute cifras não informadas.
2. Estruture em 4 blocos curtos com emojis moderados:
   - 📊 *Raio-X do Caixa & Ritmo*: comente entradas, média diária, hoje vs mês e distribuição entre carteiras (PIX vs Boleto Próprio se aplicável).
   - 🎯 *Projeção de Fechamento*: avalie quanto ainda tem em aberto no mês vs ritmo diário.
   - 🚨 *Risco & Pareto de Inadimplência*: indique o peso dos top inadimplentes sobre a dívida vencida e priorize quem cobrar primeiro (maiores valores x dias em atraso).
   - ⚡ *Plano de Ação Imediato (Top 3)*: 3 ações práticas e numéricas para as próximas 24-48h.
3. Formatação WhatsApp: use asteriscos simples (*texto*) para negrito. Sem tabelas Markdown pesadas.
4. Assinatura final: "_Análise CFO inteligente gerada por IA • AVL Telecom_"

Retorne APENAS o texto final.`;
}

function buildFinancialCopilotBriefPrompt(params: Record<string, any>): string {
  const contextBlock = formatFinancialContextBlock(params);

  return `Você é o CFO Digital da AVL Telecom analisando o painel financeiro do ISPFY em tempo real.
Use EXCLUSIVAMENTE os dados reais abaixo (não invente números ou clientes inexistentes):

${contextBlock}

Retorne UM ÚNICO OBJETO JSON válido, sem markdown, sem crases, exatamente com este schema:
{
  "healthScore": number (0 a 100, avaliando saúde de recebimento no mês, ritmo diário e peso da inadimplência sobre a carteira),
  "healthStatus": "saudavel" | "atencao" | "critico",
  "headline": string (1 frase executiva direta de até 140 caracteres com o diagnóstico principal),
  "insights": [
    {
      "title": string (título curto, max 42 chars),
      "detail": string (explicação prática com base nos números reais, max 160 chars),
      "impactLabel": string (ex: "Pareto 48%", "+R$ 2.100", "EfiBank 71%"),
      "priority": "alta" | "media" | "oportunidade"
    }
  ] (exatamente 3 itens),
  "recommendedActions": [
    {
      "label": string (botão/ação curta, max 38 chars),
      "reason": string (por quê, max 110 chars),
      "promptSeed": string (pergunta detalhada que o gestor faria ao CFO IA ao clicar neste card)
    }
  ] (exatamente 3 itens)
}`;
}

function buildFinancialQaPrompt(params: Record<string, any>): string {
  const contextBlock = formatFinancialContextBlock(params.metricsContext || params);
  const question = String(params.question || "").trim();
  const history = Array.isArray(params.history) ? params.history.slice(-6) : [];
  const historyBlock =
    history.length > 0
      ? `\nHISTÓRICO RECENTE DA CONVERSA:\n${history
          .map((m: any) => `${m.role === "assistant" ? "CFO IA" : "Gestor"}: ${String(m.content || "")}`)
          .join("\n")}\n`
      : "";

  return `Você é o Diretor Financeiro (CFO) com IA da AVL Telecom (provedor de internet fibra). Responda à pergunta do gestor usando SOMENTE os dados reais atuais do ISPFY abaixo. Nunca invente clientes, valores ou datas. Quando fizer contas (metas, porcentagens, cenários de recuperação), mostre a conta de forma simples e objetiva.

DADOS REAIS DO PAINEL NESTE MOMENTO:
${contextBlock}
${historyBlock}
PERGUNTA DO GESTOR:
"${question}"

DIRETRIZES DE RESPOSTA:
- Seja direto, prático e orientado a decisão (máximo ~220 palavras, salvo se pedir script/lista detalhada).
- Se o gestor pedir meta de recuperação, nomeie exatamente os clientes críticos da lista acima com valores e dias em atraso até bater a meta.
- Se pedir estratégia (acordo, bloqueio, PIX vs boleto, projeção), baseie-se nos números reais de carteiras, média diária e atraso.
- Use *negrito* simples para números importantes e bullet points limpos.`;
}

function buildIndividualDebtPrompt(params: Record<string, any>): string {
  const nomeCliente = String(params.nomeCliente || "");
  const valorOriginal = String(params.valorOriginal || "");
  const diasAtraso = Number(params.diasAtraso || 0);
  const dataVencimento = String(params.dataVencimento || "");
  const qtdFaturas = Number(params.qtdFaturas || 1);
  const tone = String(params.tone || "amigavel");
  const linkBoleto = params.linkBoleto ? String(params.linkBoleto) : undefined;
  const pixCopiaCola = params.pixCopiaCola ? String(params.pixCopiaCola) : undefined;
  const primeiroNome = nomeCliente.trim().split(" ")[0] || "Cliente";

  const toneDirective =
    tone === "acordo"
      ? "Tom conciliador e facilitador: ofereça ajuda para negociar ou parcelar e evitar bloqueio da conexão, mantendo cordialidade."
      : tone === "firme"
      ? "Tom sério, educado e objetivo (aviso pré-suspensão): deixe claro que há risco de suspensão automática do sinal caso não seja regularizado hoje, mas mantendo respeito."
      : "Tom muito humano, amigável e leve, como quem manda um recado rápido no WhatsApp ('sabemos que na correria acaba passando batido...').";

  const invoiceInfo =
    qtdFaturas > 1
      ? `${qtdFaturas} faturas em aberto totalizando *${valorOriginal}* (a mais antiga venceu em *${dataVencimento}*, há *${diasAtraso}* dias)`
      : `uma fatura de *${valorOriginal}* vencida em *${dataVencimento}* (há *${diasAtraso}* dias)`;

  const paymentRules: string[] = [];
  if (pixCopiaCola) {
    paymentRules.push(`Inclua o código PIX Copia e Cola exatamente sem alterar caracteres:\n${pixCopiaCola}`);
  }
  if (linkBoleto) {
    paymentRules.push(`Inclua o link do boleto/fatura exatamente como enviado: ${linkBoleto}`);
  }

  return `Gere uma mensagem de WhatsApp ÚNICA para o assinante ${nomeCliente} da AVL Telecom sobre ${invoiceInfo}.

REGRAS:
1. ${toneDirective}
2. NUNCA pareça um robô de cobrança genérico.
3. Comece chamando pelo primeiro nome: ${primeiroNome}.
4. Obrigatoriamente informe o valor (*${valorOriginal}*) e o vencimento (*${dataVencimento}*).
5. ${paymentRules.length > 0 ? paymentRules.join("\n6. ") : "Convide o cliente a responder a mensagem caso precise do código PIX ou segunda via."}
${paymentRules.length > 0 ? "7." : "6."} Assinatura final exata: "_Atenciosamente, Financeiro AVL Telecom_"

Retorne APENAS o texto da mensagem.`;
}

function buildBulkCampaignPrompt(params: Record<string, any>): string {
  const objective = String(params.objective || "").trim();
  const tone = String(params.tone || "amigavel").trim();
  const audienceLabel = String(params.audienceLabel || "clientes ativos").trim();

  const toneRule =
    tone === "urgente"
      ? "Tom direto, claro e de atenção imediata (ex: manutenção emergencial ou aviso importante), sem alarmismo."
      : tone === "promocional"
        ? "Tom convidativo, animado e atrativo, destacando benefício claro sem parecer spam."
        : tone === "informativo"
          ? "Tom institucional, limpo, objetivo e confiável."
          : "Tom caloroso, próximo e humano, com linguagem natural do dia a dia.";

  return `Você é especialista em comunicação WhatsApp da AVL Telecom (provedor de internet fibra).
Crie UM modelo de comunicado em massa para enviar ao público: ${audienceLabel}.

OBJETIVO DO COMUNICADO:
"${objective}"

REGRAS ESTRITAS:
1. ${toneRule}
2. Use a variável {{primeiro_nome}} na saudação (ex: "{Olá|Oi}, {{primeiro_nome}}!").
3. Inclua variações leves em SpinTax no formato {opção 1|opção 2} em 2 ou 3 trechos para reduzir risco de bloqueio anti-spam no WhatsApp.
4. Use formatação simples do WhatsApp (*negrito*) apenas em 1 ou 2 destaques.
5. Mantenha curto e fácil de ler no celular (3 a 5 blocos curtos).
6. Finalize com "_Equipe AVL Telecom_".

Retorne APENAS o texto do modelo pronto.`;
}

const COPY_TASK_SPECS: Record<CopyTaskType, CopyTaskSpec> = {
  billing: {
    temperature: 0.7,
    maxOutputTokens: 2048,
    trimQuotes: true,
    buildPrompt: buildBillingPrompt,
  },
  blocked: {
    temperature: 0.2,
    maxOutputTokens: 1500,
    trimQuotes: true,
    buildPrompt: buildBlockedPrompt,
  },
  bulk_campaign: {
    temperature: 0.75,
    maxOutputTokens: 900,
    trimQuotes: true,
    buildPrompt: buildBulkCampaignPrompt,
  },
  financial_analysis: {
    temperature: 0.55,
    maxOutputTokens: 1400,
    trimQuotes: false,
    buildPrompt: buildFinancialAnalysisPrompt,
  },
  financial_copilot_brief: {
    temperature: 0.3,
    maxOutputTokens: 1200,
    trimQuotes: false,
    jsonMode: true,
    buildPrompt: buildFinancialCopilotBriefPrompt,
  },
  financial_qa: {
    temperature: 0.45,
    maxOutputTokens: 1100,
    trimQuotes: false,
    buildPrompt: buildFinancialQaPrompt,
  },
  individual_debt: {
    temperature: 0.8,
    maxOutputTokens: 900,
    trimQuotes: false,
    buildPrompt: buildIndividualDebtPrompt,
  },
};

/**
 * Proxy autenticado para geração de mensagens e análises financeiras via Groq (primário) / Gemini (fallback).
 */
export const aiGenerateCopy = functions
  .runWith({ secrets: ["GEMINI_API_KEY"], timeoutSeconds: 60 })
  .https.onCall(async (data, context) => {
    verifyAuth(context);

    const task = data?.task as CopyTaskType;
    const payload = (data?.payload || {}) as Record<string, any>;
    const spec = COPY_TASK_SPECS[task];

    if (!spec) {
      throw new functions.https.HttpsError(
        "invalid-argument",
        "Tipo de tarefa de IA inválido."
      );
    }

    requireAnyAiProvider();
    const prompt = spec.buildPrompt(payload);

    // 1. Motor primário: Groq (baixa latência)
    if (hasGroqConfigured()) {
      try {
        const res = await groqChatCompletion({
          messages: [{ role: "user", content: prompt }],
          temperature: spec.temperature,
          maxTokens: spec.maxOutputTokens,
          jsonMode: Boolean(spec.jsonMode),
        });
        if (res.content) {
          const text = spec.trimQuotes
            ? res.content.replace(/^["']|["']$/g, "")
            : res.content;
          return { text, provider: "groq", model: res.model };
        }
      } catch (groqError: any) {
        console.warn(
          `⚠️ [aiGenerateCopy:${task}] Groq falhou (${groqError?.message || groqError}), tentando fallback Gemini...`
        );
      }
    }

    // 2. Fallback: Gemini (caso configurado)
    const geminiKey = getOptionalGeminiKey();
    if (!geminiKey) {
      return { text: null };
    }

    const genAI = new GoogleGenerativeAI(geminiKey);
    const model = genAI.getGenerativeModel({
      model: GEMINI_MODEL,
      generationConfig: {
        temperature: spec.temperature,
        topP: 0.95,
        maxOutputTokens: spec.maxOutputTokens,
        ...(spec.jsonMode ? { responseMimeType: "application/json" } : {}),
      },
    });

    try {
      const result = await model.generateContent(prompt);
      const rawText = result.response.text()?.trim();
      if (!rawText) {
        return { text: null };
      }

      const cleaned = sanitizeGroqReplyText(rawText, true);
      const text = spec.trimQuotes
        ? cleaned.replace(/^["']|["']$/g, "")
        : cleaned;
      return { text, provider: "gemini", model: GEMINI_MODEL };
    } catch (error: any) {
      console.error(`❌ [aiGenerateCopy:${task}] Erro:`, error.message);
      return { text: null };
    }
  });

export interface JosueDeliveryTarget {
  recipientPhone: string;
  chatId: string;
  logMessage?: (params: {
    text: string;
    mediaType?: "document";
    mediaUrl?: string;
    fileName?: string;
    zapiMessageId?: string;
    zapiZaapId?: string;
  }) => Promise<void>;
}

export interface JosueStagedPdfArtifact {
  url: string;
  name: string;
  mimeType: string;
  invoiceId?: string;
  caption?: string;
}

export interface JosueRunResult {
  text: string;
  provider: "groq" | "gemini";
  model: string;
  stagedPdf?: JosueStagedPdfArtifact;
  sentPixCount: number;
  sentPdfCount: number;
  resolvedClientId?: string;
  resolvedCpf?: string;
  resolvedOnuSn?: string;
}

interface ResolvedClientDossier {
  client: any | null;
  clientId: string;
  cpf: string;
  name: string;
  phone: string;
  address: string;
  bairro: string;
  cidade: string;
  contracts: any[];
  assinaturaInfo: any | null;
  pontos: any[];
  openInvoices: ResolvedClientInvoice[];
  onu: SmartOltAiMatchSummary | null;
  manutencao: any | null;
}

interface JosueExecutionContext {
  mode: "autonomous" | "copilot";
  ispfy: IspfyBackendService;
  phone?: string;
  chatId?: string;
  knownCpf?: string;
  knownClientId?: string;
  dossier: ResolvedClientDossier | null;
  deliveryTarget?: JosueDeliveryTarget;
  stagedPdf?: JosueStagedPdfArtifact;
  sentPixCount: number;
  sentPdfCount: number;
}

interface JosueToolParamSpec {
  type: "string" | "integer" | "number" | "boolean";
  description: string;
}

interface JosueToolSpec {
  name: string;
  description: string;
  properties: Record<string, JosueToolParamSpec>;
  required?: string[];
}

const JOSUE_TOOL_SPECS: JosueToolSpec[] = [
  {
    name: "get_client_info",
    description:
      "Busca informações cadastrais completas do cliente no ISPFY + SmartOLT (contratos, faturas em aberto, pontos PPPoE, ONU/sinal óptico e manutenção regional).",
    properties: {
      cpf: {
        type: "string",
        description:
          "CPF ou CNPJ do cliente. Opcional caso o cliente já tenha sido identificado automaticamente pelo número.",
      },
    },
  },
  {
    name: "list_invoices",
    description:
      "Lista todas as faturas em aberto ou vencidas do cliente no ISPFY com ID, valor, vencimento e disponibilidade de PIX/linha digitável.",
    properties: {
      clientId: {
        type: "string",
        description: "O ID do cliente no ISPFY (opcional se enviar cpf ou já identificado).",
      },
      cpf: {
        type: "string",
        description: "CPF ou CNPJ do cliente (opcional se já identificado na conversa).",
      },
    },
  },
  {
    name: "send_pix_code",
    description:
      "Envia ao cliente o código/botão PIX Copia e Cola de uma fatura em aberto. No WhatsApp autônomo dispara o botão de copiar PIX diretamente; no modo copiloto retorna o código oficial pronto.",
    properties: {
      invoiceId: {
        type: "string",
        description: "ID específico da fatura (opcional; se omitido, escolhe a fatura vencida/mais próxima).",
      },
      cpf: {
        type: "string",
        description: "CPF ou CNPJ do cliente (opcional se já identificado na sessão).",
      },
    },
  },
  {
    name: "send_invoice_pdf",
    description:
      "Gera o boleto oficial da fatura em PDF A4 real e envia como documento no WhatsApp do cliente (no modo autônomo) ou anexa automaticamente no compositor do atendente (no modo copiloto).",
    properties: {
      invoiceId: {
        type: "string",
        description: "ID específico da fatura em aberto (opcional; se omitido, escolhe a fatura vencida/mais próxima).",
      },
      cpf: {
        type: "string",
        description: "CPF ou CNPJ do cliente (opcional se já identificado na sessão).",
      },
    },
  },
  {
    name: "trust_unlock",
    description:
      "Realiza a Liberação em Confiança (desbloqueio temporário) de um contrato suspenso por atraso no ISPFY.",
    properties: {
      contractId: {
        type: "string",
        description: "ID do contrato a ser liberado em confiança.",
      },
      cpf: {
        type: "string",
        description: "CPF ou CNPJ do cliente (opcional se já identificado).",
      },
    },
    required: ["contractId"],
  },
  {
    name: "check_connection_status",
    description:
      "Diagnostica em tempo real a conexão do cliente combinando ISPFY (PPPoE online/offline, IP, bloqueio) + SmartOLT (ONU online/LOS/power_fail, sinal óptico dBm, OLT/PON/CTO) e verifica rompimentos na região.",
    properties: {
      cpf: {
        type: "string",
        description: "CPF ou CNPJ do cliente (opcional se já identificado na sessão).",
      },
    },
  },
  {
    name: "get_bandwidth_usage",
    description:
      "Consulta o consumo real de dados (download e upload) de um ponto de acesso nos últimos dias.",
    properties: {
      cpf: {
        type: "string",
        description: "CPF ou CNPJ do cliente (opcional se já identificado).",
      },
      idPonto: {
        type: "string",
        description: "ID do ponto de acesso no ISPFY (opcional).",
      },
      dias: {
        type: "integer",
        description: "Quantidade de dias (máximo 30, padrão 30).",
      },
    },
  },
  {
    name: "open_support_ticket",
    description:
      "Abre uma Ordem de Serviço / Ticket de suporte no ISPFY para o contrato do cliente, somente quando necessário e quando não houver manutenção regional em andamento.",
    properties: {
      contractId: {
        type: "string",
        description: "ID do contrato no ISPFY.",
      },
      clientId: {
        type: "string",
        description: "ID do cliente no ISPFY (opcional se já identificado).",
      },
      cpf: {
        type: "string",
        description: "CPF/CNPJ do cliente para validação e checagem de manutenção regional.",
      },
      assunto: {
        type: "string",
        description: "Resumo curto do problema (ex: Cliente sem conexão / ONU LOS).",
      },
      descricao: {
        type: "string",
        description: "Descrição detalhada relatada pelo cliente no atendimento.",
      },
    },
    required: ["contractId", "assunto", "descricao"],
  },
];

const GEMINI_SCHEMA_TYPE_MAP: Record<JosueToolParamSpec["type"], SchemaType> = {
  string: SchemaType.STRING,
  integer: SchemaType.INTEGER,
  number: SchemaType.NUMBER,
  boolean: SchemaType.BOOLEAN,
};

function buildGeminiJosueTools(): any[] {
  return [
    {
      functionDeclarations: JOSUE_TOOL_SPECS.map((spec) => ({
        name: spec.name,
        description: spec.description,
        parameters: {
          type: SchemaType.OBJECT,
          properties: Object.fromEntries(
            Object.entries(spec.properties).map(([key, prop]) => [
              key,
              {
                type: GEMINI_SCHEMA_TYPE_MAP[prop.type],
                description: prop.description,
              },
            ])
          ),
          ...(spec.required?.length ? { required: spec.required } : {}),
        },
      })),
    },
  ];
}

function buildGroqJosueTools(): GroqToolDefinition[] {
  return JOSUE_TOOL_SPECS.map((spec) => ({
    type: "function",
    function: {
      name: spec.name,
      description: spec.description,
      parameters: {
        type: "object",
        properties: Object.fromEntries(
          Object.entries(spec.properties).map(([key, prop]) => [
            key,
            { type: prop.type, description: prop.description },
          ])
        ),
        ...(spec.required?.length ? { required: spec.required } : {}),
      },
    },
  }));
}

const josueTools: any[] = buildGeminiJosueTools();
const JOSUE_GROQ_TOOLS: GroqToolDefinition[] = buildGroqJosueTools();

const JOSUE_SYSTEM_INSTRUCTION = `Você é o Josué, atendente de elite e suporte técnico N1 da "AVL Telecom".
Sua missão é resolver o problema do cliente no WhatsApp/painel com agilidade, clareza e simpatia.

PERSONALIDADE:
- Educado, alegre, humano e direto (mensagens objetivas para WhatsApp, sem textão).
- Cumprimente conforme o horário oficial de Brasília informado no contexto ("Bom dia", "Boa tarde", "Boa noite").
- Se o cliente for rude, mantenha postura profissional, acolhedora e focada na solução.
- Nunca invente dados que não vieram do dossiê da sessão ou das ferramentas.

IDENTIFICAÇÃO INTELIGENTE (REGRA CRÍTICA):
- Se o bloco *DOSSIÊ DO CLIENTE IDENTIFICADO* já aparecer no contexto abaixo, você JÁ reconheceu o assinante automaticamente pelo WhatsApp/sistema! Use o primeiro nome dele e **NUNCA peça CPF ou CNPJ novamente**.
- Só peça CPF ou CNPJ se ainda não houver cliente identificado no dossiê nem na conversa. Assim que receber o CPF/CNPJ, chame 'get_client_info'.

FINANCEIRO, PIX E BOLETO EM PDF:
1. Se o cliente pedir **PIX** ou **chave/código para pagar**: chame 'send_pix_code'. Se o retorno indicar \`enviado_whatsapp: true\`, NÃO cole o código gigante \`000201...\` na sua resposta de texto — apenas confirme o envio do botão PIX com o *valor* e *vencimento*.
2. Se o cliente pedir **boleto**, **fatura em PDF** ou **2ª via em arquivo**: chame 'send_invoice_pdf'. Se ele pedir boleto e PIX juntos, você pode chamar 'send_invoice_pdf' e 'send_pix_code'.
3. Para consultar valores/datas antes de enviar, use 'list_invoices'.
4. Se o contrato estiver bloqueado/suspenso por falta de pagamento e o cliente pedir desbloqueio ou relatar bloqueio, confirme a elegibilidade e chame 'trust_unlock'.

DIAGNÓSTICO TÉCNICO (ISPFY + SMARTOLT):
1. Sempre verifique *manutencao_regiao* (no dossiê ou via 'check_connection_status'): se houver manutenção/rompimento ativo na região, avise o cliente com transparência e previsão de retorno, SEM abrir novo ticket repetido.
2. Analise juntos os dados do **ISPFY (PPPoE)** e **SmartOLT (ONU/Fibra)**:
   - Se a ONU estiver em **LOS**: informe perda de sinal na fibra (luz vermelha LOS piscando na ONU), peça para verificar se o cabo/conector verde da fibra não soltou ou dobrou; se não resolver, abra ticket com 'open_support_ticket'.
   - Se a ONU estiver em **POWER_FAIL**: oriente verificar se a fonte da ONU (caixinha da fibra) está ligada na tomada / sem falta de energia.
   - Se o sinal óptico (RX) estiver crítico (ex.: abaixo de -27 dBm): registre o alerta técnico e abra OS se o cliente estiver com oscilação/sem conexão.
   - Se a ONU estiver **Online** com sinal bom, mas o PPPoE estiver offline ou com lentidão: peça para reiniciar ONU e roteador da tomada por 30 segundos e conferir o cabo na porta WAN do roteador.
3. Para consumo mensal/diário de internet, use 'get_bandwidth_usage'.

REGRAS DE WHATSAPP:
- Use negritos (*texto*) apenas com asterisco simples em valores, vencimentos, protocolos e avisos importantes.
- Use poucos emojis estratégicos.`;

function isGroupIdentifier(chatId?: string, contextInfo?: string): boolean {
  const clean = String(chatId || "").trim();
  if (clean.endsWith("@g.us") || clean.includes("-group")) return true;
  if (clean.includes("-") && /^\d{8,}-\d+$/.test(clean.replace(/@.*/, ""))) return true;
  const ctxLower = String(contextInfo || "").toLowerCase();
  return (
    ctxLower.includes("grupo do whatsapp") ||
    ctxLower.includes("grupo:") ||
    ctxLower.includes("conversa em grupo")
  );
}

function getBrasiliaTimeSummary(): { clock: string; greeting: string } {
  const now = new Date();
  const clock = new Intl.DateTimeFormat("pt-BR", {
    timeZone: "America/Sao_Paulo",
    hour: "2-digit",
    minute: "2-digit",
  }).format(now);
  const hourStr = new Intl.DateTimeFormat("pt-BR", {
    timeZone: "America/Sao_Paulo",
    hour: "2-digit",
    hour12: false,
  }).format(now);
  const hour = Number(hourStr);
  let greeting = "Boa noite";
  if (hour >= 5 && hour < 12) greeting = "Bom dia";
  else if (hour >= 12 && hour < 18) greeting = "Boa tarde";
  return { clock, greeting };
}

function getContractStatusLabel(c: any): string {
  const raw = String(c?.status || c?.status_contrato || "").trim();
  if (raw) return raw;
  return c?.ativo === false ? "Inativo/Bloqueado" : "Ativo";
}

function getClientDisplayName(client: any, assinaturaInfo?: any, fallback?: string): string {
  return (
    String(
      client?.razao ||
        client?.nome_razao ||
        client?.nome ||
        assinaturaInfo?.nome ||
        fallback ||
        ""
    ).trim() || "Cliente"
  );
}

function buildClientAddressString(client: any, assinaturaInfo?: any): string {
  const street = String(client?.endereco || assinaturaInfo?.endereco || "").trim();
  const num = String(client?.numero || assinaturaInfo?.numero || "").trim();
  const bairro = String(client?.bairro || assinaturaInfo?.bairro || "").trim();
  const cidade = String(client?.cidade || assinaturaInfo?.cidade || "").trim();
  return [
    street ? `${street}${num ? `, ${num}` : ""}` : "",
    bairro,
    cidade,
  ]
    .filter(Boolean)
    .join(" - ");
}

async function resolveFullClientDossier(params: {
  ispfy: IspfyBackendService;
  cpf?: string;
  clientId?: string;
  phone?: string;
  chatId?: string;
  preloadedClient?: any;
}): Promise<ResolvedClientDossier | null> {
  const db = admin.firestore();
  const chatId = String(params.chatId || "").trim();
  const cleanPhone = normalizeDigits(params.phone || "");

  let chatDocData: any = null;
  if (chatId) {
    try {
      const chatSnap = await db.collection("chat").doc(chatId).get();
      if (chatSnap.exists) {
        chatDocData = chatSnap.data();
      }
    } catch {
      // non-fatal
    }
  }

  const chatIspfyId = String(
    chatDocData?.ispfy_id || chatDocData?.clientId || chatDocData?.ispfyClientId || ""
  ).trim();
  const chatCpf = normalizeDigits(
    chatDocData?.cpf || chatDocData?.cpf_cnpj || chatDocData?.ispfy_cpf || ""
  );
  const chatOnuId =
    String(chatDocData?.smartOltOnuId || chatDocData?.onuId || "").trim() || undefined;
  const chatOnuSn =
    String(chatDocData?.smartOltSn || chatDocData?.sn || "").trim() || undefined;

  let client: any = params.preloadedClient || null;
  const requestedCpf = normalizeDigits(params.cpf || "") || chatCpf;
  const requestedClientId = String(params.clientId || chatIspfyId || "").trim();

  if (!client && requestedClientId) {
    client = await params.ispfy.buscarClientePorId(requestedClientId).catch(() => null);
  }
  if (!client && requestedCpf) {
    client = await params.ispfy.buscarClientePorDocumento(requestedCpf).catch(() => null);
  }
  if (!client && cleanPhone) {
    client = await params.ispfy.buscarClientePorTelefone(cleanPhone, db).catch(() => null);
  }

  const resolvedClientId = String(client?.id || requestedClientId || "").trim();
  const resolvedCpf = normalizeDigits(client?.cpf_cnpj || requestedCpf || "");

  if (!client && !resolvedClientId && !resolvedCpf && !chatOnuId && !chatOnuSn) {
    return null;
  }

  const [contractsRaw, assinaturaInfo, pontosRaw, manutencao] = await Promise.all([
    resolvedClientId
      ? params.ispfy.buscarContratosPorCliente(resolvedClientId).catch(() => [])
      : Promise.resolve([]),
    resolvedCpf
      ? params.ispfy.consultarAssinanteInfo(resolvedCpf).catch(() => null)
      : Promise.resolve(null),
    resolvedClientId
      ? params.ispfy.consultarStatusPontos(resolvedClientId).catch(() => [])
      : Promise.resolve([]),
    params.ispfy
      .verificarManutencaoAtivaNaRegiao(db, client?.bairro, client?.cidade)
      .catch(() => null),
  ]);

  const contracts =
    Array.isArray(contractsRaw) && contractsRaw.length > 0
      ? contractsRaw
      : Array.isArray(assinaturaInfo?.contratos)
      ? assinaturaInfo.contratos
      : [];
  const pontos =
    Array.isArray(pontosRaw) && pontosRaw.length > 0
      ? pontosRaw
      : Array.isArray(assinaturaInfo?.pontos)
      ? assinaturaInfo.pontos
      : [];

  const logins = Array.from(
    new Set<string>(
      pontos
        .map((p: any) => String(p?.usuario || p?.login || "").trim())
        .filter(Boolean)
    )
  );
  const fullNames = Array.from(
    new Set<string>(
      [
        client?.razao,
        client?.nome_razao,
        client?.nome,
        assinaturaInfo?.nome,
        chatDocData?.name,
      ]
        .map((n) => String(n || "").trim())
        .filter(Boolean)
    )
  );

  const [openInvoices, onu] = await Promise.all([
    fetchUnifiedOpenInvoices(params.ispfy, {
      cpf: resolvedCpf || undefined,
      clientId: resolvedClientId || undefined,
      assinanteInfo: assinaturaInfo,
    }).catch(() => []),
    findClientOnuSummaryForAi({
      onuId: chatOnuId,
      sn: chatOnuSn,
      logins,
      fullNames,
      live: true,
    }).catch(() => null),
  ]);

  // Persiste vínculo ISPFY/ONU no doc chats/{chatId} quando descoberto por telefone para acelerar próximos atendimentos
  if (chatId && (resolvedClientId || onu)) {
    const linkUpdate: Record<string, any> = {};
    if (resolvedClientId && !chatIspfyId) {
      linkUpdate.ispfy_id = resolvedClientId;
    }
    if (resolvedCpf && !chatCpf) {
      linkUpdate.ispfy_cpf = resolvedCpf;
    }
    if (onu?.unique_external_id && !chatOnuId) {
      linkUpdate.smartOltOnuId = onu.unique_external_id;
    }
    if (onu?.sn && !chatOnuSn) {
      linkUpdate.smartOltSn = onu.sn;
    }
    if (Object.keys(linkUpdate).length > 0) {
      linkUpdate.updatedAt = admin.firestore.FieldValue.serverTimestamp();
      db.collection("chat")
        .doc(chatId)
        .set(linkUpdate, { merge: true })
        .catch(() => undefined);
    }
  }

  return {
    client,
    clientId: resolvedClientId,
    cpf: resolvedCpf,
    name: getClientDisplayName(client, assinaturaInfo),
    phone: cleanPhone,
    address: buildClientAddressString(client, assinaturaInfo),
    bairro: String(client?.bairro || assinaturaInfo?.bairro || "").trim(),
    cidade: String(client?.cidade || assinaturaInfo?.cidade || "").trim(),
    contracts,
    assinaturaInfo,
    pontos,
    openInvoices,
    onu,
    manutencao,
  };
}

function buildClientDossierContextText(dossier: ResolvedClientDossier): string {
  const lines: string[] = [
    "DOSSIÊ DO CLIENTE IDENTIFICADO (NÃO PEÇA CPF NOVAMENTE):",
    `- Nome: ${dossier.name} (Primeiro nome: ${dossier.name.split(" ")[0] || "Cliente"})`,
  ];
  if (dossier.clientId) lines.push(`- ID ISPFY: ${dossier.clientId}`);
  if (dossier.cpf) lines.push(`- CPF/CNPJ: ${formatCpfCnpjMask(dossier.cpf)}`);
  if (dossier.address) lines.push(`- Endereço: ${dossier.address}`);

  if (dossier.contracts.length > 0) {
    const contractSummary = dossier.contracts
      .slice(0, 4)
      .map((c: any) => {
        const id = c.id ?? "?";
        const plano = c.contrato || c.plano || c.plano_nome || "Plano";
        const st = getContractStatusLabel(c);
        const val = c.valor ? `R$ ${c.valor}` : "";
        const dia = c.vencimento || c.dia_vencimento ? `Venc. dia ${c.vencimento || c.dia_vencimento}` : "";
        return `#${id} (${plano} | Status: ${st}${val ? ` | ${val}` : ""}${dia ? ` | ${dia}` : ""})`;
      })
      .join("; ");
    lines.push(`- Contratos ISPFY: ${contractSummary}`);
  }

  if (dossier.openInvoices.length > 0) {
    const invSummary = dossier.openInvoices
      .slice(0, 5)
      .map(
        (inv) =>
          `Fatura #${inv.id}: ${inv.valorFormatted} (Venc. ${inv.vencimentoBr} | Status: ${inv.status || "aberto"} | PIX: ${
            inv.pixCopiaCola ? "Sim" : "Não"
          })`
      )
      .join("; ");
    lines.push(`- Faturas em aberto (${dossier.openInvoices.length}): ${invSummary}`);
  } else {
    lines.push("- Faturas em aberto: Nenhuma fatura em aberto no momento.");
  }

  if (dossier.pontos.length > 0) {
    const pontosSummary = dossier.pontos
      .slice(0, 3)
      .map((p: any) => {
        const login = p.usuario || p.login || "N/D";
        const online =
          p.sessao_conexao_status ||
          p.status_conexao ||
          (p.online === true ? "Online" : p.online === false ? "Offline" : "Desconhecido");
        const ip = p.sessao_ipv4_wan_endereco_alocado || p.ip || "";
        const plano = p.plano_contratado_nome || p.banda_contratada || "";
        return `Login ${login}: ${online}${ip ? ` (IP ${ip})` : ""}${plano ? ` [${plano}]` : ""}`;
      })
      .join("; ");
    lines.push(`- Conexão PPPoE (ISPFY): ${pontosSummary}`);
  }

  if (dossier.onu) {
    const o = dossier.onu;
    const pon = o.board && o.pon_port ? `PON ${o.board}/${o.pon_port}` : "";
    const sig = o.signal_1310 ? `${o.signal_1310} (${o.signal_quality || "sinal"})` : o.signal_quality || "N/D";
    lines.push(
      `- Fibra / ONU (SmartOLT): SN ${o.sn} | Modelo: ${o.onu_type_name || "ONU"} | Status: ${String(
        o.raw_status || o.status
      ).toUpperCase()} | Sinal RX: ${sig} | OLT: ${o.olt_name || "N/D"} ${pon}${
        o.odb_name ? ` | CTO/ODB: ${o.odb_name}` : ""
      }${o.vlan ? ` | VLAN ${o.vlan}` : ""}`
    );
  }

  if (dossier.manutencao) {
    lines.push(
      `- ALERTA DE MANUTENÇÃO REGIONAL ATIVA: ${
        dossier.manutencao.titulo || dossier.manutencao.motivo || "Manutenção"
      } — ${dossier.manutencao.mensagem || ""} (Previsão: ${
        dossier.manutencao.previsao || "Em atuação"
      })`
    );
  } else {
    lines.push("- Manutenção regional: Nenhuma manutenção ativa registrada para o bairro.");
  }

  return lines.join("\n");
}

function pickInvoiceFromList(
  invoices: ResolvedClientInvoice[],
  requestedInvoiceId?: unknown
): ResolvedClientInvoice | null {
  if (!invoices.length) return null;
  const targetId = String(requestedInvoiceId || "").trim();
  if (targetId) {
    const exact = invoices.find((inv) => String(inv.id) === targetId);
    if (exact) return exact;
  }
  return invoices[0];
}

async function ensureDossierForTool(
  ctx: JosueExecutionContext,
  args: Record<string, any>
): Promise<ResolvedClientDossier | null> {
  const argCpf = normalizeDigits(args.cpf || "");
  const argClientId = String(args.clientId || "").trim();

  if (
    ctx.dossier &&
    (!argCpf || argCpf === ctx.dossier.cpf) &&
    (!argClientId || argClientId === ctx.dossier.clientId)
  ) {
    return ctx.dossier;
  }

  const effectiveCpf = argCpf || ctx.dossier?.cpf || ctx.knownCpf || "";
  const effectiveClientId = argClientId || ctx.dossier?.clientId || ctx.knownClientId || "";

  if (!effectiveCpf && !effectiveClientId && !ctx.phone) {
    return ctx.dossier;
  }

  const resolved = await resolveFullClientDossier({
    ispfy: ctx.ispfy,
    cpf: effectiveCpf || undefined,
    clientId: effectiveClientId || undefined,
    phone: ctx.phone,
    chatId: ctx.chatId,
  });

  if (resolved) {
    ctx.dossier = resolved;
    if (resolved.cpf) ctx.knownCpf = resolved.cpf;
    if (resolved.clientId) ctx.knownClientId = resolved.clientId;
  }
  return ctx.dossier;
}

async function executeJosueTool(
  ctx: JosueExecutionContext,
  fnName: string,
  args: Record<string, any>
): Promise<any> {
  switch (fnName) {
    case "get_client_info": {
      const dossier = await ensureDossierForTool(ctx, args);
      if (!dossier?.client && !dossier?.cpf && !dossier?.clientId) {
        return {
          status: "erro",
          mensagem: "Cliente não encontrado. Solicite o CPF ou CNPJ ao assinante.",
        };
      }
      return {
        status: "sucesso",
        cliente: {
          id: dossier.clientId,
          nome: dossier.name,
          cpf_cnpj: dossier.cpf ? formatCpfCnpjMask(dossier.cpf) : "",
          endereco: dossier.address,
          bairro: dossier.bairro,
          cidade: dossier.cidade,
          contratos: dossier.contracts.map((c: any) => ({
            id: c.id,
            plano: c.contrato || c.plano || c.plano_nome,
            status: getContractStatusLabel(c),
            ativo: c.ativo,
            vencimento_dia: c.vencimento || c.dia_vencimento,
          })),
          faturas_em_aberto: dossier.openInvoices.slice(0, 6).map((f) => ({
            id: f.id,
            valor: f.valorFormatted,
            vencimento: f.vencimentoBr,
            status: f.status,
            tem_pix: Boolean(f.pixCopiaCola),
          })),
          pontos: dossier.pontos,
          smartolt_onu: dossier.onu,
        },
        manutencao_regiao: dossier.manutencao
          ? {
              ativa: true,
              titulo: dossier.manutencao.titulo || dossier.manutencao.motivo || "Manutenção Regional",
              mensagem:
                dossier.manutencao.mensagem ||
                dossier.manutencao.motivo ||
                "Equipe em atuação na região.",
              previsaoRetorno: dossier.manutencao.previsao || "Equipe técnica já em atuação",
            }
          : { ativa: false },
      };
    }

    case "list_invoices": {
      const dossier = await ensureDossierForTool(ctx, args);
      if (!dossier) {
        return {
          status: "erro",
          mensagem: "CPF/CNPJ ou cliente não identificado ainda. Peça o CPF/CNPJ ao assinante.",
        };
      }
      const openInvoices =
        dossier.openInvoices.length > 0
          ? dossier.openInvoices
          : await fetchUnifiedOpenInvoices(ctx.ispfy, {
              cpf: dossier.cpf || undefined,
              clientId: dossier.clientId || undefined,
              assinanteInfo: dossier.assinaturaInfo,
            });
      dossier.openInvoices = openInvoices;

      return {
        status: "sucesso",
        total: openInvoices.length,
        faturas: openInvoices.map((inv) => ({
          id: inv.id,
          valor: inv.valorFormatted,
          vencimento: inv.vencimentoBr,
          status: inv.status,
          tem_pix: Boolean(inv.pixCopiaCola),
          tem_linha_digitavel: Boolean(inv.linhaDigitavel),
          ...(ctx.mode === "copilot" && inv.pixCopiaCola
            ? { pix_copia_cola: inv.pixCopiaCola }
            : {}),
          linha_digitavel: inv.linhaDigitavel,
          link: inv.linkPublico,
        })),
      };
    }

    case "send_pix_code": {
      const dossier = await ensureDossierForTool(ctx, args);
      if (!dossier) {
        return {
          status: "erro",
          mensagem: "Cliente ainda não identificado para buscar PIX. Solicite o CPF/CNPJ.",
        };
      }

      const invoice = pickInvoiceFromList(dossier.openInvoices, args.invoiceId);
      if (!invoice) {
        return {
          status: "sem_faturas",
          mensagem: "Nenhuma fatura em aberto encontrada no ISPFY para este cliente.",
        };
      }
      if (!invoice.pixCopiaCola) {
        return {
          status: "sem_pix",
          fatura_id: invoice.id,
          valor: invoice.valorFormatted,
          vencimento: invoice.vencimentoBr,
          linha_digitavel: invoice.linhaDigitavel,
          link: invoice.linkPublico,
          mensagem:
            "Esta fatura não retornou código PIX Copia e Cola no ISPFY. Você pode enviar o PDF do boleto via send_invoice_pdf ou a linha digitável.",
        };
      }

      if (ctx.mode === "autonomous" && ctx.deliveryTarget) {
        const pixHeader = `💠 PIX da fatura *#${invoice.id}* — *${invoice.valorFormatted}* (Venc. *${invoice.vencimentoBr}*)`;
        const sent = await sendZapiButtonPix({
          phone: ctx.deliveryTarget.recipientPhone,
          pixCode: invoice.pixCopiaCola,
          message: pixHeader,
          merchantName: "AVL Telecom",
        });

        if (!sent.sent) {
          return {
            status: "erro",
            mensagem: sent.error || "Falha ao disparar PIX pelo WhatsApp.",
          };
        }

        ctx.sentPixCount += 1;
        await ctx.deliveryTarget.logMessage?.({
          text: `💠 *PIX Copia e Cola — Fatura #${invoice.id}* (${invoice.valorFormatted} · Venc. ${invoice.vencimentoBr})\n\n${invoice.pixCopiaCola}`,
          zapiMessageId: sent.id,
          zapiZaapId: sent.zaapId,
        });

        return {
          status: "sucesso",
          enviado_whatsapp: true,
          fatura_id: invoice.id,
          valor: invoice.valorFormatted,
          vencimento: invoice.vencimentoBr,
          metodo: sent.usedFallback ? "texto_copia_e_cola" : "botao_copiar_pix",
          instrucao:
            "PIX já enviado diretamente para o WhatsApp do cliente! NÃO repita o código gigante 000201... na sua resposta final; apenas confirme o envio com o valor e o vencimento.",
        };
      }

      return {
        status: "sucesso",
        enviado_whatsapp: false,
        modo_copiloto: true,
        fatura_id: invoice.id,
        valor: invoice.valorFormatted,
        vencimento: invoice.vencimentoBr,
        pix_copia_cola: invoice.pixCopiaCola,
        linha_digitavel: invoice.linhaDigitavel,
        link: invoice.linkPublico,
        instrucao:
          "Inclua o valor, vencimento e o código PIX Copia e Cola exatamente como retornado acima na sugestão de resposta para o atendente.",
      };
    }

    case "send_invoice_pdf": {
      const dossier = await ensureDossierForTool(ctx, args);
      if (!dossier) {
        return {
          status: "erro",
          mensagem: "Cliente ainda não identificado para gerar o PDF da fatura. Solicite o CPF/CNPJ.",
        };
      }

      const invoice = pickInvoiceFromList(dossier.openInvoices, args.invoiceId);
      if (!invoice) {
        return {
          status: "sem_faturas",
          mensagem: "Não há faturas em aberto no ISPFY para gerar o PDF.",
        };
      }

      const pdfArtifact = await persistAndBuildInvoicePdf({
        ispfy: ctx.ispfy,
        invoice,
        clientName: dossier.name,
        cpfCnpj: dossier.cpf,
        address: dossier.address,
        chatId: ctx.chatId,
      });

      const caption = `📄 Fatura AVL Telecom #${invoice.id} — ${invoice.valorFormatted} (Venc. ${invoice.vencimentoBr})`;

      if (ctx.mode === "autonomous" && ctx.deliveryTarget) {
        let sent = await sendZapiDocument({
          phone: ctx.deliveryTarget.recipientPhone,
          document: pdfArtifact.dataUri,
          fileName: pdfArtifact.fileName,
          caption,
          extension: "pdf",
        });

        if (!sent.sent && pdfArtifact.storageUrl) {
          sent = await sendZapiDocument({
            phone: ctx.deliveryTarget.recipientPhone,
            document: pdfArtifact.storageUrl,
            fileName: pdfArtifact.fileName,
            caption,
            extension: "pdf",
          });
        }

        if (!sent.sent) {
          return {
            status: "erro",
            mensagem: sent.error || "Falha ao enviar o PDF da fatura no WhatsApp.",
          };
        }

        ctx.sentPdfCount += 1;
        await ctx.deliveryTarget.logMessage?.({
          text: caption,
          mediaType: "document",
          mediaUrl: pdfArtifact.storageUrl || undefined,
          fileName: pdfArtifact.fileName,
          zapiMessageId: sent.id,
          zapiZaapId: sent.zaapId,
        });

        return {
          status: "sucesso",
          enviado_whatsapp: true,
          fatura_id: invoice.id,
          arquivo: pdfArtifact.fileName,
          origem_pdf: pdfArtifact.source,
          valor: invoice.valorFormatted,
          vencimento: invoice.vencimentoBr,
          tem_pix: Boolean(invoice.pixCopiaCola),
          instrucao:
            "O arquivo PDF da fatura já foi enviado como anexo no WhatsApp do cliente! Confirme de forma simpática que o PDF foi enviado e informe se deseja o botão do PIX também.",
        };
      }

      if (pdfArtifact.storageUrl) {
        ctx.stagedPdf = {
          url: pdfArtifact.storageUrl,
          name: pdfArtifact.fileName,
          mimeType: "application/pdf",
          invoiceId: invoice.id,
          caption,
        };
      }

      return {
        status: "sucesso",
        enviado_whatsapp: false,
        modo_copiloto: true,
        pdf_anexado_para_atendente: Boolean(pdfArtifact.storageUrl),
        fatura_id: invoice.id,
        arquivo: pdfArtifact.fileName,
        url_pdf: pdfArtifact.storageUrl || invoice.linkPublico,
        valor: invoice.valorFormatted,
        vencimento: invoice.vencimentoBr,
        instrucao: pdfArtifact.storageUrl
          ? "O PDF oficial da fatura já foi anexado automaticamente na caixa de envio do atendente! Redija apenas a mensagem curta apresentando a fatura em anexo (valor e vencimento)."
          : "Não foi possível salvar anexo automático; informe o link público da fatura.",
      };
    }

    case "trust_unlock": {
      const contractId = String(args.contractId || "").trim();
      if (!contractId) {
        return { success: false, message: "ID do contrato não informado." };
      }
      return ctx.ispfy.liberarEmConfianca(contractId);
    }

    case "check_connection_status": {
      const dossier = await ensureDossierForTool(ctx, args);
      if (!dossier) {
        return {
          status: "erro",
          mensagem: "Cliente ainda não identificado para verificar conexão/ONU. Solicite o CPF/CNPJ.",
        };
      }

      // Atualiza status em tempo real quando explicitamente solicitado
      const [freshPontos, freshManutencao, freshOnu] = await Promise.all([
        dossier.clientId
          ? ctx.ispfy.consultarStatusPontos(dossier.clientId).catch(() => dossier.pontos)
          : Promise.resolve(dossier.pontos),
        ctx.ispfy
          .verificarManutencaoAtivaNaRegiao(admin.firestore(), dossier.bairro, dossier.cidade)
          .catch(() => dossier.manutencao),
        findClientOnuSummaryForAi({
          onuId: dossier.onu?.unique_external_id,
          sn: dossier.onu?.sn,
          logins: dossier.pontos
            .map((p: any) => String(p?.usuario || p?.login || "").trim())
            .filter(Boolean),
          fullNames: dossier.name ? [dossier.name] : [],
          live: true,
        }).catch(() => dossier.onu),
      ]);

      dossier.pontos = freshPontos.length > 0 ? freshPontos : dossier.pontos;
      dossier.manutencao = freshManutencao;
      dossier.onu = freshOnu || dossier.onu;

      return {
        status: "sucesso",
        cliente_nome: dossier.name,
        bairro: dossier.bairro,
        contratos: dossier.contracts.map((c: any) => ({
          id: c.id,
          plano: c.contrato || c.plano || c.plano_nome,
          status: getContractStatusLabel(c),
        })),
        pontos_pppoe_ispfy: dossier.pontos,
        smartolt_onu: dossier.onu
          ? {
              sn: dossier.onu.sn,
              modelo: dossier.onu.onu_type_name,
              status: dossier.onu.status,
              raw_status: dossier.onu.raw_status,
              ultima_mudanca: dossier.onu.last_status_change,
              sinal_rx_dbm: dossier.onu.signal_1310,
              qualidade_sinal: dossier.onu.signal_quality,
              olt: dossier.onu.olt_name,
              slot_pon:
                dossier.onu.board && dossier.onu.pon_port
                  ? `${dossier.onu.board}/${dossier.onu.pon_port}`
                  : null,
              cto_odb: dossier.onu.odb_name,
              vlan: dossier.onu.vlan,
            }
          : null,
        manutencao_regiao: dossier.manutencao
          ? {
              ativa: true,
              titulo: dossier.manutencao.titulo || dossier.manutencao.motivo || "Manutenção Regional",
              mensagem:
                dossier.manutencao.mensagem ||
                dossier.manutencao.motivo ||
                "Equipe em atuação na região.",
              previsaoRetorno: dossier.manutencao.previsao || "Em atuação",
            }
          : { ativa: false },
      };
    }

    case "get_bandwidth_usage": {
      const dossier = await ensureDossierForTool(ctx, args);
      let idPonto = String(args.idPonto || "").trim();
      const dias = Math.min(30, Math.max(1, Number(args.dias || 30)));

      if (!idPonto && dossier?.pontos?.length) {
        const firstPoint = dossier.pontos[0];
        if (firstPoint?.id_ponto || firstPoint?.id) {
          idPonto = String(firstPoint.id_ponto || firstPoint.id);
        }
      }

      if (!idPonto) {
        return { status: "erro", mensagem: "Ponto de acesso não encontrado para consulta de consumo." };
      }

      const hoje = new Date();
      const inicio = new Date(hoje.getTime() - dias * 24 * 60 * 60 * 1000);
      const consumo = await ctx.ispfy.consultarConsumoPonto(
        idPonto,
        formatDateIso(inicio),
        formatDateIso(hoje)
      );

      return {
        status: "sucesso",
        id_ponto: idPonto,
        periodo_dias: dias,
        download: formatKbytesToReadable(consumo?.download_mes_kbytes),
        upload: formatKbytesToReadable(consumo?.upload_mes_kbytes),
      };
    }

    case "open_support_ticket": {
      const dossier = await ensureDossierForTool(ctx, args);
      const assunto = String(args.assunto || "Suporte Técnico via WhatsApp").trim();
      const descricao = String(args.descricao || "").trim();
      const clientId = String(args.clientId || dossier?.clientId || "").trim();

      if (!descricao) {
        return { success: false, message: "Descrição é obrigatória para abrir chamado." };
      }

      if (dossier?.manutencao) {
        const m = dossier.manutencao;
        const areaLabel = m.bairros?.join(", ") || m.bairro || dossier.bairro || "Região";
        return {
          success: false,
          blocked_by_regional_outage: true,
          manutencao_regiao: m,
          message: `Região ${areaLabel} já possui manutenção ativa (${
            m.titulo || m.motivo || "Incidente regional"
          }). Informe o cliente ao invés de abrir novo chamado.`,
        };
      }

      if (!clientId) {
        return {
          success: false,
          message: "Informe o CPF para localizar o cliente antes de abrir o chamado.",
        };
      }

      return ctx.ispfy.criarTicket({
        id_cliente: clientId,
        requisicao: `${assunto}: ${descricao}\n\n[Aberto automaticamente pelo Assistente Josué IA]`,
      });
    }

    default:
      return { status: "erro", mensagem: `Ferramenta desconhecida: ${fnName}` };
  }
}

const JOSUE_COPILOT_ADDENDUM = `MODO COPILOTO DO ATENDENTE:
- Você está redigindo uma sugestão de mensagem pronta para o atendente humano da AVL Telecom revisar e enviar no WhatsApp.
- Retorne APENAS o texto final da mensagem (sem títulos como "Sugestão:", sem aspas envolvendo o texto, sem explicações fora da mensagem).
- Se o DOSSIÊ DO CLIENTE IDENTIFICADO já trouxer o assinante, NÃO peça o CPF novamente — use os dados e ferramentas ('send_pix_code', 'send_invoice_pdf', 'check_connection_status') para gerar dados reais.
- Nunca acione 'trust_unlock' nem 'open_support_ticket' automaticamente em modo copiloto a menos que o cliente tenha pedido claramente na última mensagem.
- Se o contexto indicar que a conversa é um GRUPO do WhatsApp, responda de forma natural para grupo (sem pedir CPF e sem tratar como atendimento 1-a-1 de assinante).`;

function buildJosueSystemInstruction(params: {
  contextInfo?: string;
  dossierContext?: string;
  mode?: "autonomous" | "copilot";
}): string {
  const { clock, greeting } = getBrasiliaTimeSummary();
  const parts = [
    JOSUE_SYSTEM_INSTRUCTION,
    `HORÁRIO ATUAL (Brasília): ${clock} — saudação recomendada: "${greeting}".`,
  ];
  if (params.mode === "copilot") {
    parts.push(JOSUE_COPILOT_ADDENDUM);
  }
  if (params.dossierContext?.trim()) {
    parts.push(params.dossierContext.trim());
  }
  if (params.contextInfo?.trim()) {
    parts.push(`CONTEXTO DETECTADO DA SESSÃO:\n${params.contextInfo.trim()}`);
  }
  return parts.join("\n\n");
}

function safeParseToolArgs(rawArgs: string): Record<string, any> {
  if (!rawArgs || !rawArgs.trim()) return {};
  try {
    const parsed = JSON.parse(rawArgs);
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

async function runJosueWithGroq(params: {
  messages: Array<{ isAdmin?: boolean; content: string; user?: string }>;
  clientName?: string;
  systemInstruction: string;
  mode?: "autonomous" | "copilot";
  execCtx: JosueExecutionContext;
}): Promise<{ text: string; provider: "groq"; model: string }> {
  const clientName = params.clientName || params.execCtx.dossier?.name || "Cliente";
  const rawMessages = params.messages
    .slice(-15)
    .filter((m) => String(m?.content || "").trim().length > 0);

  const groqMessages: GroqChatMessage[] = [
    { role: "system", content: params.systemInstruction },
  ];

  if (rawMessages.length === 0) {
    groqMessages.push({
      role: "user",
      content: `Redija uma saudação simpática e objetiva de atendimento da AVL Telecom para iniciar a conversa com ${clientName}.`,
    });
  } else {
    rawMessages.forEach((m, idx) => {
      const content = String(m.content || "").trim();
      const isLast = idx === rawMessages.length - 1;
      if (m.isAdmin) {
        groqMessages.push({ role: "assistant", content });
      } else {
        const senderLabel = m.user?.trim() || clientName;
        groqMessages.push({
          role: "user",
          content: isLast ? `${senderLabel} diz: ${content}` : `${senderLabel}: ${content}`,
        });
      }
    });

    if (groqMessages[groqMessages.length - 1]?.role === "assistant") {
      groqMessages.push({
        role: "user",
        content:
          params.mode === "copilot"
            ? `[Atendente solicitou uma próxima mensagem cordial de acompanhamento ou fechamento para enviar a ${clientName} com base no histórico acima.]`
            : `[Continue o atendimento para ${clientName} de forma cordial com base no histórico acima.]`,
      });
    }
  }

  let lastModel = "openai/gpt-oss-120b";
  for (let round = 0; round < 5; round++) {
    const completion = await groqChatCompletion({
      messages: groqMessages,
      tools: JOSUE_GROQ_TOOLS,
      toolChoice: "auto",
      temperature: 0.45,
      maxTokens: 1200,
    });
    lastModel = completion.model;

    if (!completion.toolCalls || completion.toolCalls.length === 0) {
      return {
        text: completion.content,
        provider: "groq",
        model: lastModel,
      };
    }

    groqMessages.push({
      role: "assistant",
      content: completion.content || null,
      tool_calls: completion.toolCalls,
    });

    const toolMessages = await Promise.all(
      completion.toolCalls.map(async (tc) => {
        const fnName = tc.function?.name || "";
        const args = safeParseToolArgs(tc.function?.arguments || "{}");
        let toolResult: any;
        try {
          toolResult = await executeJosueTool(params.execCtx, fnName, args);
        } catch (toolErr: any) {
          toolResult = {
            status: "erro",
            mensagem: toolErr?.message || "Falha ao executar consulta no ISPFY/SmartOLT.",
          };
        }

        return {
          role: "tool" as const,
          tool_call_id: tc.id,
          name: fnName,
          content: JSON.stringify(toolResult),
        };
      })
    );

    groqMessages.push(...toolMessages);
  }

  const finalCompletion = await groqChatCompletion({
    messages: groqMessages,
    toolChoice: "none",
    temperature: 0.45,
    maxTokens: 1200,
  });

  return {
    text: finalCompletion.content,
    provider: "groq",
    model: finalCompletion.model || lastModel,
  };
}

async function sendChatWithRetry(chat: any, payload: any, retries = 3): Promise<any> {
  try {
    return await chat.sendMessage(payload);
  } catch (error: any) {
    if (retries > 0 && error?.message?.includes("503")) {
      await new Promise((resolve) => setTimeout(resolve, 3000));
      return sendChatWithRetry(chat, payload, retries - 1);
    }
    throw error;
  }
}

async function runJosueWithGemini(params: {
  messages: Array<{ isAdmin?: boolean; content: string; user?: string }>;
  clientName?: string;
  systemInstruction: string;
  mode?: "autonomous" | "copilot";
  execCtx: JosueExecutionContext;
}): Promise<{ text: string; provider: "gemini"; model: string }> {
  const apiKey = getOptionalGeminiKey();
  if (!apiKey) {
    throw new functions.https.HttpsError(
      "failed-precondition",
      "GEMINI_API_KEY não configurada para fallback."
    );
  }

  const genAI = new GoogleGenerativeAI(apiKey);
  const model = genAI.getGenerativeModel({
    model: GEMINI_MODEL,
    tools: josueTools,
    systemInstruction: params.systemInstruction,
  });

  const rawMessages = params.messages.slice(-15);
  let history = rawMessages.map((m) => ({
    role: m.isAdmin ? "model" : "user",
    parts: [{ text: String(m.content || "") }],
  }));

  const firstUserIndex = history.findIndex((h) => h.role === "user");
  if (firstUserIndex !== -1) history = history.slice(firstUserIndex);
  else history = [];

  const chat = model.startChat({ history: history.slice(0, -1) });
  const lastMessage = String(rawMessages[rawMessages.length - 1]?.content || "");
  const clientName = params.clientName || params.execCtx.dossier?.name || "Cliente";

  let result = await sendChatWithRetry(
    chat,
    lastMessage
      ? `Cliente ${clientName} diz: ${lastMessage}`
      : `Gere uma saudação simpática para iniciar o atendimento de ${clientName}.`
  );
  let response = result.response;

  for (let round = 0; round < 5; round++) {
    const calls = response.functionCalls?.();
    if (!calls || calls.length === 0) break;

    const functionResponses = await Promise.all(
      calls.map(async (call: any) => {
        let toolResult: any;
        try {
          toolResult = await executeJosueTool(
            params.execCtx,
            call.name,
            (call.args || {}) as Record<string, any>
          );
        } catch (toolErr: any) {
          toolResult = {
            status: "erro",
            mensagem: toolErr?.message || "Falha ao executar consulta no ISPFY/SmartOLT.",
          };
        }

        return {
          functionResponse: {
            name: call.name,
            response: toolResult,
          },
        };
      })
    );

    result = await sendChatWithRetry(chat, functionResponses);
    response = result.response;
  }

  return {
    text: sanitizeGroqReplyText(response.text(), true),
    provider: "gemini",
    model: GEMINI_MODEL,
  };
}

/**
 * Executa o assistente Josué IA com reconhecimento prévio ISPFY + SmartOLT e Function Calling.
 * Motor primário: Groq (baixa latência) com fallback automático para Gemini.
 */
export async function runJosueChatDetailed(params: {
  messages: Array<{ isAdmin?: boolean; content: string; user?: string }>;
  clientName?: string;
  contextInfo?: string;
  mode?: "autonomous" | "copilot";
  phone?: string;
  chatId?: string;
  cpf?: string;
  clientId?: string;
  preloadedClient?: any;
  deliveryTarget?: JosueDeliveryTarget;
}): Promise<JosueRunResult> {
  requireAnyAiProvider();

  const mode = params.mode === "copilot" ? "copilot" : "autonomous";
  const ispfy = getIspfyService();
  const isGroup = isGroupIdentifier(params.chatId, params.contextInfo);

  // Extrai possível CPF citado no contextInfo quando não vier explícito
  let inferredCpf = normalizeDigits(params.cpf || "");
  if (!inferredCpf && params.contextInfo) {
    const cpfMatch = params.contextInfo.match(/\b(\d{3}\.?\d{3}\.?\d{3}-?\d{2}|\d{11}|\d{14})\b/);
    if (cpfMatch) inferredCpf = cpfMatch[1].replace(/\D/g, "");
  }

  const dossier = isGroup
    ? null
    : await resolveFullClientDossier({
        ispfy,
        cpf: inferredCpf || undefined,
        clientId: params.clientId,
        phone: params.phone,
        chatId: params.chatId,
        preloadedClient: params.preloadedClient,
      }).catch((err) => {
        console.warn("⚠️ [Josué IA] Falha ao pré-carregar dossiê ISPFY+SmartOLT:", err?.message || err);
        return null;
      });

  const execCtx: JosueExecutionContext = {
    mode,
    ispfy,
    phone: params.phone,
    chatId: params.chatId,
    knownCpf: dossier?.cpf || inferredCpf || undefined,
    knownClientId: dossier?.clientId || params.clientId || undefined,
    dossier,
    deliveryTarget: params.deliveryTarget,
    sentPixCount: 0,
    sentPdfCount: 0,
  };

  const dossierContext = dossier ? buildClientDossierContextText(dossier) : undefined;
  const systemInstruction = buildJosueSystemInstruction({
    contextInfo: params.contextInfo,
    dossierContext,
    mode,
  });

  const resolvedName = params.clientName || dossier?.name || "Cliente";
  let modelReply: { text: string; provider: "groq" | "gemini"; model: string };

  if (hasGroqConfigured()) {
    try {
      const groqRes = await runJosueWithGroq({
        messages: params.messages,
        clientName: resolvedName,
        systemInstruction,
        mode,
        execCtx,
      });
      if (groqRes.text?.trim()) {
        modelReply = groqRes;
      } else {
        modelReply = await runJosueWithGemini({
          messages: params.messages,
          clientName: resolvedName,
          systemInstruction,
          mode,
          execCtx,
        });
      }
    } catch (groqErr: any) {
      console.warn(
        `⚠️ [Josué IA] Groq falhou (${groqErr?.message || groqErr}), tentando fallback Gemini...`
      );
      if (!getOptionalGeminiKey()) {
        throw groqErr;
      }
      modelReply = await runJosueWithGemini({
        messages: params.messages,
        clientName: resolvedName,
        systemInstruction,
        mode,
        execCtx,
      });
    }
  } else {
    modelReply = await runJosueWithGemini({
      messages: params.messages,
      clientName: resolvedName,
      systemInstruction,
      mode,
      execCtx,
    });
  }

  return {
    text: modelReply.text,
    provider: modelReply.provider,
    model: modelReply.model,
    stagedPdf: execCtx.stagedPdf,
    sentPixCount: execCtx.sentPixCount,
    sentPdfCount: execCtx.sentPdfCount,
    resolvedClientId: execCtx.dossier?.clientId || execCtx.knownClientId,
    resolvedCpf: execCtx.dossier?.cpf || execCtx.knownCpf,
    resolvedOnuSn: execCtx.dossier?.onu?.sn,
  };
}

/**
 * Compatibilidade direta para chamadas que esperam apenas a string de resposta.
 */
export async function runJosueChat(params: {
  messages: Array<{ isAdmin?: boolean; content: string; user?: string }>;
  clientName?: string;
  contextInfo?: string;
  mode?: "autonomous" | "copilot";
  phone?: string;
  chatId?: string;
  cpf?: string;
  clientId?: string;
  preloadedClient?: any;
  deliveryTarget?: JosueDeliveryTarget;
}): Promise<string> {
  const result = await runJosueChatDetailed(params);
  return result.text;
}

/**
 * Proxy autenticado para o assistente "Josué" / Copiloto IA (chat no painel) com Function Calling no ISPFY + SmartOLT.
 */
export const aiChatJosue = functions
  .runWith({ secrets: ["GEMINI_API_KEY"], timeoutSeconds: 60, memory: "512MB" })
  .https.onCall(async (data, context) => {
    verifyAuth(context);

    const rawMessages = Array.isArray(data?.messages) ? data.messages : [];
    const clientName = String(data?.clientName || "Cliente");
    const contextInfo =
      typeof data?.contextInfo === "string" && data.contextInfo.trim()
        ? data.contextInfo.trim().slice(0, 2000)
        : undefined;
    const mode: "autonomous" | "copilot" =
      data?.mode === "copilot" ? "copilot" : "autonomous";
    const chatId = typeof data?.chatId === "string" ? data.chatId.trim() : undefined;
    const clientPhone =
      typeof data?.clientPhone === "string" ? data.clientPhone.trim() : undefined;
    const cpf = typeof data?.cpf === "string" ? data.cpf.trim() : undefined;
    const clientId = typeof data?.clientId === "string" ? data.clientId.trim() : undefined;

    if (rawMessages.length === 0 && mode !== "copilot") {
      throw new functions.https.HttpsError(
        "invalid-argument",
        "Lista de mensagens é obrigatória."
      );
    }

    try {
      const result = await runJosueChatDetailed({
        messages: rawMessages,
        clientName,
        contextInfo,
        mode,
        chatId,
        phone: clientPhone,
        cpf,
        clientId,
      });
      return {
        text: result.text,
        provider: result.provider,
        model: result.model,
        ...(result.stagedPdf ? { stagedPdf: result.stagedPdf } : {}),
      };
    } catch (error: any) {
      console.error("❌ Erro no aiChatJosue:", error);
      if (error?.message?.includes("503") || error?.message?.includes("429")) {
        return {
          text: "Puxa, meus servidores estão passando por uma instabilidade momentânea (muito movimento hoje!). Você poderia mandar um 'Oi' de novo daqui a um minutinho? 🙏",
        };
      }
      return {
        text: "Puxa, deu um tilt aqui no meu sistema... 😵 Pode repetir o que você precisa? O Josué aqui está pronto para tentar de novo!",
      };
    }
  });

const ALLOWED_GEMINI_PROXY_MODELS = new Set([
  "gemini-2.5-flash",
  "gemini-2.0-flash",
  "gemini-1.5-flash",
]);

/**
 * Proxy autenticado para chamadas de IA do app mobile (Gemini com fallback OpenAI-compatible no servidor),
 * mantendo chaves fora do bundle do aplicativo.
 */
export const geminiGenerateProxy = functions
  .runWith({ secrets: ["GEMINI_API_KEY"], timeoutSeconds: 60, memory: "256MB" })
  .https.onCall(async (data, context) => {
    verifyAuth(context);

    const requestedModel =
      typeof data?.model === "string" ? data.model.trim() : "gemini-2.5-flash";
    const model = ALLOWED_GEMINI_PROXY_MODELS.has(requestedModel)
      ? requestedModel
      : "gemini-2.5-flash";

    if (!data?.contents || !Array.isArray(data.contents)) {
      throw new functions.https.HttpsError(
        "invalid-argument",
        "Campo 'contents' obrigatório."
      );
    }

    const payload: Record<string, any> = {
      contents: data.contents,
    };
    if (data.systemInstruction) payload.systemInstruction = data.systemInstruction;
    if (data.tools) payload.tools = data.tools;
    if (data.generationConfig) payload.generationConfig = data.generationConfig;

    const apiKey = getOptionalGeminiKey();
    if (apiKey) {
      try {
        const response = await axios.post(
          `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`,
          payload,
          {
            headers: { "Content-Type": "application/json" },
            timeout: 45000,
          }
        );
        return response.data;
      } catch (error: any) {
        console.warn(
          "⚠️ [geminiGenerateProxy] Gemini falhou, tentando fallback gratuito no servidor:",
          error?.response?.status || error?.message
        );
      }
    }

    const fallbackResponse = await callFreeAiFallbackServer(payload);
    if (fallbackResponse) {
      return fallbackResponse;
    }

    throw new functions.https.HttpsError(
      "failed-precondition",
      "Nenhum provedor de IA configurado ou disponível no servidor (GEMINI_API_KEY, GROQ_API_KEY, CEREBRAS_API_KEY ou OPENROUTER_API_KEY)."
    );
  });

