import { ref, uploadBytes, getDownloadURL } from 'firebase/storage';
import { storage } from '@/config/firebase';
import { whapiService } from '@/services/whapi/whapiService';

export interface RenderedInvoicePdf {
  blob: Blob;
  dataUri: string;
}

export interface SendInvoicePdfOutcome {
  sent: boolean;
  id?: string;
  storageUrl?: string | null;
  fileName: string;
  error?: string;
}

export function base64ToPdfBlob(base64: string): Blob {
  const clean = base64.replace(/^data:application\/pdf;base64,/i, '').trim();
  const binary = atob(clean);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new Blob([bytes], { type: 'application/pdf' });
}

function blobToDataUri(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('Falha ao converter PDF em Base64.'));
      }
    };
    reader.onerror = () => reject(new Error('Falha ao ler PDF gerado.'));
    reader.readAsDataURL(blob);
  });
}

/**
 * Converte o HTML oficial do boleto ISPFY (100% autossuficiente com logo,
 * código de barras e QR Code PIX em Base64) em um arquivo PDF A4 nítido.
 */
export async function renderIspfyBoletoHtmlToPdf(html: string): Promise<RenderedInvoicePdf> {
  const [{ default: html2canvas }, { jsPDF }] = await Promise.all([
    import('html2canvas'),
    import('jspdf'),
  ]);

  const iframe = document.createElement('iframe');
  iframe.setAttribute('aria-hidden', 'true');
  iframe.style.position = 'fixed';
  iframe.style.left = '-12000px';
  iframe.style.top = '0';
  iframe.style.width = '820px';
  iframe.style.height = '1200px';
  iframe.style.border = '0';
  iframe.style.background = '#ffffff';
  iframe.style.pointerEvents = 'none';
  iframe.style.opacity = '0';
  document.body.appendChild(iframe);

  try {
    const doc = iframe.contentDocument;
    if (!doc) {
      throw new Error('Não foi possível inicializar a renderização do boleto.');
    }

    doc.open();
    doc.write(html);
    doc.close();

    // Aguarda todas as imagens inline (logo, código de barras, QR Code PIX) decodificarem
    const imgs = Array.from(doc.images || []);
    await Promise.all(
      imgs.map((img) => {
        if (img.complete) {
          return typeof img.decode === 'function' ? img.decode().catch(() => undefined) : Promise.resolve();
        }
        return new Promise<void>((resolve) => {
          const done = () => resolve();
          img.addEventListener('load', done, { once: true });
          img.addEventListener('error', done, { once: true });
          window.setTimeout(done, 2500);
        });
      })
    );

    // Pequeno respiro para o layout finalizar
    await new Promise((r) => window.setTimeout(r, 80));

    const body = doc.body;
    body.style.backgroundColor = '#ffffff';
    body.style.margin = '0';
    body.style.padding = '16px';

    const captureWidth = Math.max(780, body.scrollWidth || 800);
    const captureHeight = Math.max(400, body.scrollHeight || 1100);
    iframe.style.width = `${captureWidth}px`;
    iframe.style.height = `${captureHeight + 40}px`;

    const canvas = await html2canvas(body, {
      scale: 2,
      backgroundColor: '#ffffff',
      useCORS: true,
      allowTaint: false,
      logging: false,
      width: captureWidth,
      height: captureHeight,
      windowWidth: captureWidth,
      windowHeight: captureHeight,
    });

    // Usa PNG se ficar compacto (máxima nitidez no código de barras), ou JPEG 93% se muito grande
    const pngDataUrl = canvas.toDataURL('image/png');
    const usePng = pngDataUrl.length < 1_600_000;
    const imgFormat: 'PNG' | 'JPEG' = usePng ? 'PNG' : 'JPEG';
    const imgData = usePng ? pngDataUrl : canvas.toDataURL('image/jpeg', 0.93);

    const pdf = new jsPDF({
      orientation: 'portrait',
      unit: 'mm',
      format: 'a4',
      compress: true,
    });

    const pageW = pdf.internal.pageSize.getWidth();
    const pageH = pdf.internal.pageSize.getHeight();
    const margin = 8;
    const usableW = pageW - margin * 2;
    const usableH = pageH - margin * 2;

    const imgW = usableW;
    const imgH = (canvas.height * imgW) / canvas.width;

    if (imgH <= usableH) {
      pdf.addImage(imgData, imgFormat, margin, margin, imgW, imgH, undefined, 'FAST');
    } else if (imgH <= usableH * 1.28) {
      // Encaixa proporcionalmente em 1 página A4 para nunca cortar código de barras/QR ao meio
      const scaleFit = usableH / imgH;
      const fitW = imgW * scaleFit;
      const offsetX = (pageW - fitW) / 2;
      pdf.addImage(imgData, imgFormat, offsetX, margin, fitW, usableH, undefined, 'FAST');
    } else {
      // Boleto longo / carnê multipágina
      let remainingH = imgH;
      let yOffset = margin;
      let pageIdx = 0;
      while (remainingH > 0) {
        if (pageIdx > 0) pdf.addPage();
        pdf.addImage(imgData, imgFormat, margin, yOffset, imgW, imgH, undefined, 'FAST');
        remainingH -= usableH;
        yOffset -= usableH;
        pageIdx++;
      }
    }

    const blob = pdf.output('blob');
    const dataUri = await blobToDataUri(blob);
    return { blob, dataUri };
  } finally {
    if (iframe.parentNode) {
      iframe.parentNode.removeChild(iframe);
    }
  }
}

async function uploadInvoicePdfToStorage(
  chatId: string,
  fileName: string,
  blob: Blob
): Promise<string | null> {
  try {
    const safeChat = String(chatId || 'faturas').replace(/[^a-zA-Z0-9_-]/g, '');
    const safeName = fileName.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 100);
    const storageRef = ref(storage, `chat/${safeChat}/${Date.now()}_${safeName}`);
    await uploadBytes(storageRef, blob, {
      contentType: 'application/pdf',
      cacheControl: 'public, max-age=604800',
    });
    return await getDownloadURL(storageRef);
  } catch {
    return null;
  }
}

/**
 * Envia a fatura como documento PDF real no WhatsApp via Z-API:
 * - Se o PDF nativo da API do ISPFY estiver habilitado, envia direto pelo servidor.
 * - Caso contrário, converte o boleto HTML oficial do ISPFY em PDF A4 real e envia em Base64.
 */
export async function sendInvoicePdfToWhatsApp(params: {
  invoiceId: string;
  phone: string;
  chatId?: string;
  fileName?: string;
  caption?: string;
  fallbackUrl?: string;
}): Promise<SendInvoicePdfOutcome> {
  const fileName = params.fileName || `Fatura_AVL_${params.invoiceId}.pdf`;
  const serverRes = await whapiService.sendInvoicePdf({
    invoiceId: params.invoiceId,
    to: params.phone,
    chatId: params.chatId,
    fileName,
    caption: params.caption,
    fallbackUrl: params.fallbackUrl,
  });

  if (serverRes.sent) {
    return {
      sent: true,
      id: serverRes.id,
      storageUrl: serverRes.storageUrl ?? null,
      fileName: serverRes.fileName || fileName,
    };
  }

  if (serverRes.needsHtmlRender && serverRes.html) {
    const rendered = await renderIspfyBoletoHtmlToPdf(serverRes.html);
    const [storageUrl, docRes] = await Promise.all([
      uploadInvoicePdfToStorage(params.chatId || params.phone, fileName, rendered.blob),
      whapiService.sendDocument({
        to: params.phone,
        document: rendered.dataUri,
        fileName,
        caption: params.caption,
        extension: 'pdf',
      }),
    ]);

    if (docRes.sent) {
      return {
        sent: true,
        id: docRes.id,
        storageUrl,
        fileName,
      };
    }

    // Fallback: se o Base64 falhou mas temos a URL pública limpa no Firebase Storage, tenta enviar via URL
    if (storageUrl) {
      const urlRes = await whapiService.sendDocument({
        to: params.phone,
        document: storageUrl,
        fileName,
        caption: params.caption,
        extension: 'pdf',
      });
      if (urlRes.sent) {
        return {
          sent: true,
          id: urlRes.id,
          storageUrl,
          fileName,
        };
      }
      return {
        sent: false,
        storageUrl,
        fileName,
        error: urlRes.error || docRes.error || 'Z-API não conseguiu enviar o PDF.',
      };
    }

    return {
      sent: false,
      fileName,
      error: docRes.error || 'Falha ao enviar PDF para o WhatsApp.',
    };
  }

  return {
    sent: false,
    fileName,
    error: serverRes.error || 'Não foi possível gerar o PDF desta fatura.',
  };
}

/**
 * Abre (ou baixa) o arquivo PDF real da fatura em uma nova aba.
 */
export async function openInvoicePdfInBrowser(params: {
  invoiceId: string;
  fileName?: string;
  fallbackUrl?: string;
}): Promise<{ ok: boolean; error?: string }> {
  const fileName = params.fileName || `Fatura_AVL_${params.invoiceId}.pdf`;
  const res = await whapiService.fetchInvoicePdf({
    invoiceId: params.invoiceId,
    fileName,
    fallbackUrl: params.fallbackUrl,
  });

  let pdfBlob: Blob | null = null;
  if (res.success && res.mode === 'pdf' && res.pdfBase64) {
    pdfBlob = base64ToPdfBlob(res.pdfBase64);
  } else if (res.success && res.mode === 'html' && res.html) {
    const rendered = await renderIspfyBoletoHtmlToPdf(res.html);
    pdfBlob = rendered.blob;
  }

  if (!pdfBlob) {
    return { ok: false, error: res.error || 'PDF do boleto indisponível para esta fatura.' };
  }

  const blobUrl = URL.createObjectURL(pdfBlob);
  const opened = window.open(blobUrl, '_blank', 'noopener,noreferrer');
  if (!opened) {
    const a = document.createElement('a');
    a.href = blobUrl;
    a.download = fileName;
    document.body.appendChild(a);
    a.click();
    a.remove();
  }
  window.setTimeout(() => URL.revokeObjectURL(blobUrl), 60_000);
  return { ok: true };
}
