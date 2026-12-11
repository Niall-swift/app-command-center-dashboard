import React, { useEffect, useMemo, useState } from 'react';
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
import { Switch } from '@/components/ui/switch';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Badge } from '@/components/ui/badge';
import { CheckCircle2, Info, Loader2, MapPin, Search, Ticket, UserPlus, Wifi } from '@/components/icons';
import { toast } from 'sonner';
import { ispfyService } from '@/services/ispfy/ispfyService';
import { isValidCpfOrCnpj } from '@/utils/cpfCnpjValidator';

export interface NewClientISPFYSeed {
  nome?: string;
  cpfCnpj?: string;
  telefone?: string;
  email?: string;
  cep?: string;
  rua?: string;
  numero?: string;
  bairro?: string;
  cidade?: string;
  uf?: string;
  complemento?: string;
  referencia?: string;
  plano?: string;
  vencimento?: string;
  wifiNome?: string;
  wifiSenha?: string;
  melhorHorario?: string;
  observacao?: string;
  rgIe?: string;
  dataNascimento?: string;
}

export interface NewClientFormSubmissionContext {
  chatId?: string;
  messageId?: string;
  formId?: string;
  registrationId?: string;
  templateKey?: string;
}

interface NewClientISPFYDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  initialValues?: NewClientISPFYSeed | null;
  formContext?: NewClientFormSubmissionContext | null;
  onCreated?: (clientId?: string, summary?: { nome: string; cpfCnpj: string }) => void;
}

interface IspfyCityOption {
  id: string;
  nome: string;
  uf?: string;
  cep?: string;
}

function normalizeCityKey(value?: string): string {
  return String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .replace(/\s+/g, ' ')
    .trim();
}

function matchCityOption(
  cities: IspfyCityOption[],
  cityInput?: string,
  ufInput?: string
): IspfyCityOption | undefined {
  const raw = String(cityInput || '').trim();
  if (!raw || cities.length === 0) return undefined;
  const cleanName = raw.replace(/\s*[-/]\s*[A-Za-z]{2}$/, '').trim();
  const ufFromRaw = raw.match(/[-/]\s*([A-Za-z]{2})$/)?.[1] || '';
  const targetName = normalizeCityKey(cleanName || raw);
  const targetUf = normalizeCityKey(ufInput || ufFromRaw);

  if (targetUf) {
    const exactUf = cities.find(
      (c) => normalizeCityKey(c.nome) === targetName && normalizeCityKey(c.uf) === targetUf
    );
    if (exactUf) return exactUf;
  }
  const exact = cities.find((c) => normalizeCityKey(c.nome) === targetName);
  if (exact) return exact;

  if (targetUf) {
    const partialUf = cities.find(
      (c) =>
        normalizeCityKey(c.uf) === targetUf &&
        (normalizeCityKey(c.nome).includes(targetName) ||
          targetName.includes(normalizeCityKey(c.nome)))
    );
    if (partialUf) return partialUf;
  }

  return cities.find(
    (c) =>
      normalizeCityKey(c.nome).includes(targetName) ||
      targetName.includes(normalizeCityKey(c.nome))
  );
}

function buildDefaultTicketSummary(seed?: NewClientISPFYSeed | null): string {
  if (!seed) return '';
  const parts: string[] = ['Pedido de Instalação — Formulário WhatsApp'];
  if (seed.plano) parts.push(`Plano: ${seed.plano}`);
  if (seed.vencimento) parts.push(`Vencimento escolhido: Dia ${seed.vencimento}`);
  if (seed.wifiNome || seed.wifiSenha) {
    parts.push(
      `Wi-Fi desejado: Rede "${seed.wifiNome || '-'}" | Senha "${seed.wifiSenha || '-'}"`
    );
  }
  if (seed.telefone) parts.push(`WhatsApp: ${seed.telefone}`);
  if (seed.email) parts.push(`E-mail: ${seed.email}`);
  if (seed.referencia || seed.complemento) {
    parts.push(`Referência: ${seed.referencia || seed.complemento}`);
  }
  if (seed.melhorHorario) parts.push(`Melhor horário: ${seed.melhorHorario}`);
  if (seed.observacao) parts.push(`Obs.: ${seed.observacao}`);
  return parts.join(' | ');
}

export const NewClientISPFYDialog: React.FC<NewClientISPFYDialogProps> = ({
  open,
  onOpenChange,
  initialValues,
  formContext,
  onCreated,
}) => {
  const [saving, setSaving] = useState(false);
  const [lookingUpCep, setLookingUpCep] = useState(false);
  const [loadingCities, setLoadingCities] = useState(false);
  const [cities, setCities] = useState<IspfyCityOption[]>([]);
  const [citySearch, setCitySearch] = useState('');
  const [topics, setTopics] = useState<Array<{ id: string; assunto: string }>>([]);
  const [idTopico, setIdTopico] = useState('');

  const [nome, setNome] = useState('');
  const [fantasiaApelido, setFantasiaApelido] = useState('');
  const [cpfCnpj, setCpfCnpj] = useState('');
  const [rgIe, setRgIe] = useState('');
  const [dataNascimento, setDataNascimento] = useState('');
  const [telefone, setTelefone] = useState('');
  const [email, setEmail] = useState('');
  const [cep, setCep] = useState('');
  const [rua, setRua] = useState('');
  const [numero, setNumero] = useState('');
  const [bairro, setBairro] = useState('');
  const [complemento, setComplemento] = useState('');
  const [cidadeTexto, setCidadeTexto] = useState('');
  const [ufTexto, setUfTexto] = useState('');
  const [idCidade, setIdCidade] = useState('');
  const [temParceria, setTemParceria] = useState<'n' | 's'>('n');
  const [openInstallTicket, setOpenInstallTicket] = useState(true);
  const [ticketTexto, setTicketTexto] = useState('');

  const hasPlanOrWifiInfo = Boolean(
    initialValues?.plano ||
      initialValues?.vencimento ||
      initialValues?.wifiNome ||
      initialValues?.wifiSenha
  );

  // Hidrata os campos sempre que abrir o modal
  useEffect(() => {
    if (!open) return;
    setNome(initialValues?.nome || '');
    setFantasiaApelido('');
    setCpfCnpj(initialValues?.cpfCnpj || '');
    setRgIe(initialValues?.rgIe || '');
    setDataNascimento(initialValues?.dataNascimento || '');
    setTelefone(initialValues?.telefone || '');
    setEmail(initialValues?.email || '');
    setCep(initialValues?.cep || '');
    setRua(initialValues?.rua || '');
    setNumero(initialValues?.numero || '');
    setBairro(initialValues?.bairro || '');
    setComplemento(initialValues?.complemento || initialValues?.referencia || '');
    setCidadeTexto(initialValues?.cidade || '');
    setUfTexto(initialValues?.uf || '');
    setIdCidade('');
    setCitySearch(initialValues?.cidade || '');
    setTemParceria('n');

    const defaultTicket = buildDefaultTicketSummary(initialValues);
    const shouldOpenTicket = Boolean(
      defaultTicket || formContext?.templateKey === 'instalacao' || hasPlanOrWifiInfo
    );
    setOpenInstallTicket(shouldOpenTicket);
    setTicketTexto(
      defaultTicket ||
        (shouldOpenTicket
          ? `Instalação solicitada para ${initialValues?.nome || 'novo assinante'}.`
          : '')
    );
  }, [open, initialValues, formContext?.templateKey, hasPlanOrWifiInfo]);

  // Carrega catálogo real de cidades `/api/object/cidade`
  useEffect(() => {
    if (!open) return;
    if (cities.length > 0) {
      if (!idCidade && cidadeTexto) {
        const matched = matchCityOption(cities, cidadeTexto, ufTexto);
        if (matched) setIdCidade(matched.id);
      }
      return;
    }

    let cancelled = false;
    setLoadingCities(true);
    ispfyService
      .getCidades()
      .then((rows) => {
        if (cancelled) return;
        setCities(rows || []);
        if (rows.length > 0 && cidadeTexto) {
          const matched = matchCityOption(rows, cidadeTexto, ufTexto);
          if (matched) setIdCidade(matched.id);
        }
      })
      .catch((err) => console.warn('Aviso ao carregar cidades ISPFY:', err))
      .finally(() => {
        if (!cancelled) setLoadingCities(false);
      });

    return () => {
      cancelled = true;
    };
  }, [open, cities, cidadeTexto, ufTexto, idCidade]);

  // Carrega tópicos reais de `/api/object/suporte/topico` para evitar erro 500 de tópico padrão ausente
  useEffect(() => {
    if (!open || topics.length > 0) return;
    let cancelled = false;
    ispfyService
      .getTicketSubjects()
      .then((list) => {
        if (cancelled || !Array.isArray(list)) return;
        setTopics(list);
        if (!idTopico && list.length > 0) {
          const preferred =
            list.find((t) => /comercial|instala/i.test(t.assunto || '')) ||
            list.find((t) => String(t.id) === '2') ||
            list[0];
          if (preferred?.id) setIdTopico(String(preferred.id));
        }
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [open, topics.length, idTopico]);

  // Se houver CEP inicial sem cidade preenchida, consulta ViaCEP automaticamente ao abrir
  useEffect(() => {
    if (!open) return;
    const cepDigits = String(initialValues?.cep || '').replace(/\D/g, '');
    if (cepDigits.length !== 8 || initialValues?.cidade) return;

    let cancelled = false;
    fetch(`https://viacep.com.br/ws/${cepDigits}/json/`)
      .then((r) => r.json())
      .then((data: { erro?: boolean; logradouro?: string; bairro?: string; localidade?: string; uf?: string }) => {
        if (cancelled || !data || data.erro) return;
        if (data.localidade) {
          setCidadeTexto(data.uf ? `${data.localidade} - ${data.uf}` : data.localidade);
          setCitySearch(data.localidade);
        }
        if (data.uf) setUfTexto(data.uf);
        setRua((prev) => prev || data.logradouro || '');
        setBairro((prev) => prev || data.bairro || '');
        if (data.localidade && cities.length > 0) {
          const matched = matchCityOption(cities, data.localidade, data.uf);
          if (matched) setIdCidade(matched.id);
        }
      })
      .catch(() => undefined);

    return () => {
      cancelled = true;
    };
  }, [open, initialValues?.cep, initialValues?.cidade, cities]);

  const filteredCities = useMemo(() => {
    const q = normalizeCityKey(citySearch.replace(/\s*[-/]\s*[A-Za-z]{2}$/, ''));
    const list = !q
      ? cities
      : cities.filter(
          (c) =>
            normalizeCityKey(c.nome).includes(q) ||
            normalizeCityKey(c.uf).includes(q) ||
            c.id === idCidade
        );
    const sliced = list.slice(0, 80);
    if (idCidade && !sliced.some((c) => c.id === idCidade)) {
      const selected = cities.find((c) => c.id === idCidade);
      if (selected) return [selected, ...sliced];
    }
    return sliced;
  }, [cities, citySearch, idCidade]);

  const handleLookupCep = async (overrideCep?: string) => {
    const digits = String(overrideCep ?? cep).replace(/\D/g, '');
    if (digits.length !== 8) {
      toast.warning('Informe um CEP válido com 8 dígitos.');
      return;
    }
    setLookingUpCep(true);
    try {
      const resp = await fetch(`https://viacep.com.br/ws/${digits}/json/`);
      const data = (await resp.json().catch(() => null)) as
        | { erro?: boolean; logradouro?: string; bairro?: string; localidade?: string; uf?: string }
        | null;
      if (!data || data.erro) {
        toast.warning('CEP não encontrado no ViaCEP.');
        return;
      }
      if (data.logradouro) setRua((prev) => prev || data.logradouro || '');
      if (data.bairro) setBairro((prev) => prev || data.bairro || '');
      if (data.localidade) {
        setCidadeTexto(data.uf ? `${data.localidade} - ${data.uf}` : data.localidade);
        setCitySearch(data.localidade);
      }
      if (data.uf) setUfTexto(data.uf);

      if (data.localidade) {
        let cityPool = cities;
        if (cityPool.length === 0) {
          cityPool = await ispfyService.getCidades(data.localidade).catch(() => []);
          if (cityPool.length > 0) setCities((prev) => (prev.length > 0 ? prev : cityPool));
        }
        const matched = matchCityOption(cityPool, data.localidade, data.uf);
        if (matched) setIdCidade(matched.id);
      }
      toast.success('Endereço e cidade preenchidos pelo CEP!');
    } catch {
      toast.error('Erro ao consultar ViaCEP.');
    } finally {
      setLookingUpCep(false);
    }
  };

  const reset = () => {
    setNome('');
    setFantasiaApelido('');
    setCpfCnpj('');
    setRgIe('');
    setDataNascimento('');
    setTelefone('');
    setEmail('');
    setCep('');
    setRua('');
    setNumero('');
    setBairro('');
    setComplemento('');
    setCidadeTexto('');
    setUfTexto('');
    setIdCidade('');
    setCitySearch('');
    setTemParceria('n');
    setOpenInstallTicket(true);
    setTicketTexto('');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!nome.trim() || !cpfCnpj.trim() || !rua.trim() || !bairro.trim()) {
      toast.error('Nome, CPF/CNPJ, Rua e Bairro são obrigatórios no ISPFY.');
      return;
    }
    if (rua.trim().length <= 4) {
      toast.error('A Rua/Logradouro precisa ter mais de 4 caracteres no ISPFY.');
      return;
    }
    if (bairro.trim().length <= 4) {
      toast.error('O Bairro precisa ter mais de 4 caracteres no ISPFY.');
      return;
    }
    if (!isValidCpfOrCnpj(cpfCnpj)) {
      toast.error('CPF/CNPJ inválido. Verifique os números digitados.');
      return;
    }
    if (!idCidade && !cidadeTexto.trim()) {
      toast.error('Selecione ou informe a Cidade cadastrada no ISPFY.');
      return;
    }

    setSaving(true);
    try {
      const selectedCityObj = cities.find((c) => c.id === idCidade);
      const res = await ispfyService.createNovoCliente(
        {
          nome_razao: nome.trim(),
          ...(fantasiaApelido.trim() ? { fantasia_apelido: fantasiaApelido.trim() } : {}),
          cpf_cnpj: cpfCnpj.replace(/\D/g, ''),
          ...(rgIe.trim() ? { rg_ie: rgIe.trim() } : {}),
          ...(dataNascimento.trim() ? { data_nascimento_fundacao: dataNascimento.trim() } : {}),
          ...(idCidade ? { endereco_cobranca_id_cidade: idCidade } : {}),
          ...(cidadeTexto.trim() || selectedCityObj?.nome
            ? { cidade: selectedCityObj?.nome || cidadeTexto.trim() }
            : {}),
          ...(ufTexto.trim() || selectedCityObj?.uf
            ? { uf: selectedCityObj?.uf || ufTexto.trim() }
            : {}),
          ...(cep.replace(/\D/g, '')
            ? { endereco_cobranca_cep: cep.replace(/\D/g, '') }
            : {}),
          endereco_cobranca_rua: rua.trim(),
          ...(numero.trim() ? { endereco_cobranca_numero: numero.trim() } : {}),
          endereco_cobranca_bairro: bairro.trim(),
          ...(complemento.trim() ? { endereco_cobranca_complemento: complemento.trim() } : {}),
          tem_parceria: temParceria,
          ...(telefone.replace(/\D/g, '')
            ? {
                fone_whatsapp: telefone.replace(/\D/g, ''),
                fone_celular: telefone.replace(/\D/g, ''),
              }
            : {}),
          ...(email.trim() ? { email: email.trim() } : {}),
        },
        {
          openInstallTicket,
          idTopico: idTopico || undefined,
          ticketAssunto: 'Instalação de Novo Assinante (WhatsApp)',
          ticketDescricao: ticketTexto.trim() || undefined,
          chatId: formContext?.chatId,
          messageId: formContext?.messageId,
          formId: formContext?.formId,
          registrationId: formContext?.registrationId,
        }
      );

      if (res.success) {
        toast.success(res.message || 'Cliente cadastrado com sucesso no ISPFY!');
        if (res.ticketWarning) {
          toast.warning('Cliente criado, mas não foi possível abrir a O.S. automaticamente.', {
            description: res.ticketWarning,
          });
        }
        window.dispatchEvent(
          new CustomEvent('ispfy-client-created', {
            detail: {
              id: res.id,
              nome: nome.trim(),
              cpfCnpj: cpfCnpj.replace(/\D/g, ''),
              chatId: formContext?.chatId,
              messageId: formContext?.messageId,
              formId: formContext?.formId,
            },
          })
        );
        const createdSummary = { nome: nome.trim(), cpfCnpj: cpfCnpj.replace(/\D/g, '') };
        reset();
        onOpenChange(false);
        onCreated?.(res.id, createdSummary);
      } else {
        toast.error(res.message || 'Não foi possível cadastrar o cliente no ISPFY.');
      }
    } catch (err) {
      console.error(err);
      toast.error('Erro de comunicação ao cadastrar cliente no ISPFY.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-2xl max-h-[92vh] overflow-y-auto rounded-2xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-lg font-bold">
            <UserPlus className="w-5 h-5 text-primary" />
            Cadastrar Novo Cliente no ISPFY
          </DialogTitle>
          <DialogDescription className="text-xs">
            Integração oficial via <code className="font-mono text-[11px]">POST /api/tool/cliente/novo</code>{' '}
            (<code className="font-mono text-[11px]">multipart/form-data</code>) com cidade de{' '}
            <code className="font-mono text-[11px]">/api/object/cidade</code>.
          </DialogDescription>
        </DialogHeader>

        {hasPlanOrWifiInfo && (
          <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3 flex flex-wrap items-center gap-2 text-xs">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
            <span className="font-semibold text-emerald-800 dark:text-emerald-200">
              Dados importados do formulário:
            </span>
            {initialValues?.plano && (
              <Badge variant="outline" className="text-[10px] border-emerald-500/40 bg-background/70">
                <Wifi className="w-3 h-3 mr-1" />
                {initialValues.plano}
              </Badge>
            )}
            {initialValues?.vencimento && (
              <Badge variant="outline" className="text-[10px] border-emerald-500/40 bg-background/70">
                Venc. Dia {initialValues.vencimento}
              </Badge>
            )}
            {initialValues?.wifiNome && (
              <Badge variant="outline" className="text-[10px] border-emerald-500/40 bg-background/70">
                Wi-Fi: {initialValues.wifiNome}
              </Badge>
            )}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="sm:col-span-2 space-y-1.5">
              <Label className="text-xs">Nome Completo / Razão Social *</Label>
              <Input
                value={nome}
                onChange={(e) => setNome(e.target.value)}
                placeholder="Ex.: MARIA APARECIDA DA SILVA"
                required
              />
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs">CPF / CNPJ *</Label>
              <Input
                value={cpfCnpj}
                onChange={(e) => setCpfCnpj(e.target.value)}
                placeholder="000.000.000-00"
                required
              />
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs">WhatsApp / Telefone</Label>
              <Input
                value={telefone}
                onChange={(e) => setTelefone(e.target.value)}
                placeholder="(85) 99999-9999"
              />
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs">Apelido / Fantasia (opcional)</Label>
              <Input
                value={fantasiaApelido}
                onChange={(e) => setFantasiaApelido(e.target.value)}
                placeholder="Nome social ou fantasia"
              />
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs">E-mail (opcional)</Label>
              <Input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="cliente@email.com"
              />
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs">RG / IE (opcional)</Label>
              <Input
                value={rgIe}
                onChange={(e) => setRgIe(e.target.value)}
                placeholder="Documento secundário"
              />
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs">Data de Nascimento (opcional)</Label>
              <Input
                type="date"
                value={dataNascimento}
                onChange={(e) => setDataNascimento(e.target.value)}
              />
            </div>
          </div>

          <div className="rounded-xl border border-border/70 bg-secondary/20 p-3.5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
                <MapPin className="w-3.5 h-3.5 text-sky-500" />
                Endereço de Cobrança / Instalação
              </span>
              <span className="text-[10px] text-muted-foreground">* obrigatórios na API ISPFY</span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
              <div className="sm:col-span-4 space-y-1.5">
                <Label className="text-xs">CEP</Label>
                <div className="flex gap-1.5">
                  <Input
                    value={cep}
                    onChange={(e) => setCep(e.target.value)}
                    placeholder="00000-000"
                    className="h-9 text-xs font-mono bg-background"
                  />
                  <Button
                    type="button"
                    size="icon"
                    variant="outline"
                    onClick={() => void handleLookupCep()}
                    disabled={lookingUpCep}
                    title="Preencher endereço pelo CEP"
                    className="h-9 w-9 shrink-0"
                  >
                    {lookingUpCep ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Search className="w-3.5 h-3.5" />
                    )}
                  </Button>
                </div>
              </div>

              <div className="sm:col-span-8 space-y-1.5">
                <Label className="text-xs flex items-center justify-between">
                  <span>Cidade ISPFY *</span>
                  {loadingCities && (
                    <span className="text-[10px] text-muted-foreground flex items-center gap-1">
                      <Loader2 className="w-3 h-3 animate-spin" />
                      Carregando cidades...
                    </span>
                  )}
                </Label>
                {cities.length > 0 ? (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                    <Input
                      value={citySearch}
                      onChange={(e) => setCitySearch(e.target.value)}
                      placeholder="Filtrar cidade..."
                      className="h-9 text-xs bg-background"
                    />
                    <Select
                      value={idCidade}
                      onValueChange={(val) => {
                        setIdCidade(val);
                        const found = cities.find((c) => c.id === val);
                        if (found) {
                          setCidadeTexto(found.uf ? `${found.nome} - ${found.uf}` : found.nome);
                          if (found.uf) setUfTexto(found.uf);
                        }
                      }}
                    >
                      <SelectTrigger className="h-9 text-xs bg-background">
                        <SelectValue placeholder="Selecione a cidade *" />
                      </SelectTrigger>
                      <SelectContent>
                        {filteredCities.map((c) => (
                          <SelectItem key={c.id} value={c.id}>
                            {c.nome}
                            {c.uf ? ` - ${c.uf}` : ''} (#{c.id})
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                ) : (
                  <Input
                    value={cidadeTexto}
                    onChange={(e) => setCidadeTexto(e.target.value)}
                    placeholder="Ex.: Jaguaribe - CE"
                    className="h-9 text-xs bg-background"
                    required
                  />
                )}
              </div>

              <div className="sm:col-span-9 space-y-1.5">
                <Label className="text-xs">Rua / Logradouro *</Label>
                <Input
                  value={rua}
                  onChange={(e) => setRua(e.target.value)}
                  placeholder="Rua, Avenida ou Travessa"
                  className="h-9 text-xs bg-background"
                  required
                />
              </div>

              <div className="sm:col-span-3 space-y-1.5">
                <Label className="text-xs">Número</Label>
                <Input
                  value={numero}
                  onChange={(e) => setNumero(e.target.value)}
                  placeholder="S/N"
                  className="h-9 text-xs bg-background"
                />
              </div>

              <div className="sm:col-span-5 space-y-1.5">
                <Label className="text-xs">Bairro *</Label>
                <Input
                  value={bairro}
                  onChange={(e) => setBairro(e.target.value)}
                  placeholder="Centro"
                  className="h-9 text-xs bg-background"
                  required
                />
              </div>

              <div className="sm:col-span-7 space-y-1.5">
                <Label className="text-xs">Complemento / Ponto de Referência</Label>
                <Input
                  value={complemento}
                  onChange={(e) => setComplemento(e.target.value)}
                  placeholder="Ex.: Próximo à praça, casa muro azul"
                  className="h-9 text-xs bg-background"
                />
              </div>
            </div>
          </div>

          <div className="rounded-xl border border-border/70 bg-secondary/20 p-3.5 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Ticket className="w-4 h-4 text-primary" />
                <div>
                  <p className="text-xs font-bold text-foreground">
                    Abrir Ticket / O.S. após cadastrar
                  </p>
                  <p className="text-[10px] text-muted-foreground">
                    Registra plano, vencimento, Wi-Fi e referência em um chamado vinculado ao cliente.
                  </p>
                </div>
              </div>
              <Switch checked={openInstallTicket} onCheckedChange={setOpenInstallTicket} />
            </div>

            {openInstallTicket && (
              <div className="space-y-2">
                {topics.length > 0 && (
                  <div className="space-y-1">
                    <Label className="text-[11px] text-muted-foreground">Tópico do Chamado no ISPFY</Label>
                    <Select value={idTopico} onValueChange={setIdTopico}>
                      <SelectTrigger className="h-8 text-xs bg-background">
                        <SelectValue placeholder="Selecione o tópico" />
                      </SelectTrigger>
                      <SelectContent>
                        {topics.map((t) => (
                          <SelectItem key={String(t.id)} value={String(t.id)}>
                            #{t.id} — {t.assunto}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                )}
                <Textarea
                  rows={3}
                  value={ticketTexto}
                  onChange={(e) => setTicketTexto(e.target.value)}
                  placeholder="Detalhes da instalação: plano escolhido, dia de vencimento, Wi-Fi e senha, melhor horário..."
                  className="text-xs bg-background"
                />
              </div>
            )}
          </div>

          <div className="rounded-lg border border-sky-500/25 bg-sky-500/10 px-3 py-2 flex items-start gap-2 text-[11px] text-sky-900 dark:text-sky-200">
            <Info className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400 shrink-0 mt-0.5" />
            <span>
              A API oficial cria a ficha do cliente, endereço, telefone/e-mail e abre o chamado. A ativação final do contrato/plano e login PPPoE é feita no painel web do ISPFY.
            </span>
          </div>

          <DialogFooter className="gap-2">
            <Button
              type="button"
              variant="ghost"
              onClick={() => onOpenChange(false)}
              disabled={saving}
            >
              Cancelar
            </Button>
            <Button type="submit" disabled={saving} className="gap-2">
              {saving && <Loader2 className="w-4 h-4 animate-spin" />}
              Cadastrar no ISPFY
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
};
