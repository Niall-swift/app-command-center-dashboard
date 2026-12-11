import React, { useEffect, useState } from 'react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Badge } from '@/components/ui/badge';
import { toast } from 'sonner';
import { ispfyService } from '@/services/ispfy/ispfyService';
import type { ISPFYClienteData } from '@/types/ispfy';
import { obterNomeClienteISPFY } from '@/utils/ispfyFormatters';
import {
  AlertCircle,
  Loader2,
  MapPin,
  Phone,
  Save,
  Search,
  UserCog,
  UserPlus,
} from '@/components/icons';

interface EditIspfyClientModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  ispfyClient: ISPFYClienteData | null;
  chatPhone?: string;
  chatName?: string;
  onClientUpdated?: (updatedClient: ISPFYClienteData) => void;
  onOpenLinkSidebar?: () => void;
  onOpenCreateClient?: () => void;
}

interface EditFormState {
  nome_razao: string;
  fone_whatsapp: string;
  fone_celular: string;
  fone_residencial: string;
  email: string;
  endereco_cobranca_cep: string;
  endereco_cobranca_rua: string;
  endereco_cobranca_numero: string;
  endereco_cobranca_bairro: string;
  endereco_cobranca_complemento: string;
  obs: string;
}

function buildInitialForm(client: ISPFYClienteData | null): EditFormState {
  return {
    nome_razao: String(client?.nome_razao || client?.razao || client?.nome || '').trim(),
    fone_whatsapp: String(client?.fone_whatsapp || '').trim(),
    fone_celular: String(client?.fone_celular || client?.telefone_celular || '').trim(),
    fone_residencial: String(client?.fone_residencial || '').trim(),
    email: String(client?.email || '').trim(),
    endereco_cobranca_cep: String(client?.endereco_cobranca_cep || client?.cep || '').trim(),
    endereco_cobranca_rua: String(client?.endereco_cobranca_rua || client?.endereco || '').trim(),
    endereco_cobranca_numero: String(client?.endereco_cobranca_numero || client?.numero || '').trim(),
    endereco_cobranca_bairro: String(client?.endereco_cobranca_bairro || client?.bairro || '').trim(),
    endereco_cobranca_complemento: String(client?.endereco_cobranca_complemento || '').trim(),
    obs: String(client?.obs || '').trim(),
  };
}

export const EditIspfyClientModal: React.FC<EditIspfyClientModalProps> = ({
  open,
  onOpenChange,
  ispfyClient,
  chatPhone,
  onClientUpdated,
  onOpenLinkSidebar,
  onOpenCreateClient,
}) => {
  const [form, setForm] = useState<EditFormState>(() => buildInitialForm(ispfyClient));
  const [freshClient, setFreshClient] = useState<ISPFYClienteData | null>(ispfyClient);
  const [loadingFresh, setLoadingFresh] = useState(false);
  const [lookingUpCep, setLookingUpCep] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setFreshClient(ispfyClient);
    setForm(buildInitialForm(ispfyClient));

    if (!ispfyClient?.id) return;
    let cancelled = false;
    setLoadingFresh(true);

    Promise.all([
      ispfyService.getClienteById(String(ispfyClient.id)).catch(() => null),
      ispfyService.getClienteContatos(String(ispfyClient.id)).catch(() => []),
    ])
      .then(([cli, contatos]) => {
        if (cancelled) return;
        const merged: ISPFYClienteData = {
          ...(cli || ispfyClient),
        };
        if (Array.isArray(contatos) && contatos.length > 0) {
          const cel = contatos.find((c) => c.tipo_contato === 'c')?.contato || contatos[0]?.contato;
          const wa = contatos.find((c) => c.pode_enviar_mensagem === 's')?.contato;
          if (!merged.fone_celular && cel) merged.fone_celular = String(cel);
          if (!merged.fone_whatsapp && wa) merged.fone_whatsapp = String(wa);
        }
        setFreshClient(merged);
        setForm(buildInitialForm(merged));
      })
      .finally(() => {
        if (!cancelled) setLoadingFresh(false);
      });

    return () => {
      cancelled = true;
    };
  }, [open, ispfyClient]);

  const handleFieldChange = (field: keyof EditFormState, value: string) => {
    setForm((prev) => ({ ...prev, [field]: value }));
  };

  const handleUseChatPhone = () => {
    const clean = String(chatPhone || '').replace(/\D/g, '');
    if (!clean) {
      toast.warning('Conversa sem número disponível para preencher.');
      return;
    }
    const local = clean.startsWith('55') && clean.length >= 12 ? clean.slice(2) : clean;
    setForm((prev) => ({
      ...prev,
      fone_whatsapp: local,
      fone_celular: prev.fone_celular || local,
    }));
    toast.info(`Número ${local} preenchido nos campos de contato.`);
  };

  const handleCepLookup = async () => {
    const cleanCep = form.endereco_cobranca_cep.replace(/\D/g, '');
    if (cleanCep.length !== 8) {
      toast.warning('Informe um CEP válido com 8 dígitos.');
      return;
    }
    setLookingUpCep(true);
    try {
      const resp = await fetch(`https://viacep.com.br/ws/${cleanCep}/json/`);
      const data = (await resp.json()) as {
        erro?: boolean;
        logradouro?: string;
        bairro?: string;
      };
      if (data.erro) {
        toast.warning('CEP não encontrado no ViaCEP.');
        return;
      }
      setForm((prev) => ({
        ...prev,
        endereco_cobranca_rua: data.logradouro || prev.endereco_cobranca_rua,
        endereco_cobranca_bairro: data.bairro || prev.endereco_cobranca_bairro,
      }));
      toast.success('Logradouro e bairro preenchidos pelo CEP.');
    } catch {
      toast.error('Não foi possível consultar o CEP agora.');
    } finally {
      setLookingUpCep(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const targetId = freshClient?.id || ispfyClient?.id;
    if (!targetId) return;

    if (!form.nome_razao.trim()) {
      toast.warning('O nome do cliente não pode ficar vazio.');
      return;
    }

    setSaving(true);
    try {
      const res = await ispfyService.updateClienteDadosCadastrais(String(targetId), {
        nome_razao: form.nome_razao,
        fone_whatsapp: form.fone_whatsapp,
        fone_celular: form.fone_celular,
        fone_residencial: form.fone_residencial,
        email: form.email,
        endereco_cobranca_cep: form.endereco_cobranca_cep,
        endereco_cobranca_rua: form.endereco_cobranca_rua,
        endereco_cobranca_numero: form.endereco_cobranca_numero,
        endereco_cobranca_bairro: form.endereco_cobranca_bairro,
        endereco_cobranca_complemento: form.endereco_cobranca_complemento,
        obs: form.obs,
      });

      if (!res.success) {
        toast.error('Falha ao atualizar cadastro no ISPFY', {
          description: res.message,
        });
        return;
      }

      const nextClient: ISPFYClienteData = {
        ...(freshClient || ispfyClient || {}),
        ...(res.updatedClient || {}),
        id: String(targetId),
        nome_razao: res.updatedClient?.nome_razao || form.nome_razao.trim(),
        fone_whatsapp: res.updatedClient?.fone_whatsapp ?? form.fone_whatsapp.trim(),
        fone_celular: res.updatedClient?.fone_celular ?? form.fone_celular.trim(),
        fone_residencial: res.updatedClient?.fone_residencial ?? form.fone_residencial.trim(),
        email: res.updatedClient?.email ?? form.email.trim(),
        endereco_cobranca_cep:
          res.updatedClient?.endereco_cobranca_cep ?? form.endereco_cobranca_cep.trim(),
        endereco_cobranca_rua:
          res.updatedClient?.endereco_cobranca_rua ?? form.endereco_cobranca_rua.trim(),
        endereco_cobranca_numero:
          res.updatedClient?.endereco_cobranca_numero ?? form.endereco_cobranca_numero.trim(),
        endereco_cobranca_bairro:
          res.updatedClient?.endereco_cobranca_bairro ?? form.endereco_cobranca_bairro.trim(),
        endereco_cobranca_complemento:
          res.updatedClient?.endereco_cobranca_complemento ??
          form.endereco_cobranca_complemento.trim(),
        obs: res.updatedClient?.obs ?? form.obs.trim(),
      };

      onClientUpdated?.(nextClient);
      window.dispatchEvent(
        new CustomEvent('ispfy-client-updated', {
          detail: { id: String(targetId), client: nextClient },
        })
      );
      toast.success('Cadastro atualizado direto no ISPFY!');
      onOpenChange(false);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-xl max-h-[90vh] overflow-y-auto bg-card border-border text-card-foreground">
        <DialogHeader>
          <div className="flex items-center justify-between gap-2 pr-6">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-9 h-9 rounded-xl bg-primary/15 text-primary flex items-center justify-center shrink-0">
                <UserCog className="w-4.5 h-4.5" />
              </div>
              <div className="min-w-0">
                <DialogTitle className="text-base font-bold truncate">
                  Editar Cadastro no ISPFY
                </DialogTitle>
                <DialogDescription className="text-xs truncate">
                  {ispfyClient?.id
                    ? `${obterNomeClienteISPFY(freshClient || ispfyClient)} • ID #${ispfyClient.id}`
                    : 'Vincule o assinante ao ISPFY para editar endereço, telefone e referência.'}
                </DialogDescription>
              </div>
            </div>
            {loadingFresh && (
              <Badge variant="outline" className="text-[10px] gap-1 shrink-0">
                <Loader2 className="w-3 h-3 animate-spin" />
                Atualizando
              </Badge>
            )}
          </div>
        </DialogHeader>

        {!ispfyClient?.id ? (
          <div className="py-6 text-center space-y-3">
            <AlertCircle className="w-9 h-9 text-amber-500 mx-auto opacity-80" />
            <div className="space-y-1">
              <p className="text-sm font-semibold text-foreground">
                Assinante ainda não vinculado ao ISPFY
              </p>
              <p className="text-xs text-muted-foreground max-w-sm mx-auto">
                Abra o painel lateral direito e vincule o contato ao assinante do ISPFY para editar o cadastro diretamente por aqui.
              </p>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-2 pt-2">
              {onOpenCreateClient && (
                <Button
                  type="button"
                  size="sm"
                  onClick={() => {
                    onOpenChange(false);
                    onOpenCreateClient();
                  }}
                  className="gap-1.5"
                >
                  <UserPlus className="w-3.5 h-3.5" />
                  Cadastrar Novo Cliente no ISPFY
                </Button>
              )}
              {onOpenLinkSidebar && (
                <Button
                  type="button"
                  size="sm"
                  variant={onOpenCreateClient ? 'secondary' : 'default'}
                  onClick={() => {
                    onOpenChange(false);
                    onOpenLinkSidebar();
                  }}
                  className="gap-1.5"
                >
                  <Search className="w-3.5 h-3.5" />
                  Vincular no Painel Lateral
                </Button>
              )}
              <Button type="button" size="sm" variant="outline" onClick={() => onOpenChange(false)}>
                Fechar
              </Button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            {/* Contato & Identificação */}
            <div className="rounded-xl border border-border/70 bg-secondary/20 p-3.5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
                  <Phone className="w-3.5 h-3.5 text-emerald-500" />
                  Identificação &amp; Telefones
                </span>
                {chatPhone && (
                  <button
                    type="button"
                    onClick={handleUseChatPhone}
                    className="text-[10px] font-semibold text-emerald-600 dark:text-emerald-400 hover:underline"
                  >
                    Usar número deste WhatsApp
                  </button>
                )}
              </div>

              <div className="space-y-1">
                <Label className="text-xs font-medium">Nome / Razão Social *</Label>
                <Input
                  value={form.nome_razao}
                  onChange={(e) => handleFieldChange('nome_razao', e.target.value)}
                  className="h-9 text-xs bg-background"
                  required
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <div className="space-y-1">
                  <Label className="text-xs font-medium">WhatsApp</Label>
                  <Input
                    value={form.fone_whatsapp}
                    onChange={(e) => handleFieldChange('fone_whatsapp', e.target.value)}
                    placeholder="Ex: 21999998888"
                    className="h-9 text-xs font-mono bg-background"
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs font-medium">Celular</Label>
                  <Input
                    value={form.fone_celular}
                    onChange={(e) => handleFieldChange('fone_celular', e.target.value)}
                    placeholder="Ex: 21999998888"
                    className="h-9 text-xs font-mono bg-background"
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs font-medium">Fixo / Outro</Label>
                  <Input
                    value={form.fone_residencial}
                    onChange={(e) => handleFieldChange('fone_residencial', e.target.value)}
                    placeholder="Opcional"
                    className="h-9 text-xs font-mono bg-background"
                  />
                </div>
              </div>

              <div className="space-y-1">
                <Label className="text-xs font-medium">E-mail</Label>
                <Input
                  type="email"
                  value={form.email}
                  onChange={(e) => handleFieldChange('email', e.target.value)}
                  placeholder="cliente@email.com"
                  className="h-9 text-xs bg-background"
                />
              </div>
            </div>

            {/* Endereço & Referência */}
            <div className="rounded-xl border border-border/70 bg-secondary/20 p-3.5 space-y-3">
              <span className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
                <MapPin className="w-3.5 h-3.5 text-sky-500" />
                Endereço &amp; Ponto de Referência
              </span>

              <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
                <div className="sm:col-span-4 space-y-1">
                  <Label className="text-xs font-medium">CEP</Label>
                  <div className="flex gap-1.5">
                    <Input
                      value={form.endereco_cobranca_cep}
                      onChange={(e) => handleFieldChange('endereco_cobranca_cep', e.target.value)}
                      placeholder="00000-000"
                      className="h-9 text-xs font-mono bg-background"
                    />
                    <Button
                      type="button"
                      size="icon"
                      variant="outline"
                      disabled={lookingUpCep}
                      onClick={() => void handleCepLookup()}
                      className="h-9 w-9 shrink-0"
                      title="Preencher rua e bairro pelo CEP"
                    >
                      {lookingUpCep ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Search className="w-3.5 h-3.5" />
                      )}
                    </Button>
                  </div>
                </div>

                <div className="sm:col-span-6 space-y-1">
                  <Label className="text-xs font-medium">Endereço (Rua / Av.)</Label>
                  <Input
                    value={form.endereco_cobranca_rua}
                    onChange={(e) => handleFieldChange('endereco_cobranca_rua', e.target.value)}
                    placeholder="Rua, Avenida, Estrada..."
                    className="h-9 text-xs bg-background"
                  />
                </div>

                <div className="sm:col-span-2 space-y-1">
                  <Label className="text-xs font-medium">Número</Label>
                  <Input
                    value={form.endereco_cobranca_numero}
                    onChange={(e) => handleFieldChange('endereco_cobranca_numero', e.target.value)}
                    placeholder="Nº / S/N"
                    className="h-9 text-xs font-mono bg-background"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div className="space-y-1">
                  <Label className="text-xs font-medium">Bairro</Label>
                  <Input
                    value={form.endereco_cobranca_bairro}
                    onChange={(e) => handleFieldChange('endereco_cobranca_bairro', e.target.value)}
                    placeholder="Bairro / Comunidade"
                    className="h-9 text-xs bg-background"
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs font-medium">Referência / Complemento</Label>
                  <Input
                    value={form.endereco_cobranca_complemento}
                    onChange={(e) =>
                      handleFieldChange('endereco_cobranca_complemento', e.target.value)
                    }
                    placeholder="Ex: Casa verde, próximo ao mercado..."
                    className="h-9 text-xs bg-background"
                  />
                </div>
              </div>

              <div className="space-y-1">
                <Label className="text-xs font-medium">Observações cadastrais</Label>
                <Textarea
                  value={form.obs}
                  onChange={(e) => handleFieldChange('obs', e.target.value)}
                  rows={2}
                  placeholder="Observações extras no cadastro ISPFY..."
                  className="text-xs bg-background resize-none"
                />
              </div>
            </div>

            <DialogFooter className="gap-2">
              <Button
                type="button"
                variant="outline"
                disabled={saving}
                onClick={() => onOpenChange(false)}
              >
                Cancelar
              </Button>
              <Button type="submit" disabled={saving || loadingFresh} className="gap-1.5">
                {saving ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    Salvando no ISPFY...
                  </>
                ) : (
                  <>
                    <Save className="w-3.5 h-3.5" />
                    Salvar no ISPFY
                  </>
                )}
              </Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
};
