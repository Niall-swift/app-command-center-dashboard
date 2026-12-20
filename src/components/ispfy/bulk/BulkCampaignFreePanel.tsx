import React, { useMemo, useState } from 'react';
import {
  CheckCircle,
  Clock,
  FileText,
  Send,
  Sparkles,
  Users,
  X,
} from '@/components/icons';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { SpotlightCard } from '@/components/ui/aceternity';
import { generateBulkCampaignCopy } from '@/services/gemini/geminiService';
import { whapiService } from '@/services/whapi/whapiService';
import type { ISPFYClienteData } from '@/types/ispfy';
import type { WhapiBulkCadencePreset, WhapiBulkRecipient } from '@/types/whapi';
import { spin } from '@/utils/spintax';
import { toast } from 'sonner';
import {
  formatEtaDuration,
  normalizeBrDigits,
  resolveClientName,
  resolveClientPhones,
  type BulkDataIndex,
} from './bulkDataUtils';

interface BulkCampaignFreePanelProps {
  clientesAtivos: ISPFYClienteData[];
  dataIndex: BulkDataIndex;
  disabledDispatch: boolean;
  onStartCampaign: (payload: {
    recipients: WhapiBulkRecipient[];
    template: string;
    cadencePreset: WhapiBulkCadencePreset;
    campaignLabel: string;
  }) => void;
}

type AudienceSource = 'ispfy' | 'manual';
type CampaignTone = 'amigavel' | 'informativo' | 'promocional' | 'urgente';

export const BulkCampaignFreePanel: React.FC<BulkCampaignFreePanelProps> = ({
  clientesAtivos,
  dataIndex,
  disabledDispatch,
  onStartCampaign,
}) => {
  const [source, setSource] = useState<AudienceSource>('ispfy');
  const [ispfyFilter, setIspfyFilter] = useState('');
  const [deselectedIds, setDeselectedIds] = useState<Set<string>>(new Set());
  const [manualText, setManualText] = useState('');

  const [aiObjective, setAiObjective] = useState('');
  const [tone, setTone] = useState<CampaignTone>('amigavel');
  const [generatingAi, setGeneratingAi] = useState(false);

  const [template, setTemplate] = useState(
    '{Olá|Oi}, {{primeiro_nome}}! {Tudo bem?|Como você está?}\n\n{Passando para compartilhar um recado importante da *AVL Telecom*|Temos uma novidade para você aqui na *AVL Telecom*}.\n\nQualquer dúvida, {estamos à disposição|é só responder por aqui}!\n\n_Equipe AVL Telecom_'
  );
  const [cadencePreset, setCadencePreset] = useState<WhapiBulkCadencePreset>('conservative');
  const [validatingPhones, setValidatingPhones] = useState(false);
  const [validityMap, setValidityMap] = useState<Record<string, boolean>>({});

  const ispfyCandidates = useMemo<WhapiBulkRecipient[]>(() => {
    const q = ispfyFilter.trim().toLowerCase();
    const list: WhapiBulkRecipient[] = [];

    for (const cli of clientesAtivos) {
      const cid = String(cli.id || '');
      if (!cid) continue;
      const nome = resolveClientName(cli, cid);
      const bairro = String(cli.endereco_cobranca_bairro || cli.bairro || '').toLowerCase();
      const cidade = String(cli.cidade || '').toLowerCase();
      if (q && !nome.toLowerCase().includes(q) && !bairro.includes(q) && !cidade.includes(q)) {
        continue;
      }

      const phones = resolveClientPhones(cli, dataIndex);
      if (phones.length === 0) continue;

      list.push({
        clienteId: cid,
        nome,
        telefone: phones[0],
        fatura: {
          id: `camp-${cid}`,
          valor: 0,
          dataVencimento: '',
          diasAtraso: 0,
          linkBoleto: '',
        },
      });
      if (list.length >= 150) break;
    }

    return list;
  }, [clientesAtivos, dataIndex, ispfyFilter]);

  const manualCandidates = useMemo<WhapiBulkRecipient[]>(() => {
    const seen = new Set<string>();
    const list: WhapiBulkRecipient[] = [];

    const lines = manualText
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);

    lines.forEach((line, idx) => {
      const parts = line.split(/[;,\t]/).map((s) => s.trim());
      let name = 'Cliente';
      let rawPhone = parts[0];
      if (parts.length >= 2) {
        const p0Digits = parts[0].replace(/\D/g, '');
        const p1Digits = parts[1].replace(/\D/g, '');
        if (p1Digits.length >= 10) {
          name = parts[0] || 'Cliente';
          rawPhone = parts[1];
        } else if (p0Digits.length >= 10) {
          rawPhone = parts[0];
          name = parts[1] || 'Cliente';
        }
      }
      const normalized = normalizeBrDigits(rawPhone);
      if (normalized.length < 10 || seen.has(normalized)) return;
      seen.add(normalized);
      list.push({
        clienteId: `manual-${idx}-${normalized}`,
        nome: name,
        telefone: normalized,
        fatura: {
          id: `manual-${idx}`,
          valor: 0,
          dataVencimento: '',
          diasAtraso: 0,
          linkBoleto: '',
        },
      });
    });

    return list;
  }, [manualText]);

  const baseCandidates = source === 'ispfy' ? ispfyCandidates : manualCandidates;

  const selectedRecipients = useMemo(
    () =>
      baseCandidates.filter(
        (c) =>
          !deselectedIds.has(c.clienteId) &&
          validityMap[normalizeBrDigits(c.telefone)] !== false
      ),
    [baseCandidates, deselectedIds, validityMap]
  );

  const previewRendered = useMemo(() => {
    const sample = selectedRecipients[0] || {
      nome: 'Carlos Eduardo',
      telefone: '5522999999999',
    };
    const firstName = sample.nome.trim().split(' ')[0] || sample.nome;
    const replaced = template
      .replace(/\{\{\s*primeiro_nome\s*\}\}/gi, firstName)
      .replace(/\{\{\s*nome\s*\}\}/gi, sample.nome);
    return spin(replaced);
  }, [selectedRecipients, template]);

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    setManualText((prev) => (prev.trim() ? `${prev.trim()}\n${text.trim()}` : text.trim()));
    setSource('manual');
    e.target.value = '';
    toast.success(`Arquivo ${file.name} importado!`);
  };

  const handleGenerateAiCopy = async () => {
    if (!aiObjective.trim()) {
      toast.error('Descreva o objetivo do comunicado antes de gerar com a IA.');
      return;
    }
    setGeneratingAi(true);
    try {
      const generated = await generateBulkCampaignCopy({
        objective: aiObjective,
        tone,
        audienceLabel:
          source === 'ispfy'
            ? `assinantes ativos AVL Telecom (${ispfyFilter || 'base geral'})`
            : 'lista personalizada de contatos AVL Telecom',
      });
      if (generated) {
        setTemplate(generated);
        toast.success('Texto SpinTax criado com IA! Revise abaixo antes de disparar.');
      } else {
        toast.error('Não foi possível gerar o comunicado com IA agora.');
      }
    } finally {
      setGeneratingAi(false);
    }
  };

  const handleValidateAudience = async () => {
    if (selectedRecipients.length === 0) return;
    setValidatingPhones(true);
    try {
      const phones = selectedRecipients.map((r) => r.telefone);
      const res = await whapiService.checkPhonesBatch(phones);
      const next: Record<string, boolean> = { ...validityMap };
      for (const item of res) {
        next[normalizeBrDigits(item.phone)] = item.exists;
      }
      setValidityMap(next);
      const invalidCount = res.filter((r) => !r.exists).length;
      toast.success(
        `${res.length} validados: ${res.length - invalidCount} com WhatsApp e ${invalidCount} removido(s)/inválido(s).`
      );
    } finally {
      setValidatingPhones(false);
    }
  };

  const avgSec = cadencePreset === 'fast' ? 20 : cadencePreset === 'balanced' ? 55 : 110;
  const etaSec = Math.max(0, (selectedRecipients.length - 1) * avgSec);

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
      {/* Lado Esquerdo: Público-Alvo */}
      <SpotlightCard tone="emerald" showTopBeam className="lg:col-span-5 p-5 space-y-4">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h3 className="text-base font-bold text-foreground flex items-center gap-2">
              <Users className="w-4 h-4 text-emerald-500" />
              Público da Campanha
            </h3>
            <p className="text-xs text-muted-foreground">
              Escolha assinantes filtrados do ISPFY ou importe/cole números.
            </p>
          </div>
          <Badge variant="outline" className="text-xs font-bold tabular-nums">
            {selectedRecipients.length} selecionado(s)
          </Badge>
        </div>

        <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl border border-border/70 bg-muted/30">
          <button
            type="button"
            onClick={() => setSource('ispfy')}
            className={`py-1.5 px-3 rounded-lg text-xs font-semibold transition-colors ${
              source === 'ispfy'
                ? 'bg-emerald-600 text-white shadow-sm'
                : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            Base ISPFY (até 150)
          </button>
          <button
            type="button"
            onClick={() => setSource('manual')}
            className={`py-1.5 px-3 rounded-lg text-xs font-semibold transition-colors ${
              source === 'manual'
                ? 'bg-emerald-600 text-white shadow-sm'
                : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            Lista / CSV Manual
          </button>
        </div>

        {source === 'ispfy' ? (
          <div className="space-y-3">
            <div className="relative">
              <Input
                value={ispfyFilter}
                onChange={(e) => {
                  setIspfyFilter(e.target.value);
                  setDeselectedIds(new Set());
                }}
                placeholder="Filtrar por nome, bairro ou cidade..."
                className="h-9 pr-8 text-xs rounded-xl"
              />
              {ispfyFilter && (
                <button
                  type="button"
                  onClick={() => setIspfyFilter('')}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            <div className="max-h-[300px] overflow-y-auto rounded-xl border border-border/70 divide-y divide-border/60">
              {ispfyCandidates.map((c) => {
                const checked = !deselectedIds.has(c.clienteId);
                return (
                  <label
                    key={c.clienteId}
                    className="flex items-center justify-between gap-2 px-3 py-2 text-xs hover:bg-muted/40 cursor-pointer"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <Checkbox
                        checked={checked}
                        onCheckedChange={() =>
                          setDeselectedIds((prev) => {
                            const next = new Set(prev);
                            if (next.has(c.clienteId)) next.delete(c.clienteId);
                            else next.add(c.clienteId);
                            return next;
                          })
                        }
                      />
                      <span className="font-medium truncate">{c.nome}</span>
                    </div>
                    <span className="text-[11px] font-mono text-muted-foreground shrink-0">
                      {c.telefone}
                    </span>
                  </label>
                );
              })}
              {ispfyCandidates.length === 0 && (
                <p className="p-6 text-center text-xs text-muted-foreground italic">
                  Nenhum cliente ativo com WhatsApp encontrado para o filtro.
                </p>
              )}
            </div>
          </div>
        ) : (
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <Label className="text-xs">Cole números ou "Nome;Telefone" por linha</Label>
              <label className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-border/80 bg-secondary/60 hover:bg-secondary text-[11px] font-semibold cursor-pointer">
                <FileText className="w-3 h-3" />
                Importar CSV/TXT
                <input
                  type="file"
                  accept=".csv,.txt"
                  onChange={handleImportFile}
                  className="hidden"
                />
              </label>
            </div>
            <textarea
              value={manualText}
              onChange={(e) => setManualText(e.target.value)}
              placeholder={'Maria Silva;22999990001\nJoão Santos;22999990002\n5522999990003'}
              className="w-full min-h-[240px] rounded-xl border border-input bg-background p-3 text-xs font-mono leading-relaxed text-foreground focus:outline-none focus:ring-2 focus:ring-primary"
            />
          </div>
        )}

        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={validatingPhones || selectedRecipients.length === 0}
          onClick={handleValidateAudience}
          className="w-full h-9 rounded-xl text-xs gap-1.5"
        >
          {validatingPhones ? (
            <Clock className="w-3.5 h-3.5 animate-spin" />
          ) : (
            <CheckCircle className="w-3.5 h-3.5 text-emerald-500" />
          )}
          Validar WhatsApps Ativos (Z-API)
        </Button>
      </SpotlightCard>

      {/* Lado Direito: Redator IA + SpinTax + Cadência */}
      <SpotlightCard tone="violet" showTopBeam className="lg:col-span-7 p-5 space-y-4">
        <div>
          <h3 className="text-base font-bold text-foreground flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-violet-500" />
            Comunicado Livre com IA &amp; SpinTax
          </h3>
          <p className="text-xs text-muted-foreground mt-0.5">
            Ideal para avisos de manutenção na rede, promoções de planos ou campanhas sazonais com
            variação anti-bloqueio.
          </p>
        </div>

        {/* Redator IA */}
        <div className="rounded-xl border border-violet-500/25 bg-violet-500/[0.06] p-3.5 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Label className="text-xs font-bold">Assistente IA de Copy</Label>
            <div className="flex flex-wrap gap-1">
              {(
                [
                  { id: 'amigavel', label: 'Amigável' },
                  { id: 'informativo', label: 'Informativo' },
                  { id: 'promocional', label: 'Promocional' },
                  { id: 'urgente', label: 'Manutenção/Urgente' },
                ] satisfies Array<{ id: CampaignTone; label: string }>
              ).map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setTone(t.id)}
                  className={`px-2 py-0.5 rounded-md text-[11px] font-semibold border transition-colors ${
                    tone === t.id
                      ? 'bg-violet-600 text-white border-violet-600'
                      : 'bg-background/70 text-muted-foreground border-border/70 hover:text-foreground'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex gap-2">
            <Input
              value={aiObjective}
              onChange={(e) => setAiObjective(e.target.value)}
              placeholder="Ex: Manutenção programada na fibra do bairro Centro amanhã das 08h às 10h..."
              className="h-9 text-xs rounded-xl bg-background/85"
            />
            <Button
              type="button"
              size="sm"
              disabled={generatingAi || !aiObjective.trim()}
              onClick={handleGenerateAiCopy}
              className="h-9 px-3.5 rounded-xl gap-1.5 text-xs shrink-0"
            >
              {generatingAi ? (
                <Clock className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Sparkles className="w-3.5 h-3.5" />
              )}
              Gerar com IA
            </Button>
          </div>
        </div>

        {/* Editor SpinTax + Placeholders */}
        <div className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Label className="text-xs font-semibold">Mensagem (suporta &#123;A|B&#125; SpinTax)</Label>
            <div className="flex items-center gap-1.5">
              {['{{primeiro_nome}}', '{{nome}}'].map((token) => (
                <button
                  key={token}
                  type="button"
                  onClick={() => setTemplate((prev) => `${prev}${prev.endsWith(' ') ? '' : ' '}${token}`)}
                  className="px-2 py-0.5 rounded-md text-[11px] font-mono bg-secondary hover:bg-secondary/80 text-foreground border border-border/70"
                >
                  + {token}
                </button>
              ))}
            </div>
          </div>
          <textarea
            value={template}
            onChange={(e) => setTemplate(e.target.value)}
            className="w-full min-h-[135px] rounded-xl border border-input bg-background p-3 text-xs leading-relaxed text-foreground focus:outline-none focus:ring-2 focus:ring-primary"
          />
        </div>

        {/* Preview + Cadência + Disparar */}
        <div className="rounded-xl border border-border/70 bg-muted/25 p-3 space-y-1">
          <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
            Prévia para 1º contato
          </span>
          <pre className="whitespace-pre-wrap text-xs font-sans text-foreground/90 leading-relaxed max-h-28 overflow-y-auto">
            {previewRendered}
          </pre>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                { id: 'conservative', label: 'Segura (45-120s)' },
                { id: 'balanced', label: 'Moderada (25-65s)' },
                { id: 'fast', label: 'Rápida (10-22s)' },
              ] satisfies Array<{ id: WhapiBulkCadencePreset; label: string }>
            ).map((preset) => (
              <button
                key={preset.id}
                type="button"
                onClick={() => setCadencePreset(preset.id)}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition-colors ${
                  cadencePreset === preset.id
                    ? 'bg-primary text-primary-foreground border-primary'
                    : 'bg-background/70 text-muted-foreground border-border/70'
                }`}
              >
                {preset.label}
              </button>
            ))}
            <span className="text-[11px] text-muted-foreground ml-1">
              ETA: {formatEtaDuration(etaSec)}
            </span>
          </div>

          <Button
            disabled={disabledDispatch || selectedRecipients.length === 0 || !template.trim()}
            onClick={() =>
              onStartCampaign({
                recipients: selectedRecipients,
                template,
                cadencePreset,
                campaignLabel: `comunicado_livre_${Date.now()}`,
              })
            }
            className="bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl gap-2 shrink-0"
          >
            <Send className="w-4 h-4" />
            Disparar Comunicado ({selectedRecipients.length})
          </Button>
        </div>
      </SpotlightCard>
    </div>
  );
};
