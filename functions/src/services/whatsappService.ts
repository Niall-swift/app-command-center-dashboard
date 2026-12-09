import axios, { AxiosInstance } from 'axios';

export interface WhatsAppMessage {
  to: string;
  body?: string;
  media?: string;
  caption?: string;
}

export interface SendMediaOptions {
  fileName?: string | null;
  mimeType?: string | null;
  replyToMessageId?: string | null;
  replyToFallbackId?: string | null;
}

export interface SendTextOptions {
  mentioned?: string[];
  mentionAll?: boolean;
  replyToFallbackId?: string | null;
}

const PLACEHOLDER_CAPTIONS = new Set([
  "📎 foto",
  "📎 imagem",
  "🎵 áudio",
  "🎥 vídeo",
  "📄 documento",
  "📎 mídia",
]);

function cleanCaptionText(caption?: string): string {
  const trimmed = String(caption || "").trim();
  if (!trimmed) return "";
  if (PLACEHOLDER_CAPTIONS.has(trimmed.toLowerCase())) return "";
  return trimmed;
}

function extractExtension(
  fileName?: string | null,
  mediaUrl?: string,
  mimeType?: string | null
): string {
  const tryFromName = (raw?: string | null): string => {
    if (!raw) return "";
    const withoutQuery = raw.split("?")[0].split("#")[0];
    let decoded = withoutQuery;
    try {
      decoded = decodeURIComponent(withoutQuery);
    } catch {
      // ignore malformed URI encoding
    }
    const base = decoded.split("/").pop() || "";
    const dotIdx = base.lastIndexOf(".");
    if (dotIdx > 0 && dotIdx < base.length - 1) {
      const candidate = base.slice(dotIdx + 1).replace(/[^a-z0-9]/gi, "").toLowerCase();
      if (candidate.length >= 1 && candidate.length <= 8) return candidate;
    }
    return "";
  };

  const fromFile = tryFromName(fileName);
  if (fromFile) return fromFile;

  const fromUrl = tryFromName(mediaUrl);
  if (fromUrl) return fromUrl;

  const mime = String(mimeType || "").toLowerCase();
  if (mime.includes("pdf")) return "pdf";
  if (mime.includes("wordprocessingml") || mime.includes("msword")) return "docx";
  if (mime.includes("spreadsheetml") || mime.includes("excel")) return "xlsx";
  if (mime.includes("presentationml") || mime.includes("powerpoint")) return "pptx";
  if (mime.includes("csv")) return "csv";
  if (mime.includes("plain")) return "txt";
  if (mime.includes("zip")) return "zip";
  if (mime.includes("xml")) return "xml";
  if (mime.includes("json")) return "json";
  return "pdf";
}

export class WhatsAppService {
  private client: AxiosInstance;

  constructor(baseURL: string, apiKey: string) {
    if (!baseURL?.trim()) {
      throw new Error("WHAPI_BASE_URL não configurada.");
    }
    this.client = axios.create({
      baseURL: baseURL.replace(/\/$/, ""),
      timeout: 30000,
      headers: {
        'Content-Type': 'application/json',
        ...(apiKey ? { 'Client-Token': apiKey } : {}),
      },
    });
  }

  private extractZapiError(data: unknown): string | null {
    if (!data || typeof data !== 'object') return null;
    const obj = data as Record<string, unknown>;
    if (typeof obj.error === 'string' && obj.error.trim()) return obj.error.trim();
    if (obj.error === true && typeof obj.message === 'string' && obj.message.trim()) {
      return obj.message.trim();
    }
    const hasIds = Boolean(obj.messageId || obj.zaapId || obj.id);
    if (!hasIds && typeof obj.message === 'string' && obj.message.trim()) {
      return obj.message.trim();
    }
    return null;
  }

  private async postWithReplyFallback(
    endpoint: string,
    payload: Record<string, any>,
    timeout?: number,
    fallbackReplyId?: string | null
  ): Promise<any> {
    const config = timeout ? { timeout } : undefined;
    const retryWithoutQuote = async (reason: string) => {
      const altId = String(fallbackReplyId || "").trim();
      if (altId && altId !== payload.messageId) {
        try {
          console.warn(
            `⚠️ Z-API recusou messageId (${payload.messageId}) em ${endpoint}, tentando ID alternativo (${altId}).`
          );
          const withAlt = { ...payload, messageId: altId };
          const altResp = await this.client.post(endpoint, withAlt, config);
          const altErr = this.extractZapiError(altResp.data);
          if (!altErr) return altResp.data;
        } catch {
          // Segue para fallback sem citação
        }
      }
      console.warn(
        `⚠️ Z-API recusou messageId em ${endpoint} (${reason}), reenviando sem citação.`
      );
      const withoutQuote = { ...payload };
      delete withoutQuote.messageId;
      const retryResp = await this.client.post(endpoint, withoutQuote, config);
      const retryErr = this.extractZapiError(retryResp.data);
      if (retryErr) {
        throw new Error(`Z-API erro em ${endpoint}: ${retryErr}`);
      }
      return {
        ...(retryResp.data || {}),
        _replyQuoteDropped: true,
        _replyQuoteError: reason.slice(0, 220),
      };
    };

    try {
      const response = await this.client.post(endpoint, payload, config);
      const bodyError = this.extractZapiError(response.data);
      if (bodyError) {
        if (payload.messageId) {
          return await retryWithoutQuote(bodyError);
        }
        throw new Error(`Z-API erro em ${endpoint}: ${bodyError}`);
      }
      return response.data;
    } catch (error: any) {
      if (payload.messageId) {
        const status = Number(error?.response?.status || 0);
        const errPayload = JSON.stringify(error?.response?.data || error?.message || "");
        const shouldRetryWithoutQuote =
          status === 400 ||
          status === 404 ||
          status === 422 ||
          /messageId|quote|reply|not.?found|invalid/i.test(errPayload);
        if (shouldRetryWithoutQuote) {
          return await retryWithoutQuote(errPayload);
        }
      }
      throw error;
    }
  }

  async sendTextMessage(
    to: string,
    body: string,
    replyToMessageId?: string | null,
    options?: SendTextOptions
  ): Promise<any> {
    try {
      const payload: Record<string, any> = {
        phone: this.formatPhone(to),
        message: body,
      };
      if (replyToMessageId && String(replyToMessageId).trim()) {
        payload.messageId = String(replyToMessageId).trim();
      }
      const rawMentioned = options?.mentioned;
      if (options?.mentionAll) {
        payload.mentionAll = true;
      } else if (Array.isArray(rawMentioned) && rawMentioned.length > 0) {
        const cleanedMentions = Array.from(
          new Set(
            rawMentioned
              .map((m) => {
                const s = String(m || "").trim();
                if (!s) return "";
                if (s.toLowerCase().endsWith("@lid")) {
                  const digits = s.replace(/\D/g, "");
                  return digits ? `${digits}@lid` : "";
                }
                return s.replace(/\D/g, "");
              })
              .filter(Boolean)
          )
        );
        if (cleanedMentions.length > 0) {
          payload.mentioned = cleanedMentions;
        }
      }
      return await this.postWithReplyFallback(
        '/send-text',
        payload,
        undefined,
        options?.replyToFallbackId
      );
    } catch (error: any) {
      console.error('❌ Erro ao enviar mensagem WhatsApp:', error.response?.data || error.message);
      throw error;
    }
  }

  async sendListMessage(to: string, body: string, buttonText: string, sections: any[]): Promise<any> {
    try {
      const response = await this.client.post('/send-option-list', {
        phone: this.formatPhone(to),
        message: body,
        optionList: {
          title: buttonText,
          options: sections
        }
      });
      return response.data;
    } catch (error: any) {
      console.error('❌ Erro ao enviar lista WhatsApp:', error.response?.data || error.message);
      throw error;
    }
  }

  async sendMediaMessage(
    to: string,
    mediaUrl: string,
    caption?: string,
    explicitType?: string,
    options?: SendMediaOptions
  ): Promise<any> {
    try {
      const lower = mediaUrl.toLowerCase();
      const mime = String(options?.mimeType || "").toLowerCase();
      const type = String(explicitType || "").toLowerCase();
      const cleanCaption = cleanCaptionText(caption);
      const formattedPhone = this.formatPhone(to);

      const isAudio =
        type === "audio" ||
        mime.startsWith("audio/") ||
        /\.(webm|ogg|opus|mp3|m4a|wav|aac)(\?|$)/i.test(lower);
      const isVideo =
        type === "video" ||
        mime.startsWith("video/") ||
        /\.(mp4|mov|mkv|avi|3gp)(\?|$)/i.test(lower);
      const isDocument =
        type === "document" ||
        mime.startsWith("application/") ||
        mime.startsWith("text/") ||
        /\.(pdf|docx?|xlsx?|pptx?|txt|csv|zip|rar|xml)(\?|$)/i.test(lower);

      const replyId = String(options?.replyToMessageId || "").trim();
      const altReplyId = String(options?.replyToFallbackId || "").trim() || null;

      if (isAudio) {
        const payload: Record<string, any> = {
          phone: formattedPhone,
          audio: mediaUrl,
          waveform: true,
        };
        if (replyId) payload.messageId = replyId;
        const data = await this.postWithReplyFallback("/send-audio", payload, 60000, altReplyId);
        if (cleanCaption) {
          await this.sendTextMessage(formattedPhone, cleanCaption).catch(() => undefined);
        }
        return data;
      }

      if (isVideo) {
        const payload: Record<string, any> = {
          phone: formattedPhone,
          video: mediaUrl,
        };
        if (cleanCaption) payload.caption = cleanCaption;
        if (replyId) payload.messageId = replyId;
        return await this.postWithReplyFallback("/send-video", payload, 120000, altReplyId);
      }

      if (isDocument) {
        const ext = extractExtension(options?.fileName, mediaUrl, options?.mimeType);
        const safeFileName =
          String(options?.fileName || "").trim() || `documento_avl.${ext}`;
        const payload: Record<string, any> = {
          phone: formattedPhone,
          document: mediaUrl,
          fileName: safeFileName,
        };
        if (cleanCaption) payload.caption = cleanCaption;
        if (replyId) payload.messageId = replyId;

        try {
          return await this.postWithReplyFallback(`/send-document/${ext}`, payload, 90000, altReplyId);
        } catch (docErr: any) {
          console.warn(
            `⚠️ Falha em /send-document/${ext}, tentando fallback /send-document:`,
            docErr.response?.data || docErr.message
          );
          return await this.postWithReplyFallback("/send-document", payload, 90000, altReplyId);
        }
      }

      // Imagem (padrão)
      const payload: Record<string, any> = {
        phone: formattedPhone,
        image: mediaUrl,
      };
      if (cleanCaption) payload.caption = cleanCaption;
      if (replyId) payload.messageId = replyId;
      return await this.postWithReplyFallback("/send-image", payload, 60000, altReplyId);
    } catch (error: any) {
      console.error('❌ Erro ao enviar mídia WhatsApp:', error.response?.data || error.message);
      throw error;
    }
  }

  async sendReaction(to: string, messageId: string, reaction: string): Promise<any> {
    try {
      const response = await this.client.post('/send-reaction', {
        phone: this.formatPhone(to),
        messageId,
        reaction,
      });
      return response.data;
    } catch (error: any) {
      console.warn('⚠️ Falha ao enviar reação WhatsApp:', error.response?.data || error.message);
      return null;
    }
  }

  private formatPhone(phone: string): string {
    const trimmed = String(phone || '').trim();
    if (!trimmed) return '';
    // Preserva identificadores @lid e grupos nativos da Z-API sem alterar
    if (
      trimmed.includes('@lid') ||
      trimmed.endsWith('-group') ||
      trimmed.includes('@g.us')
    ) {
      return trimmed;
    }

    let clean = trimmed.replace(/\D/g, '');
    // Se tiver 10-11 dígitos (com DDD BR) e não tiver o 55, adiciona
    if (clean.length >= 10 && clean.length <= 11 && !clean.startsWith('55')) {
      clean = '55' + clean;
    }
    return clean;
  }

  async downloadMedia(mediaId: string): Promise<Buffer> {
    try {
      const response = await this.client.get(`/media/${mediaId}`, {
        responseType: 'arraybuffer'
      });
      return Buffer.from(response.data);
    } catch (error: any) {
      console.error('❌ Erro ao baixar mídia WhatsApp da Whapi:', error.response?.data || error.message);
      throw error;
    }
  }
}
