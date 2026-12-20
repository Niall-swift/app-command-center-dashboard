/**
 * Gemini AI Service
 * Encaminha a geração de mensagens e análises para a Cloud Function autenticada (aiGenerateCopy),
 * mantendo a chave Gemini protegida no servidor.
 */

import { httpsCallable } from 'firebase/functions';
import { functions } from '@/config/firebase';

export interface GeminiMessageParams {
  nomeCliente: string;
  valor: string;            // ex: "R$ 89,90"
  dataVencimento: string;   // ex: "05/03/2026"
  diasAtraso: number;       // >0 = atrasado, 0 = vence hoje, <0 = a vencer
  linkBoleto: string;
}

export interface GeminiBlockedMessageParams {
  nomeCliente: string;
  dataVencimento: string;  // ex: "05/03/2026" — fatura mais antiga
  totalFaturas: number;    // quantas faturas estão em aberto
  valorTotal: string;      // ex: "R$ 189,80" — soma de todas
  linkBoleto?: string;     // link de pagamento da fatura mais antiga (quando disponível)
}

export interface FinancialWalletBreakdownItem {
  name: string;
  total: string;
  sharePercent: number;
  count: number;
  today: string;
}

export interface FinancialDebtorContextItem {
  nome: string;
  valor: string;
  qtdFaturas?: number;
  maxDaysOverdue?: number;
  oldestDueDate?: string;
}

export interface FinancialAnalysisParams {
  inflow: string;
  outflow: string;
  balance: string;
  debtTotal: string;
  period: string;
  selectedWallet?: string;
  todayRevenue?: string;
  todayCount?: number;
  monthRevenue?: string;
  monthCount?: number;
  openDueThisMonth?: string;
  projectedMonthRevenue?: string;
  monthCollectionRate?: number;
  dailyAverage?: string;
  averageTicketPaid?: string;
  totalOpen?: string;
  countOpen?: number;
  countOverdue?: number;
  overdueClientsCount?: number;
  activeContractsCount?: number;
  delinquencyRate?: number;
  peakDay?: { date: string; value: string };
  walletsBreakdown?: FinancialWalletBreakdownItem[];
  topDebtors: FinancialDebtorContextItem[];
}

export interface FinancialAiInsight {
  title: string;
  detail: string;
  impactLabel: string;
  priority: 'alta' | 'media' | 'oportunidade';
}

export interface FinancialAiRecommendedAction {
  label: string;
  reason: string;
  promptSeed: string;
}

export interface FinancialCopilotBrief {
  healthScore: number;
  healthStatus: 'saudavel' | 'atencao' | 'critico';
  headline: string;
  insights: FinancialAiInsight[];
  recommendedActions: FinancialAiRecommendedAction[];
}

export interface FinancialQaParams {
  question: string;
  metricsContext: FinancialAnalysisParams;
  history?: Array<{ role: 'user' | 'assistant'; content: string }>;
}

export interface IndividualDebtParams {
  nomeCliente: string;
  valorOriginal: string;
  diasAtraso: number;
  dataVencimento: string;
  qtdFaturas?: number;
  tone?: 'amigavel' | 'acordo' | 'firme';
  linkBoleto?: string;
  pixCopiaCola?: string;
}

export interface BulkCampaignParams {
  objective: string;
  tone?: 'amigavel' | 'informativo' | 'promocional' | 'urgente';
  audienceLabel?: string;
}

type CopyTaskType =
  | 'billing'
  | 'blocked'
  | 'bulk_campaign'
  | 'financial_analysis'
  | 'financial_copilot_brief'
  | 'financial_qa'
  | 'individual_debt';

async function invokeAiCopy<T extends object>(task: CopyTaskType, payload: T): Promise<string | null> {
  try {
    const callable = httpsCallable<{ task: CopyTaskType; payload: T }, { text: string | null }>(
      functions,
      'aiGenerateCopy'
    );
    const result = await callable({ task, payload });
    return result.data?.text ?? null;
  } catch (error) {
    console.error(`❌ Erro ao chamar Cloud Function aiGenerateCopy (${task}):`, error);
    return null;
  }
}

/**
 * Gera uma mensagem de cobrança humanizada usando o Google Gemini via backend seguro.
 * Em caso de erro, retorna null para que o chamador use o fallback.
 */
export async function generateAIBillingMessage(params: GeminiMessageParams): Promise<string | null> {
  return invokeAiCopy('billing', params);
}

/**
 * Gera uma mensagem humanizada para cliente BLOQUEADO usando o Google Gemini via backend seguro.
 * Em caso de erro, retorna null para que o chamador use o fallback.
 */
export async function generateAIBlockedMessage(params: GeminiBlockedMessageParams): Promise<string | null> {
  return invokeAiCopy('blocked', params);
}

/**
 * Gera uma análise financeira humanizada para o gestor via backend seguro.
 */
export async function generateFinancialAnalysis(params: FinancialAnalysisParams): Promise<string | null> {
  return invokeAiCopy('financial_analysis', params);
}

/**
 * Gera diagnóstico CFO estruturado em JSON para o Copiloto Financeiro.
 */
export async function generateFinancialCopilotBrief(
  params: FinancialAnalysisParams
): Promise<FinancialCopilotBrief | null> {
  const raw = await invokeAiCopy('financial_copilot_brief', params);
  if (!raw) return null;
  try {
    const cleaned = raw.replace(/^```json\s*/i, '').replace(/```$/i, '').trim();
    const parsed = JSON.parse(cleaned) as Partial<FinancialCopilotBrief>;
    if (typeof parsed.headline !== 'string' || !Array.isArray(parsed.insights)) {
      return null;
    }
    return {
      healthScore: Math.max(0, Math.min(100, Number(parsed.healthScore ?? 70) || 70)),
      healthStatus:
        parsed.healthStatus === 'saudavel' ||
        parsed.healthStatus === 'atencao' ||
        parsed.healthStatus === 'critico'
          ? parsed.healthStatus
          : 'atencao',
      headline: parsed.headline,
      insights: parsed.insights.slice(0, 4),
      recommendedActions: Array.isArray(parsed.recommendedActions)
        ? parsed.recommendedActions.slice(0, 4)
        : [],
    };
  } catch (err) {
    console.warn('Falha ao parsear JSON do Copiloto Financeiro:', err);
    return null;
  }
}

/**
 * Responde perguntas estratégicas e simulações sobre os dados atuais do Caixa ISPFY.
 */
export async function askFinancialCopilot(params: FinancialQaParams): Promise<string | null> {
  return invokeAiCopy('financial_qa', params);
}

export async function generateBulkCampaignCopy(params: BulkCampaignParams): Promise<string | null> {
  return invokeAiCopy('bulk_campaign', params);
}

/**
 * Gera uma abordagem de cobrança ÚNICA e hiper-humanizada para um devedor específico via backend seguro.
 */
export async function generateIndividualDebtMessage(params: IndividualDebtParams): Promise<string | null> {
  return invokeAiCopy('individual_debt', params);
}
