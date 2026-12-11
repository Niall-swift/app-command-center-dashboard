/**
 * Resolucao unificada de faturas abertas no ISPFY e renderizacao server-side em PDF A4 real (%PDF-)
 * com logo, QR Code PIX e codigo de barras oficiais extraidos do HTML do ISPFY via Canvas PDF.
 */

import * as admin from "firebase-admin";
import { randomUUID } from "crypto";
import type * as CanvasLib from "canvas";
import {
  formatCpfCnpjMask,
  IspfyBackendService,
  normalizeDigits,
} from "../ispfyBackendService";

export interface ResolvedClientInvoice {
  id: string;
  valor: string;
  valorFormatted: string;
  vencimento: string;
  vencimentoBr: string;
  linhaDigitavel: string;
  pixCopiaCola: string;
  linkPublico: string;
  observacoes: string;
  parcela: string;
  status: string;
}

export interface GeneratedInvoicePdfArtifact {
  buffer: Buffer;
  dataUri: string;
  storageUrl: string | null;
  fileName: string;
  source: "ispfy_native_pdf" | "server_canvas_pdf";
}

function getCanvasApi(): typeof CanvasLib {
  // Carregamento sob demanda para nao pesar no cold start das demais Cloud Functions
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  return require("canvas") as typeof CanvasLib;
}

export function formatCurrencyBrValue(raw: unknown): string {
  const num = Number(String(raw ?? "0").replace(",", "."));
  if (!Number.isFinite(num)) return String(raw || "0,00");
  return `R$ ${num.toFixed(2).replace(".", ",")}`;
}

export function formatDateBrValue(raw: unknown): string {
  const clean = String(raw ?? "").trim().split(" ")[0];
  if (/^\d{4}-\d{2}-\d{2}$/.test(clean)) {
    const [y, m, d] = clean.split("-");
    return `${d}/${m}/${y}`;
  }
  return clean || "N/D";
}

function normalizeSortDateIso(raw: unknown): string {
  const clean = String(raw ?? "").trim().split(" ")[0];
  if (/^\d{2}\/\d{2}\/\d{4}$/.test(clean)) {
    const [d, m, y] = clean.split("/");
    return `${y}-${m}-${d}`;
  }
  return clean || "9999-12-31";
}

function wrapFixedChars(text: string, maxChars: number): string[] {
  const clean = String(text || "").trim();
  if (!clean) return [];
  const lines: string[] = [];
  for (let i = 0; i < clean.length; i += maxChars) {
    lines.push(clean.slice(i, i + maxChars));
  }
  return lines;
}

function wrapWords(ctx: CanvasLib.CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  const words = String(text || "").trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  const lines: string[] = [];
  let current = "";
  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (ctx.measureText(candidate).width <= maxWidth) {
      current = candidate;
    } else {
      if (current) lines.push(current);
      if (ctx.measureText(word).width > maxWidth) {
        lines.push(...wrapFixedChars(word, 48));
        current = "";
      } else {
        current = word;
      }
    }
  }
  if (current) lines.push(current);
  return lines;
}

function drawRoundedBox(
  ctx: CanvasLib.CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

interface ExtractedBoletoImages {
  logo: CanvasLib.Image | null;
  barcode: CanvasLib.Image | null;
  pixQr: CanvasLib.Image | null;
}

async function extractImagesFromIspfyHtml(html: string): Promise<ExtractedBoletoImages> {
  const result: ExtractedBoletoImages = { logo: null, barcode: null, pixQr: null };
  if (!html) return result;

  const { loadImage } = getCanvasApi();
  const dataUris = Array.from(
    new Set(
      Array.from(
        html.matchAll(/src=["'](data:image\/(?:png|jpeg|jpg|webp|gif);base64,[^"']+)["']/gi)
      ).map((m) => m[1])
    )
  ).slice(0, 12);

  if (dataUris.length === 0) return result;

  const loaded = await Promise.all(
    dataUris.map(async (uri, index) => {
      try {
        const img = await loadImage(uri);
        return { img, index };
      } catch {
        return null;
      }
    })
  );

  for (const item of loaded) {
    if (!item) continue;
    const { img } = item;
    const w = img.width || 0;
    const h = img.height || 0;
    if (w <= 0 || h <= 0) continue;

    // QR Code PIX é quadrado (>= 60x60)
    if (!result.pixQr && Math.abs(w - h) <= 12 && w >= 60) {
      result.pixQr = img;
      continue;
    }

    // Código de barras é largo e baixo
    if (w >= 140 && h >= 18 && w / h >= 2.2) {
      if (!result.barcode || w > (result.barcode.width || 0)) {
        result.barcode = img;
      }
      continue;
    }

    // Logo costuma ser a primeira imagem nao-barcode e nao-QR
    if (!result.logo && w >= 40 && h >= 20) {
      result.logo = img;
    }
  }

  return result;
}

/**
 * Unifica faturas em aberto do assinante combinando `/api/tool/assinante/boleto`,
 * `assinanteInfo.contratos[].cobrancas[]` e `/api/object/cliente/contrato/cobranca`.
 */
export async function fetchUnifiedOpenInvoices(
  ispfy: IspfyBackendService,
  params: {
    cpf?: string;
    clientId?: string;
    assinanteInfo?: any;
  }
): Promise<ResolvedClientInvoice[]> {
  let doc = normalizeDigits(params.cpf || params.assinanteInfo?.cpf_cnpj || "");
  let clientId = String(params.clientId || params.assinanteInfo?.id || "").trim();
  let infoObj = params.assinanteInfo || null;

  if (!infoObj && (doc || clientId)) {
    if (doc) {
      infoObj = await ispfy.consultarAssinanteInfo(doc).catch(() => null);
    } else if (clientId) {
      const cli = await ispfy.buscarClientePorId(clientId).catch(() => null);
      if (cli?.cpf_cnpj) {
        doc = normalizeDigits(cli.cpf_cnpj);
        infoObj = await ispfy.consultarAssinanteInfo(doc).catch(() => null);
      }
    }
  }

  if (infoObj) {
    if (!clientId && infoObj.id) clientId = String(infoObj.id);
    if (!doc && infoObj.cpf_cnpj) doc = normalizeDigits(infoObj.cpf_cnpj);
  }

  const [toolBoletosRes, objectBoletosRes] = await Promise.all([
    doc
      ? ispfy.consultarBoletosAssinante(doc, { status: "pagar" }).catch(() => [])
      : Promise.resolve([]),
    clientId ? ispfy.buscarFaturasAbertasPorCliente(clientId).catch(() => []) : Promise.resolve([]),
  ]);

  const byId = new Map<string, ResolvedClientInvoice>();

  const upsert = (candidate: Partial<ResolvedClientInvoice> & { id: string }) => {
    const id = String(candidate.id || "").trim();
    if (!id) return;
    const prev = byId.get(id);
    const valor = String(candidate.valor || prev?.valor || "0.00");
    const vencimento = String(candidate.vencimento || prev?.vencimento || "");
    byId.set(id, {
      id,
      valor,
      valorFormatted: formatCurrencyBrValue(valor),
      vencimento,
      vencimentoBr: formatDateBrValue(vencimento),
      linhaDigitavel: String(candidate.linhaDigitavel || prev?.linhaDigitavel || "").trim(),
      pixCopiaCola: String(candidate.pixCopiaCola || prev?.pixCopiaCola || "").trim(),
      linkPublico: String(candidate.linkPublico || prev?.linkPublico || "").trim(),
      observacoes: String(
        candidate.observacoes || prev?.observacoes || "Mensalidade de internet"
      ).trim(),
      parcela: String(candidate.parcela || prev?.parcela || "").trim(),
      status: String(candidate.status || prev?.status || "aberto").trim(),
    });
  };

  // 1. Cobrancas dentro de assinante/info (mais completas com PIX EMV e linha digitavel)
  const contratos = Array.isArray(infoObj?.contratos) ? infoObj.contratos : [];
  for (const contrato of contratos) {
    const cobrancas = Array.isArray(contrato?.cobrancas) ? contrato.cobrancas : [];
    for (const c of cobrancas) {
      const st = String(c?.status || "").toLowerCase();
      if (c?.data_pagamento || c?.data_exclusao || st === "pago" || st === "excluido") continue;
      if (st && st !== "aberto" && st !== "vencido" && st !== "pendente") continue;
      upsert({
        id: String(c?.id || ""),
        valor: String(c?.valor || "0"),
        vencimento: String(c?.data_vencimento || c?.vencimento || ""),
        linhaDigitavel: String(c?.linha_digitavel || ""),
        pixCopiaCola: String(c?.pix_copia_cola || c?.qr_code || ""),
        linkPublico: String(c?.link_boleto || c?.link || ""),
        observacoes: String(c?.observacoes || c?.tipo_cobranca || "Mensalidade de internet"),
        parcela: String(c?.codigo_parcela || ""),
        status: st || "aberto",
      });
    }
  }

  // 2. Cobrancas diretas de /cliente/contrato/cobranca
  for (const f of objectBoletosRes) {
    upsert({
      id: String(f?.id || ""),
      valor: String(f?.valor || "0"),
      vencimento: String(f?.data_vencimento || f?.vencimento || ""),
      linhaDigitavel: String(f?.linha_digitavel || ""),
      pixCopiaCola: String(f?.pix_copia_cola || f?.qr_code || ""),
      linkPublico: String(f?.link_boleto || f?.link || ""),
      observacoes: String(f?.observacoes || f?.tipo_cobranca || "Mensalidade de internet"),
      parcela: String(f?.codigo_parcela || ""),
      status: String(f?.status || "aberto"),
    });
  }

  // 3. Rota tool `/api/tool/assinante/boleto` (traz `linkPublico` oficial de impressao)
  for (const b of toolBoletosRes) {
    upsert({
      id: String(b.id || ""),
      valor: String(b.valor || "0"),
      vencimento: String(b.vencimento || ""),
      linhaDigitavel: String(b.linha || ""),
      pixCopiaCola: String(b.pix || ""),
      linkPublico: String(b.linkPublico || b.linkInterno || ""),
      status: "aberto",
    });
  }

  return Array.from(byId.values()).sort((a, b) =>
    normalizeSortDateIso(a.vencimento).localeCompare(normalizeSortDateIso(b.vencimento))
  );
}

/**
 * Gera um PDF A4 real (%PDF-1.7) da fatura no servidor usando `node-canvas`,
 * reaproveitando logo, codigo de barras e QR Code PIX oficiais retornados pelo ISPFY HTML.
 */
export async function buildOrRenderInvoicePdfBuffer(params: {
  ispfy: IspfyBackendService;
  invoice: ResolvedClientInvoice;
  clientName: string;
  cpfCnpj?: string;
  address?: string;
}): Promise<{ buffer: Buffer; source: "ispfy_native_pdf" | "server_canvas_pdf" }> {
  const { ispfy, invoice } = params;
  const nativeOrHtml = await ispfy
    .obterBoletoPdfOuHtml(invoice.id, invoice.linkPublico || undefined)
    .catch(() => ({ kind: "error" as const, error: "ISPFY indisponivel" }));

  if (nativeOrHtml.kind === "pdf") {
    return { buffer: nativeOrHtml.buffer, source: "ispfy_native_pdf" };
  }

  const images: ExtractedBoletoImages =
    nativeOrHtml.kind === "html"
      ? await extractImagesFromIspfyHtml(nativeOrHtml.html)
      : { logo: null, barcode: null, pixQr: null };

  const { createCanvas } = getCanvasApi();
  const pageW = 595;
  const pageH = 842;
  const canvas = createCanvas(pageW, pageH, "pdf");
  const ctx = canvas.getContext("2d");

  // Fundo branco A4
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, pageW, pageH);

  // Cabecalho azul escuro institucional AVL Telecom
  ctx.fillStyle = "#172554";
  ctx.fillRect(0, 0, pageW, 92);

  if (images.logo) {
    const maxLogoW = 132;
    const maxLogoH = 52;
    const scale = Math.min(maxLogoW / images.logo.width, maxLogoH / images.logo.height, 1);
    const lw = images.logo.width * scale;
    const lh = images.logo.height * scale;
    drawRoundedBox(ctx, 32, 20, lw + 12, lh + 10, 8);
    ctx.fillStyle = "#ffffff";
    ctx.fill();
    ctx.drawImage(images.logo, 38, 25, lw, lh);
  } else {
    ctx.fillStyle = "#ffffff";
    ctx.font = "bold 22px sans-serif";
    ctx.fillText("AVL TELECOM", 34, 46);
    ctx.fillStyle = "#93c5fd";
    ctx.font = "11px sans-serif";
    ctx.fillText("Fibra Optica de Alta Velocidade", 34, 66);
  }

  ctx.textAlign = "right";
  ctx.fillStyle = "#ffffff";
  ctx.font = "bold 17px sans-serif";
  ctx.fillText("2ª VIA DE FATURA / BOLETO", pageW - 34, 44);
  ctx.fillStyle = "#bfdbfe";
  ctx.font = "11px sans-serif";
  ctx.fillText(
    `Fatura #${invoice.id}${invoice.parcela ? `  •  Parcela ${invoice.parcela}` : ""}`,
    pageW - 34,
    64
  );
  ctx.textAlign = "left";

  // Cartao de resumo: Vencimento e Valor
  let y = 114;
  drawRoundedBox(ctx, 32, y, pageW - 64, 78, 10);
  ctx.fillStyle = "#f8fafc";
  ctx.fill();
  ctx.strokeStyle = "#cbd5e1";
  ctx.lineWidth = 1;
  ctx.stroke();

  ctx.fillStyle = "#64748b";
  ctx.font = "bold 9px sans-serif";
  ctx.fillText("VENCIMENTO", 48, y + 24);
  ctx.fillStyle = "#0f172a";
  ctx.font = "bold 21px sans-serif";
  ctx.fillText(invoice.vencimentoBr, 48, y + 52);

  ctx.fillStyle = "#64748b";
  ctx.font = "bold 9px sans-serif";
  ctx.fillText("VALOR DA FATURA", 230, y + 24);
  ctx.fillStyle = "#047857";
  ctx.font = "bold 22px sans-serif";
  ctx.fillText(invoice.valorFormatted, 230, y + 52);

  ctx.textAlign = "right";
  ctx.fillStyle = "#64748b";
  ctx.font = "bold 9px sans-serif";
  ctx.fillText("STATUS", pageW - 48, y + 24);
  ctx.fillStyle = "#b45309";
  ctx.font = "bold 13px sans-serif";
  ctx.fillText("EM ABERTO", pageW - 48, y + 48);
  ctx.textAlign = "left";

  // Dados do Assinante
  y += 96;
  drawRoundedBox(ctx, 32, y, pageW - 64, 98, 10);
  ctx.fillStyle = "#ffffff";
  ctx.fill();
  ctx.strokeStyle = "#cbd5e1";
  ctx.lineWidth = 1;
  ctx.stroke();

  ctx.fillStyle = "#1e3a8a";
  ctx.font = "bold 10px sans-serif";
  ctx.fillText("DADOS DO ASSINANTE", 48, y + 20);

  const docFormatted = params.cpfCnpj
    ? formatCpfCnpjMask(normalizeDigits(params.cpfCnpj))
    : "Não informado";

  ctx.fillStyle = "#0f172a";
  ctx.font = "bold 12px sans-serif";
  ctx.fillText(String(params.clientName || "Cliente AVL").slice(0, 56), 48, y + 40);

  ctx.fillStyle = "#475569";
  ctx.font = "10px sans-serif";
  ctx.fillText(`CPF/CNPJ: ${docFormatted}`, 48, y + 57);
  ctx.fillText(`Descrição: ${invoice.observacoes.slice(0, 72)}`, 48, y + 73);
  if (params.address) {
    ctx.fillText(`Endereço: ${params.address.slice(0, 74)}`, 48, y + 89);
  }

  // Bloco PIX (QR Code oficial + Copia e Cola)
  y += 116;
  if (invoice.pixCopiaCola || images.pixQr) {
    const pixBoxH = 198;
    drawRoundedBox(ctx, 32, y, pageW - 64, pixBoxH, 10);
    ctx.fillStyle = "#f0fdf4";
    ctx.fill();
    ctx.strokeStyle = "#86efac";
    ctx.lineWidth = 1.2;
    ctx.stroke();

    ctx.fillStyle = "#065f46";
    ctx.font = "bold 11px sans-serif";
    ctx.fillText("PAGAMENTO INSTANTÂNEO VIA PIX (BAIXA AUTOMÁTICA)", 48, y + 22);

    let textStartX = 48;
    let textMaxW = pageW - 96;
    if (images.pixQr) {
      drawRoundedBox(ctx, 46, y + 36, 134, 134, 8);
      ctx.fillStyle = "#ffffff";
      ctx.fill();
      ctx.strokeStyle = "#bbf7d0";
      ctx.stroke();
      ctx.drawImage(images.pixQr, 53, y + 43, 120, 120);
      textStartX = 194;
      textMaxW = pageW - 32 - 194 - 16;
    }

    ctx.fillStyle = "#166534";
    ctx.font = "bold 10px sans-serif";
    ctx.fillText("Aponte a câmera do app do seu banco para o QR Code ou use o", textStartX, y + 44);
    ctx.fillText("PIX Copia e Cola abaixo:", textStartX, y + 58);

    if (invoice.pixCopiaCola) {
      ctx.font = "9px monospace";
      const pixLines = wrapFixedChars(invoice.pixCopiaCola, Math.floor(textMaxW / 5.4)).slice(0, 6);
      drawRoundedBox(ctx, textStartX, y + 68, textMaxW, 84, 6);
      ctx.fillStyle = "#ffffff";
      ctx.fill();
      ctx.strokeStyle = "#cbd5e1";
      ctx.stroke();

      ctx.fillStyle = "#0f172a";
      pixLines.forEach((line, idx) => {
        ctx.fillText(line, textStartX + 8, y + 84 + idx * 12);
      });
    }

    ctx.fillStyle = "#15803d";
    ctx.font = "9px sans-serif";
    ctx.fillText(
      "Após o pagamento via PIX, a compensação ocorre automaticamente em instantes.",
      textStartX,
      y + 172
    );

    y += pixBoxH + 16;
  }

  // Bloco Boleto / Código de Barras + Linha Digitável
  if (invoice.linhaDigitavel || images.barcode) {
    const boletoH = 166;
    drawRoundedBox(ctx, 32, y, pageW - 64, boletoH, 10);
    ctx.fillStyle = "#ffffff";
    ctx.fill();
    ctx.strokeStyle = "#cbd5e1";
    ctx.lineWidth = 1;
    ctx.stroke();

    ctx.fillStyle = "#1e293b";
    ctx.font = "bold 11px sans-serif";
    ctx.fillText("PAGAMENTO VIA BOLETO BANCÁRIO", 48, y + 22);

    if (invoice.linhaDigitavel) {
      ctx.fillStyle = "#64748b";
      ctx.font = "bold 9px sans-serif";
      ctx.fillText("Linha Digitável:", 48, y + 42);

      ctx.fillStyle = "#0f172a";
      ctx.font = "bold 11px monospace";
      const wrappedLinha = wrapWords(ctx, invoice.linhaDigitavel, pageW - 96);
      wrappedLinha.slice(0, 2).forEach((ln, idx) => {
        ctx.fillText(ln, 48, y + 58 + idx * 14);
      });
    }

    if (images.barcode) {
      const targetBarW = Math.min(480, Math.max(300, images.barcode.width * 1.4));
      const barH = Math.min(54, Math.max(36, Math.round((images.barcode.height / images.barcode.width) * targetBarW)));
      ctx.drawImage(images.barcode, 48, y + 90, targetBarW, barH);
    }

    y += boletoH + 16;
  }

  if (invoice.linkPublico) {
    ctx.fillStyle = "#475569";
    ctx.font = "9px sans-serif";
    ctx.fillText(`Link da fatura: ${invoice.linkPublico.slice(0, 82)}`, 34, Math.min(y + 14, pageH - 46));
  }

  // Rodape
  ctx.fillStyle = "#94a3b8";
  ctx.font = "9px sans-serif";
  ctx.fillText(
    "AVL Telecom • Documento gerado automaticamente para pagamento digital ou impresso.",
    34,
    pageH - 22
  );

  const buffer = canvas.toBuffer("application/pdf");
  return { buffer, source: "server_canvas_pdf" };
}

/**
 * Gera o PDF da fatura e faz upload no Firebase Storage para envio imediato no WhatsApp e historico do Chat.
 */
export async function persistAndBuildInvoicePdf(params: {
  ispfy: IspfyBackendService;
  invoice: ResolvedClientInvoice;
  clientName: string;
  cpfCnpj?: string;
  address?: string;
  chatId?: string;
}): Promise<GeneratedInvoicePdfArtifact> {
  const safeInvoiceId = String(params.invoice.id || "boleto").replace(/[^a-zA-Z0-9_-]/g, "");
  const fileName = `Fatura_AVL_${safeInvoiceId}.pdf`;

  const rendered = await buildOrRenderInvoicePdfBuffer(params);
  let storageUrl: string | null = null;

  try {
    const safeChat = String(params.chatId || "faturas").replace(/[^a-zA-Z0-9_-]/g, "") || "faturas";
    const bucket = admin.storage().bucket("avl-telecom.appspot.com");
    const token = randomUUID();
    const filePath = `chat/${safeChat}/${Date.now()}_${fileName}`;
    await bucket.file(filePath).save(rendered.buffer, {
      metadata: {
        contentType: "application/pdf",
        cacheControl: "public, max-age=604800",
        metadata: { firebaseStorageDownloadTokens: token },
      },
    });
    storageUrl = `https://firebasestorage.googleapis.com/v0/b/${bucket.name}/o/${encodeURIComponent(
      filePath
    )}?alt=media&token=${token}`;
  } catch (err) {
    console.warn("[invoicePdfServer] Aviso ao salvar PDF no Firebase Storage:", err);
  }

  return {
    buffer: rendered.buffer,
    dataUri: `data:application/pdf;base64,${rendered.buffer.toString("base64")}`,
    storageUrl,
    fileName,
    source: rendered.source,
  };
}
