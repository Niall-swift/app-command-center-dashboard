import { ispfyService } from '@/services/ispfy/ispfyService';
import { calculateDaysOverdue, formatDate } from '@/services/whapi/messageTemplates';
import type {
  ISPFYClienteContato,
  ISPFYClienteData,
  ISPFYContratoData,
  ISPFYFaturaData,
} from '@/types/ispfy';
import type { GroupedClients, WhapiBulkRecipient } from '@/types/whapi';

export interface BulkIspfyDataset {
  clientes: ISPFYClienteData[];
  faturas: ISPFYFaturaData[];
  blockedContracts: ISPFYContratoData[];
  allContracts: ISPFYContratoData[];
  allContatos: ISPFYClienteContato[];
}

export interface BulkDataIndex {
  clienteById: Map<string, ISPFYClienteData>;
  contratoById: Map<string, ISPFYContratoData>;
  contatosByClienteId: Map<string, ISPFYClienteContato[]>;
}

export type DueDateScope = 'month' | 'overdue_all' | 'open_all';
export type DueBucket = 'overdue' | 'today' | 'upcoming';

export interface EnrichedGroupedClients extends GroupedClients {
  totalValor: number;
  diasAtraso: number;
  bucket: DueBucket;
}

export interface BlockedContractEntry {
  contract: ISPFYContratoData;
  cliente?: ISPFYClienteData;
  nomeCliente: string;
  phones: string[];
  primaryPhone: string;
  faturasAtrasadas: ISPFYFaturaData[];
  totalValor: number;
  oldestDueDate: string;
  diasAtraso: number;
  recipient: WhapiBulkRecipient | null;
}

export const BRL_BULK = new Intl.NumberFormat('pt-BR', {
  style: 'currency',
  currency: 'BRL',
});

export function getLocalTodayIso(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function normalizeBrDigits(ph: string): string {
  const clean = String(ph || '').replace(/\D/g, '');
  if (!clean) return '';
  return clean.startsWith('55') ? clean : `55${clean}`;
}

export function formatEtaDuration(totalSeconds: number): string {
  if (!Number.isFinite(totalSeconds) || totalSeconds <= 0) return 'menos de 1 min';
  const hrs = Math.floor(totalSeconds / 3600);
  const mins = Math.floor((totalSeconds % 3600) / 60);
  const secs = Math.floor(totalSeconds % 60);
  if (hrs > 0) return `${hrs}h ${mins}min`;
  if (mins > 0) return `${mins}min ${secs > 0 ? `${secs}s` : ''}`.trim();
  return `${secs}s`;
}

export function extractPixCode(fatura?: ISPFYFaturaData | null): string | undefined {
  if (!fatura || typeof fatura !== 'object') return undefined;
  const direct = [
    fatura.pix_copia_cola,
    fatura.pix_copia_e_cola,
    fatura.pix_qrcode,
    fatura.qrcode_text,
    fatura.qr_code,
    fatura.gateway_link,
    fatura.link_getwere,
    fatura.url_boleto,
    (fatura as Record<string, unknown>).b_link_getwere,
  ];
  for (const val of direct) {
    if (typeof val === 'string') {
      const clean = val.trim();
      if (clean.startsWith('000201') && clean.length > 25) return clean;
    }
  }
  return undefined;
}

export function extractBoletoLink(fatura?: ISPFYFaturaData | null): string {
  if (!fatura || typeof fatura !== 'object') return '';
  const candidates = [
    fatura.gateway_link,
    fatura.link_getwere,
    fatura.url_boleto,
    (fatura as Record<string, unknown>).b_link_getwere,
  ];
  for (const val of candidates) {
    if (typeof val === 'string') {
      const clean = val.trim();
      if (clean.startsWith('http')) return clean;
    }
  }
  return '';
}

export function buildBulkDataIndex(dataset: BulkIspfyDataset): BulkDataIndex {
  const clienteById = new Map<string, ISPFYClienteData>();
  for (const c of dataset.clientes) {
    if (c.id) clienteById.set(String(c.id), c);
  }

  const contratoById = new Map<string, ISPFYContratoData>();
  for (const ct of dataset.allContracts) {
    if (ct.id) contratoById.set(String(ct.id), ct);
  }

  const contatosByClienteId = new Map<string, ISPFYClienteContato[]>();
  for (const cc of dataset.allContatos) {
    const cid = String(cc.id_cliente || '');
    if (!cid) continue;
    const arr = contatosByClienteId.get(cid);
    if (arr) {
      arr.push(cc);
    } else {
      contatosByClienteId.set(cid, [cc]);
    }
  }

  return { clienteById, contratoById, contatosByClienteId };
}

export function resolveInvoiceClientId(fatura: ISPFYFaturaData, index: BulkDataIndex): string {
  const directId = String(
    fatura.id_cliente || (fatura as Record<string, unknown>).cliente_id || ''
  ).trim();
  if (directId) return directId;
  if (fatura.id_contrato) {
    const ct = index.contratoById.get(String(fatura.id_contrato));
    if (ct?.id_cliente) return String(ct.id_cliente).trim();
  }
  return '';
}

export function resolveClientName(cliente: ISPFYClienteData | undefined, fallbackId?: string): string {
  if (!cliente) return fallbackId ? `Cliente #${fallbackId}` : 'Cliente';
  return (
    String(
      cliente.nome_razao || cliente.razao || cliente.nome || cliente.fantasia_apelido || ''
    ).trim() || (fallbackId ? `Cliente #${fallbackId}` : 'Cliente')
  );
}

export function resolveClientPhones(
  cliente: ISPFYClienteData,
  index: BulkDataIndex
): string[] {
  const seen = new Set<string>();
  const phones: string[] = [];

  const pushIfValid = (raw?: string | null) => {
    const str = String(raw || '').trim();
    const digits = normalizeBrDigits(str);
    if (digits.length < 10 || seen.has(digits)) return;
    seen.add(digits);
    phones.push(digits);
  };

  for (const p of ispfyService.getClientPhones(cliente)) {
    pushIfValid(p);
  }

  const cid = String(cliente.id || '');
  if (cid) {
    const contatos = index.contatosByClienteId.get(cid) || [];
    const sorted = [...contatos].sort((a, b) =>
      a.tipo_contato === 'c' ? -1 : b.tipo_contato === 'c' ? 1 : 0
    );
    for (const cc of sorted) {
      if (String(cc.pode_enviar_mensagem || '').toLowerCase() === 'n') continue;
      pushIfValid(cc.contato);
    }
  }

  return phones;
}

export function groupInvoicesByDueDate(
  dataset: BulkIspfyDataset,
  index: BulkDataIndex,
  scope: DueDateScope
): EnrichedGroupedClients[] {
  const groups = new Map<string, WhapiBulkRecipient[]>();
  const seenByGroupClient = new Set<string>();

  const now = new Date();
  const currentMonth = now.getMonth();
  const currentYear = now.getFullYear();
  const todayIso = getLocalTodayIso();

  for (const fatura of dataset.faturas) {
    if (fatura.data_pagamento) continue;
    const dueIso = String(fatura.data_vencimento || '').split(' ')[0];
    if (!dueIso || dueIso.length < 10) continue;

    if (scope === 'month') {
      const [ano, mes] = dueIso.split('-').map(Number);
      if (mes - 1 !== currentMonth || ano !== currentYear) continue;
    } else if (scope === 'overdue_all') {
      if (dueIso >= todayIso) continue;
    }

    const idCliente = resolveInvoiceClientId(fatura, index);
    if (!idCliente) continue;
    const cliente = index.clienteById.get(idCliente);
    if (!cliente) continue;

    const phones = resolveClientPhones(cliente, index);
    if (phones.length === 0) continue;

    const dedupeKey = `${dueIso}::${idCliente}`;
    if (seenByGroupClient.has(dedupeKey)) continue;
    seenByGroupClient.add(dedupeKey);

    const valor = parseFloat(String(fatura.valor || '0')) || 0;
    const pix = extractPixCode(fatura);
    const link = pix
      ? `👇 O seu código Pix Copia e Cola é esse abaixo:\n\n${pix}`
      : extractBoletoLink(fatura);

    const recipient: WhapiBulkRecipient = {
      clienteId: String(cliente.id || idCliente),
      nome: resolveClientName(cliente, idCliente),
      telefone: phones[0],
      allPhones: phones,
      fatura: {
        id: String(fatura.id || ''),
        valor,
        dataVencimento: dueIso,
        diasAtraso: calculateDaysOverdue(dueIso),
        linkBoleto: link,
        pixCopiaCola: pix,
      },
    };

    const arr = groups.get(dueIso);
    if (arr) {
      arr.push(recipient);
    } else {
      groups.set(dueIso, [recipient]);
    }
  }

  return Array.from(groups.entries())
    .sort(([dateA], [dateB]) => dateA.localeCompare(dateB))
    .map(([date, clients]) => {
      const diasAtraso = calculateDaysOverdue(date);
      const totalValor = clients.reduce((sum, c) => sum + (c.fatura.valor || 0), 0);

      let bucket: DueBucket = 'upcoming';
      let label = `Vencimento: ${formatDate(date)}`;
      let color = 'bg-emerald-500';
      let icon = '🟢';

      if (diasAtraso > 0) {
        bucket = 'overdue';
        color = 'bg-rose-500';
        icon = '🔴';
        label += ` (${diasAtraso} dia${diasAtraso > 1 ? 's' : ''} de atraso)`;
      } else if (diasAtraso === 0) {
        bucket = 'today';
        color = 'bg-amber-500';
        icon = '🟡';
        label += ' (Vence Hoje)';
      } else {
        bucket = 'upcoming';
        color = 'bg-emerald-500';
        icon = '🟢';
        label += ' (A vencer)';
      }

      return {
        group: date,
        label,
        count: clients.length,
        clients,
        color,
        icon,
        totalValor,
        diasAtraso,
        bucket,
      };
    });
}

export function buildAllOpenRecipients(
  dataset: BulkIspfyDataset,
  index: BulkDataIndex
): WhapiBulkRecipient[] {
  const byClient = new Map<string, WhapiBulkRecipient>();

  for (const fatura of dataset.faturas) {
    if (fatura.data_pagamento) continue;
    const dueIso = String(fatura.data_vencimento || '').split(' ')[0];
    if (!dueIso) continue;

    const idCliente = resolveInvoiceClientId(fatura, index);
    if (!idCliente) continue;
    const cliente = index.clienteById.get(idCliente);
    if (!cliente) continue;

    const phones = resolveClientPhones(cliente, index);
    if (phones.length === 0) continue;

    const existing = byClient.get(idCliente);
    if (existing && dueIso >= existing.fatura.dataVencimento) {
      continue;
    }

    const pix = extractPixCode(fatura);
    const link = pix
      ? `👇 O seu código Pix Copia e Cola é esse abaixo:\n\n${pix}`
      : extractBoletoLink(fatura);

    byClient.set(idCliente, {
      clienteId: idCliente,
      nome: resolveClientName(cliente, idCliente),
      telefone: phones[0],
      allPhones: phones,
      fatura: {
        id: String(fatura.id || ''),
        valor: parseFloat(String(fatura.valor || '0')) || 0,
        dataVencimento: dueIso,
        diasAtraso: calculateDaysOverdue(dueIso),
        linkBoleto: link,
        pixCopiaCola: pix,
      },
    });
  }

  return Array.from(byClient.values()).sort((a, b) => a.nome.localeCompare(b.nome));
}

export function buildBlockedRecipientEntries(
  dataset: BulkIspfyDataset,
  index: BulkDataIndex
): BlockedContractEntry[] {
  const todayIso = getLocalTodayIso();
  const overdueByClient = new Map<string, ISPFYFaturaData[]>();

  for (const f of dataset.faturas) {
    if (f.data_pagamento) continue;
    const dueIso = String(f.data_vencimento || '').split(' ')[0];
    if (!dueIso || dueIso >= todayIso) continue;
    const cid = resolveInvoiceClientId(f, index);
    if (!cid) continue;
    const list = overdueByClient.get(cid);
    if (list) list.push(f);
    else overdueByClient.set(cid, [f]);
  }

  return dataset.blockedContracts.map((contract) => {
    const cid = String(contract.id_cliente || '').trim();
    const cliente = cid ? index.clienteById.get(cid) : undefined;
    const phones = cliente ? resolveClientPhones(cliente, index) : [];
    const primaryPhone = phones[0] || '';
    const faturasAtrasadas = [...(overdueByClient.get(cid) || [])].sort((a, b) =>
      String(a.data_vencimento || '').localeCompare(String(b.data_vencimento || ''))
    );

    const totalValor = faturasAtrasadas.reduce(
      (sum, f) => sum + (parseFloat(String(f.valor || '0')) || 0),
      0
    );
    const oldest = faturasAtrasadas[0];
    const oldestDueDate = String(oldest?.data_vencimento || '').split(' ')[0];
    const diasAtraso = oldestDueDate ? calculateDaysOverdue(oldestDueDate) : 0;

    let recipient: WhapiBulkRecipient | null = null;
    if (primaryPhone && oldest) {
      const pix = extractPixCode(oldest);
      const link = pix
        ? `👇 O seu código Pix Copia e Cola é esse abaixo:\n\n${pix}`
        : extractBoletoLink(oldest);
      recipient = {
        clienteId: cid,
        contractId: String(contract.id || ''),
        nome: resolveClientName(cliente, cid),
        telefone: primaryPhone,
        allPhones: phones,
        fatura: {
          id: String(oldest.id || ''),
          valor: totalValor,
          dataVencimento: oldestDueDate,
          diasAtraso,
          linkBoleto: link,
          pixCopiaCola: pix,
          totalFaturasAtrasadas: faturasAtrasadas.length,
        },
      };
    }

    return {
      contract,
      cliente,
      nomeCliente: resolveClientName(cliente, cid),
      phones,
      primaryPhone,
      faturasAtrasadas,
      totalValor,
      oldestDueDate,
      diasAtraso,
      recipient,
    };
  });
}
