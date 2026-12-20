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
import { Badge } from '@/components/ui/badge';
import {
  Activity,
  Box,
  CheckCircle2,
  Crosshair,
  Link2,
  MapPin,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  Unlink,
  UtilityPole,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import {
  POLE_TYPES,
  type NetworkCtoStatus,
  type NetworkMapClientPin,
  type NetworkMapCto,
  type NetworkMapCtoMetrics,
  type NetworkMapPole,
  type NetworkPoleType,
} from '@/services/networkMapService';
import type { ISPFYClientRegionRecord } from '@/types/ispfy';

// =====================================================================
// POLE EDITOR DIALOG
// =====================================================================

interface PoleEditorDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  initialPole: (Partial<NetworkMapPole> & { latitude: number; longitude: number }) | null;
  onSave: (data: {
    id?: string;
    codigo: string;
    nome?: string;
    tipo: NetworkPoleType;
    latitude: number;
    longitude: number;
    rua?: string;
    bairro?: string;
    observacoes?: string;
  }) => Promise<void>;
  onDelete?: (id: string) => Promise<void>;
}

export const PoleEditorDialog: React.FC<PoleEditorDialogProps> = ({
  open,
  onOpenChange,
  initialPole,
  onSave,
  onDelete,
}) => {
  const [codigo, setCodigo] = useState('');
  const [nome, setNome] = useState('');
  const [tipo, setTipo] = useState<NetworkPoleType>('concreto_9m');
  const [rua, setRua] = useState('');
  const [bairro, setBairro] = useState('');
  const [lat, setLat] = useState('');
  const [lng, setLng] = useState('');
  const [observacoes, setObservacoes] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open || !initialPole) return;
    setCodigo(initialPole.codigo || '');
    setNome(initialPole.nome || '');
    setTipo(initialPole.tipo || 'concreto_9m');
    setRua(initialPole.rua || '');
    setBairro(initialPole.bairro || '');
    setLat(initialPole.latitude.toFixed(6));
    setLng(initialPole.longitude.toFixed(6));
    setObservacoes(initialPole.observacoes || '');
  }, [open, initialPole]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const parsedLat = parseFloat(lat.replace(',', '.'));
    const parsedLng = parseFloat(lng.replace(',', '.'));
    if (!codigo.trim() || !Number.isFinite(parsedLat) || !Number.isFinite(parsedLng)) {
      return;
    }
    setSaving(true);
    try {
      await onSave({
        id: initialPole?.id,
        codigo: codigo.trim(),
        nome: nome.trim() || undefined,
        tipo,
        latitude: parsedLat,
        longitude: parsedLng,
        rua: rua.trim() || undefined,
        bairro: bairro.trim() || undefined,
        observacoes: observacoes.trim() || undefined,
      });
      onOpenChange(false);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <UtilityPole className="w-5 h-5 text-amber-500" />
            {initialPole?.id ? 'Editar Poste' : 'Novo Poste no Mapa'}
          </DialogTitle>
          <DialogDescription>
            Cadastre a posição e referência física do poste para ancorar cabos e CTOs.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="pole-codigo">Código do Poste *</Label>
              <Input
                id="pole-codigo"
                value={codigo}
                onChange={(e) => setCodigo(e.target.value)}
                placeholder="Ex: POSTE-01"
                required
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="pole-tipo">Estrutura</Label>
              <select
                id="pole-tipo"
                value={tipo}
                onChange={(e) => setTipo(e.target.value as NetworkPoleType)}
                className="flex h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-sm shadow-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
              >
                {POLE_TYPES.map((pt) => (
                  <option key={pt.value} value={pt.value}>
                    {pt.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="pole-nome">Referência / Ponto próximo</Label>
            <Input
              id="pole-nome"
              value={nome}
              onChange={(e) => setNome(e.target.value)}
              placeholder="Ex: Esquina com Rua São João / Em frente nº 150"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="pole-rua">Rua</Label>
              <Input
                id="pole-rua"
                value={rua}
                onChange={(e) => setRua(e.target.value)}
                placeholder="Nome da rua"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="pole-bairro">Bairro</Label>
              <Input
                id="pole-bairro"
                value={bairro}
                onChange={(e) => setBairro(e.target.value)}
                placeholder="Bairro"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="pole-lat">Latitude</Label>
              <Input
                id="pole-lat"
                value={lat}
                onChange={(e) => setLat(e.target.value)}
                required
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="pole-lng">Longitude</Label>
              <Input
                id="pole-lng"
                value={lng}
                onChange={(e) => setLng(e.target.value)}
                required
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="pole-obs">Observações técnicas</Label>
            <Input
              id="pole-obs"
              value={observacoes}
              onChange={(e) => setObservacoes(e.target.value)}
              placeholder="Reserva técnica, caixa de emenda, energia..."
            />
          </div>

          <DialogFooter className="flex items-center justify-between gap-2 pt-2">
            {initialPole?.id && onDelete ? (
              <Button
                type="button"
                variant="destructive"
                size="sm"
                disabled={saving}
                onClick={async () => {
                  setSaving(true);
                  try {
                    await onDelete(initialPole.id!);
                    onOpenChange(false);
                  } finally {
                    setSaving(false);
                  }
                }}
              >
                <Trash2 className="w-4 h-4 mr-1.5" />
                Excluir
              </Button>
            ) : (
              <span />
            )}
            <div className="flex items-center gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => onOpenChange(false)}
                disabled={saving}
              >
                Cancelar
              </Button>
              <Button type="submit" disabled={saving || !codigo.trim()}>
                {saving ? 'Salvando...' : initialPole?.id ? 'Salvar Poste' : 'Adicionar Poste'}
              </Button>
            </div>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
};

// =====================================================================
// CTO EDITOR & VAGAS / PORTAS DIALOG
// =====================================================================

interface CtoEditorDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  initialCto: (Partial<NetworkMapCto> & { latitude: number; longitude: number }) | null;
  poles: NetworkMapPole[];
  metrics?: NetworkMapCtoMetrics;
  clientsList: ISPFYClientRegionRecord[];
  onSave: (data: {
    id?: string;
    nome: string;
    codigo?: string;
    posteId?: string | null;
    latitude: number;
    longitude: number;
    capacidade: number;
    ocupadasManual: number;
    splitter?: string;
    status: NetworkCtoStatus;
    rua?: string;
    bairro?: string;
    observacoes?: string;
  }) => Promise<string | void>;
  onDelete?: (id: string) => Promise<void>;
  onAssignClientToPort: (
    record: ISPFYClientRegionRecord,
    ctoId: string,
    port: number
  ) => Promise<void>;
  onUnlinkPin: (pinId: string) => Promise<void>;
}

const CAPACIDADE_PRESETS = [4, 8, 12, 16, 24, 32];
const SPLITTER_OPTIONS = ['1:4', '1:8', '1:16', '1:32', 'Desbalanceado', 'Sem splitter'];

export const CtoEditorDialog: React.FC<CtoEditorDialogProps> = ({
  open,
  onOpenChange,
  initialCto,
  poles,
  metrics,
  clientsList,
  onSave,
  onDelete,
  onAssignClientToPort,
  onUnlinkPin,
}) => {
  const [nome, setNome] = useState('');
  const [codigo, setCodigo] = useState('');
  const [posteId, setPosteId] = useState<string>('');
  const [capacidade, setCapacidade] = useState<number>(16);
  const [ocupadasManual, setOcupadasManual] = useState<number>(0);
  const [splitter, setSplitter] = useState<string>('1:16');
  const [status, setStatus] = useState<NetworkCtoStatus>('ativa');
  const [rua, setRua] = useState('');
  const [bairro, setBairro] = useState('');
  const [lat, setLat] = useState('');
  const [lng, setLng] = useState('');
  const [observacoes, setObservacoes] = useState('');
  const [saving, setSaving] = useState(false);

  const [assigningPort, setAssigningPort] = useState<number | null>(null);
  const [clientSearch, setClientSearch] = useState('');

  useEffect(() => {
    if (!open || !initialCto) return;
    setNome(initialCto.nome || '');
    setCodigo(initialCto.codigo || '');
    setPosteId(initialCto.posteId || '');
    setCapacidade(Math.max(1, initialCto.capacidade || 16));
    setOcupadasManual(Math.max(0, initialCto.ocupadasManual || 0));
    setSplitter(initialCto.splitter || '1:16');
    setStatus(initialCto.status || 'ativa');
    setRua(initialCto.rua || '');
    setBairro(initialCto.bairro || '');
    setLat(initialCto.latitude.toFixed(6));
    setLng(initialCto.longitude.toFixed(6));
    setObservacoes(initialCto.observacoes || '');
    setAssigningPort(null);
    setClientSearch('');
  }, [open, initialCto]);

  const linkedClients = useMemo(
    () => metrics?.clientesVinculados ?? [],
    [metrics?.clientesVinculados]
  );
  const totalOcupadasPreview = linkedClients.length + ocupadasManual;
  const vagasLivresPreview = Math.max(0, capacidade - totalOcupadasPreview);

  const portToClientMap = useMemo(() => {
    const m = new Map<number, (typeof linkedClients)[number]>();
    let fallbackIdx = 1;
    for (const cli of linkedClients) {
      if (cli.porta && cli.porta >= 1 && !m.has(cli.porta)) {
        m.set(cli.porta, cli);
      } else {
        while (m.has(fallbackIdx)) fallbackIdx++;
        m.set(fallbackIdx, cli);
      }
    }
    return m;
  }, [linkedClients]);

  const filteredCandidates = useMemo(() => {
    const q = clientSearch.trim().toLowerCase();
    if (!q) return clientsList.slice(0, 20);
    return clientsList
      .filter(
        (c) =>
          c.nome.toLowerCase().includes(q) ||
          c.enderecoCompleto.toLowerCase().includes(q) ||
          c.ruaLabel.toLowerCase().includes(q) ||
          c.usuarioPppoe.toLowerCase().includes(q)
      )
      .slice(0, 25);
  }, [clientsList, clientSearch]);

  const handleSelectPole = (newPoleId: string) => {
    setPosteId(newPoleId);
    const foundPole = poles.find((p) => p.id === newPoleId);
    if (foundPole) {
      setLat(foundPole.latitude.toFixed(6));
      setLng(foundPole.longitude.toFixed(6));
      if (!rua && foundPole.rua) setRua(foundPole.rua);
      if (!bairro && foundPole.bairro) setBairro(foundPole.bairro);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const parsedLat = parseFloat(lat.replace(',', '.'));
    const parsedLng = parseFloat(lng.replace(',', '.'));
    if (!nome.trim() || !Number.isFinite(parsedLat) || !Number.isFinite(parsedLng)) {
      return;
    }
    setSaving(true);
    try {
      await onSave({
        id: initialCto?.id,
        nome: nome.trim(),
        codigo: codigo.trim() || undefined,
        posteId: posteId || null,
        latitude: parsedLat,
        longitude: parsedLng,
        capacidade: Math.max(1, capacidade),
        ocupadasManual: Math.max(0, ocupadasManual),
        splitter,
        status: vagasLivresPreview === 0 && status === 'ativa' ? 'lotada' : status,
        rua: rua.trim() || undefined,
        bairro: bairro.trim() || undefined,
        observacoes: observacoes.trim() || undefined,
      });
      onOpenChange(false);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl max-h-[92vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center justify-between gap-2 pr-6">
            <span className="flex items-center gap-2">
              <Box className="w-5 h-5 text-blue-500" />
              {initialCto?.id ? `CTO ${initialCto.nome}` : 'Nova CTO no Mapa'}
            </span>
            <Badge
              variant={
                vagasLivresPreview === 0
                  ? 'destructive'
                  : vagasLivresPreview <= 2
                  ? 'secondary'
                  : 'default'
              }
              className="text-xs font-semibold"
            >
              {vagasLivresPreview} {vagasLivresPreview === 1 ? 'vaga livre' : 'vagas livres'} / {capacidade} portas
            </Badge>
          </DialogTitle>
          <DialogDescription>
            Configure a quantidade total de vagas (portas), portas já utilizadas e vincule clientes.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="space-y-1.5 sm:col-span-2">
              <Label htmlFor="cto-nome">Nome da CTO *</Label>
              <Input
                id="cto-nome"
                value={nome}
                onChange={(e) => setNome(e.target.value)}
                placeholder="Ex: CTO-01 / R1-P04"
                required
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="cto-codigo">Anilha / Código</Label>
              <Input
                id="cto-codigo"
                value={codigo}
                onChange={(e) => setCodigo(e.target.value)}
                placeholder="Ex: OLT1-P2"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="cto-poste">Poste vinculado</Label>
              <select
                id="cto-poste"
                value={posteId}
                onChange={(e) => handleSelectPole(e.target.value)}
                className="flex h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-sm shadow-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
              >
                <option value="">Sem vínculo (posição livre)</option>
                {poles.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.codigo} {p.rua ? `- ${p.rua}` : ''}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="cto-splitter">Splitter</Label>
              <select
                id="cto-splitter"
                value={splitter}
                onChange={(e) => setSplitter(e.target.value)}
                className="flex h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-sm shadow-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
              >
                {SPLITTER_OPTIONS.map((sp) => (
                  <option key={sp} value={sp}>
                    {sp}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="cto-status">Status</Label>
              <select
                id="cto-status"
                value={status}
                onChange={(e) => setStatus(e.target.value as NetworkCtoStatus)}
                className="flex h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-sm shadow-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
              >
                <option value="ativa">Ativa</option>
                <option value="lotada">Lotada</option>
                <option value="manutencao">Em manutenção</option>
                <option value="inativa">Inativa</option>
              </select>
            </div>
          </div>

          {/* Capacidade e Vagas */}
          <div className="rounded-xl border border-border/70 bg-muted/30 p-3.5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  Capacidade e Controle de Vagas
                </p>
                <p className="text-xs text-muted-foreground">
                  {linkedClients.length} vinculados no mapa + {ocupadasManual} em uso manual ={' '}
                  <strong className="text-foreground">{totalOcupadasPreview}</strong> de{' '}
                  <strong className="text-foreground">{capacidade}</strong> portas ocupadas
                </p>
              </div>
              <div className="flex items-center gap-1 flex-wrap">
                {CAPACIDADE_PRESETS.map((preset) => (
                  <Button
                    key={preset}
                    type="button"
                    size="sm"
                    variant={capacidade === preset ? 'default' : 'outline'}
                    className="h-7 px-2.5 text-xs"
                    onClick={() => setCapacidade(preset)}
                  >
                    {preset}P
                  </Button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
              <div className="space-y-1">
                <Label htmlFor="cto-cap" className="text-xs">
                  Total de Portas (Vagas)
                </Label>
                <Input
                  id="cto-cap"
                  type="number"
                  min={1}
                  max={128}
                  value={capacidade}
                  onChange={(e) => setCapacidade(Math.max(1, Number(e.target.value) || 1))}
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="cto-occ" className="text-xs">
                  Portas já ocupadas (s/ vínculo)
                </Label>
                <Input
                  id="cto-occ"
                  type="number"
                  min={0}
                  max={256}
                  value={ocupadasManual}
                  onChange={(e) => setOcupadasManual(Math.max(0, Number(e.target.value) || 0))}
                />
              </div>
              <div className="space-y-1 col-span-2 sm:col-span-1 flex flex-col justify-end">
                <div
                  className={`h-9 rounded-md border px-3 flex items-center justify-between text-sm font-semibold ${
                    vagasLivresPreview === 0
                      ? 'bg-red-500/15 border-red-500/40 text-red-600 dark:text-red-400'
                      : vagasLivresPreview <= 2
                      ? 'bg-amber-500/15 border-amber-500/40 text-amber-600 dark:text-amber-400'
                      : 'bg-emerald-500/15 border-emerald-500/40 text-emerald-600 dark:text-emerald-400'
                  }`}
                >
                  <span>Vagas Livres</span>
                  <span>{vagasLivresPreview}</span>
                </div>
              </div>
            </div>
          </div>

          {/* Mapa Visual de Portas quando CTO já existe */}
          {initialCto?.id && (
            <div className="rounded-xl border border-border/70 p-3.5 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  Espelho de Portas da CTO (clique em uma vaga livre para vincular cliente)
                </span>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 max-h-56 overflow-y-auto pr-1">
                {Array.from({ length: Math.min(capacidade, 48) }, (_, idx) => {
                  const portNum = idx + 1;
                  const linked = portToClientMap.get(portNum);
                  const isManualSlot =
                    !linked && portNum > linkedClients.length && portNum <= totalOcupadasPreview;

                  if (linked) {
                    const isOff = linked.connectionHealth === 'desconectado';
                    const isBlocked = Boolean(linked.isBlocked);
                    return (
                      <div
                        key={portNum}
                        className={`rounded-lg border p-2 text-xs flex flex-col justify-between gap-1 ${
                          isOff
                            ? 'border-red-500/40 bg-red-500/10'
                            : isBlocked
                            ? 'border-amber-500/40 bg-amber-500/10'
                            : 'border-emerald-500/35 bg-emerald-500/10'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-1">
                          <span className="font-bold text-[11px] flex items-center gap-1">
                            {isOff ? (
                              <WifiOff className="w-3 h-3 text-red-500" />
                            ) : (
                              <Wifi className="w-3 h-3 text-emerald-500" />
                            )}
                            P{portNum}
                          </span>
                          <button
                            type="button"
                            title="Desvincular cliente desta porta"
                            onClick={() => onUnlinkPin(linked.pinId)}
                            className="text-muted-foreground hover:text-destructive transition-colors"
                          >
                            <Unlink className="w-3 h-3" />
                          </button>
                        </div>
                        <p className="font-medium truncate" title={linked.nome}>
                          {linked.nome}
                        </p>
                      </div>
                    );
                  }

                  if (isManualSlot) {
                    return (
                      <div
                        key={portNum}
                        className="rounded-lg border border-slate-500/30 bg-slate-500/10 p-2 text-xs flex flex-col justify-between"
                      >
                        <span className="font-semibold text-[11px] text-muted-foreground">
                          P{portNum}
                        </span>
                        <span className="text-[11px] text-muted-foreground">
                          Em uso (manual)
                        </span>
                      </div>
                    );
                  }

                  return (
                    <button
                      key={portNum}
                      type="button"
                      onClick={() => setAssigningPort(portNum)}
                      className={`rounded-lg border border-dashed p-2 text-xs text-left flex flex-col justify-between transition-colors ${
                        assigningPort === portNum
                          ? 'border-primary bg-primary/10 text-primary'
                          : 'border-emerald-500/40 hover:bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                      }`}
                    >
                      <span className="font-semibold text-[11px] flex items-center justify-between">
                        P{portNum}
                        <Plus className="w-3 h-3" />
                      </span>
                      <span className="text-[11px] font-medium">Vaga Livre</span>
                    </button>
                  );
                })}
              </div>

              {assigningPort !== null && (
                <div className="rounded-lg border bg-muted/40 p-2.5 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold">
                      Vincular cliente à Porta #{assigningPort}
                    </span>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="h-6 px-2 text-xs"
                      onClick={() => setAssigningPort(null)}
                    >
                      Fechar
                    </Button>
                  </div>
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 absolute left-2.5 top-2.5 text-muted-foreground" />
                    <Input
                      value={clientSearch}
                      onChange={(e) => setClientSearch(e.target.value)}
                      placeholder="Buscar cliente por nome, rua ou PPPoE..."
                      className="pl-8 h-8 text-xs"
                    />
                  </div>
                  <div className="max-h-36 overflow-y-auto divide-y rounded-md border bg-background">
                    {filteredCandidates.map((cli) => (
                      <button
                        key={cli.pontoId}
                        type="button"
                        onClick={async () => {
                          await onAssignClientToPort(cli, initialCto.id!, assigningPort);
                          setAssigningPort(null);
                          setClientSearch('');
                        }}
                        className="w-full px-2.5 py-1.5 text-left hover:bg-accent flex items-center justify-between gap-2 text-xs"
                      >
                        <div className="min-w-0">
                          <p className="font-medium truncate">{cli.nome}</p>
                          <p className="text-[11px] text-muted-foreground truncate">
                            {cli.enderecoCompleto}
                          </p>
                        </div>
                        <Badge
                          variant={cli.connectionHealth === 'desconectado' ? 'destructive' : 'outline'}
                          className="shrink-0 text-[10px]"
                        >
                          {cli.connectionHealth === 'desconectado'
                            ? 'OFF'
                            : cli.isOnline
                            ? 'ON'
                            : 'Bloq.'}
                        </Badge>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="cto-rua">Rua</Label>
              <Input
                id="cto-rua"
                value={rua}
                onChange={(e) => setRua(e.target.value)}
                placeholder="Nome da rua"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="cto-bairro">Bairro</Label>
              <Input
                id="cto-bairro"
                value={bairro}
                onChange={(e) => setBairro(e.target.value)}
                placeholder="Bairro"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="cto-lat">Latitude</Label>
              <Input id="cto-lat" value={lat} onChange={(e) => setLat(e.target.value)} required />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="cto-lng">Longitude</Label>
              <Input id="cto-lng" value={lng} onChange={(e) => setLng(e.target.value)} required />
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="cto-obs">Observações</Label>
            <Input
              id="cto-obs"
              value={observacoes}
              onChange={(e) => setObservacoes(e.target.value)}
              placeholder="Potência RX na chegada, observações de campo..."
            />
          </div>

          <DialogFooter className="flex items-center justify-between gap-2 pt-2">
            {initialCto?.id && onDelete ? (
              <Button
                type="button"
                variant="destructive"
                size="sm"
                disabled={saving}
                onClick={async () => {
                  setSaving(true);
                  try {
                    await onDelete(initialCto.id!);
                    onOpenChange(false);
                  } finally {
                    setSaving(false);
                  }
                }}
              >
                <Trash2 className="w-4 h-4 mr-1.5" />
                Excluir CTO
              </Button>
            ) : (
              <span />
            )}
            <div className="flex items-center gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => onOpenChange(false)}
                disabled={saving}
              >
                Cancelar
              </Button>
              <Button type="submit" disabled={saving || !nome.trim()}>
                {saving ? 'Salvando...' : initialCto?.id ? 'Salvar CTO' : 'Adicionar CTO'}
              </Button>
            </div>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
};

// =====================================================================
// CLIENT PIN INSPECTOR / LINK TO CTO DIALOG
// =====================================================================

interface ClientPinDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  record: ISPFYClientRegionRecord | null;
  pin: NetworkMapClientPin | null;
  coords: [number, number] | null;
  ctos: NetworkMapCto[];
  ctoMetricsMap: Map<string, NetworkMapCtoMetrics>;
  onSaveLink: (params: {
    record: ISPFYClientRegionRecord;
    latitude: number;
    longitude: number;
    ctoId: string | null;
    ctoPorta: number | null;
  }) => Promise<void>;
  onResetManualPin: (pinId: string) => Promise<void>;
  onStartReposition: (record: ISPFYClientRegionRecord) => void;
  onGeocodeRecord: (record: ISPFYClientRegionRecord) => Promise<void>;
  onRevalidateLive: (record: ISPFYClientRegionRecord) => Promise<void>;
}

export const ClientPinDialog: React.FC<ClientPinDialogProps> = ({
  open,
  onOpenChange,
  record,
  pin,
  coords,
  ctos,
  ctoMetricsMap,
  onSaveLink,
  onResetManualPin,
  onStartReposition,
  onGeocodeRecord,
  onRevalidateLive,
}) => {
  const [selectedCtoId, setSelectedCtoId] = useState<string>('');
  const [selectedPort, setSelectedPort] = useState<string>('');
  const [busyAction, setBusyAction] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setSelectedCtoId(pin?.ctoId || '');
    setSelectedPort(pin?.ctoPorta ? String(pin.ctoPorta) : '');
    setBusyAction(null);
  }, [open, pin]);

  if (!record) return null;

  const isOff = record.connectionHealth === 'desconectado';
  const isBlocked = record.isBlocked;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg max-h-[92vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 pr-6">
            {isOff ? (
              <WifiOff className="w-5 h-5 text-red-500 shrink-0" />
            ) : isBlocked ? (
              <Activity className="w-5 h-5 text-amber-500 shrink-0" />
            ) : (
              <Wifi className="w-5 h-5 text-emerald-500 shrink-0" />
            )}
            <span className="truncate">{record.nome}</span>
          </DialogTitle>
          <DialogDescription>
            {record.enderecoCompleto} • {record.bairroLabel}
            {record.cidade ? ` (${record.cidade})` : ''}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-2.5 text-xs rounded-xl border bg-muted/30 p-3">
            <div>
              <span className="text-muted-foreground block">Status Conexão</span>
              <Badge
                variant={isOff ? 'destructive' : isBlocked ? 'secondary' : 'default'}
                className="mt-1"
              >
                {isOff
                  ? 'SEM INTERNET (OFF)'
                  : isBlocked
                  ? 'BLOQUEADO'
                  : record.isOnline
                  ? 'ONLINE'
                  : 'INATIVO'}
              </Badge>
            </div>
            <div>
              <span className="text-muted-foreground block">Plano / PPPoE</span>
              <p className="font-medium mt-1 truncate">
                {record.plano || 'Não informado'}
              </p>
              <p className="text-[11px] text-muted-foreground truncate">
                {record.usuarioPppoe || 'Sem PPPoE'}
              </p>
            </div>
            <div>
              <span className="text-muted-foreground block">IP / NAS</span>
              <p className="font-mono text-[11px] mt-0.5 truncate">
                {record.ipAlocado || '—'} {record.nas ? `(${record.nas})` : ''}
              </p>
            </div>
            <div>
              <span className="text-muted-foreground block">Coordenadas no Mapa</span>
              <p className="font-mono text-[11px] mt-0.5">
                {coords ? `${coords[0].toFixed(5)}, ${coords[1].toFixed(5)}` : 'Ainda não mapeado'}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={busyAction !== null}
              onClick={async () => {
                setBusyAction('live');
                try {
                  await onRevalidateLive(record);
                } finally {
                  setBusyAction(null);
                }
              }}
            >
              <RefreshCw className={`w-3.5 h-3.5 mr-1.5 ${busyAction === 'live' ? 'animate-spin' : ''}`} />
              Revalidar ao Vivo
            </Button>

            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={busyAction !== null}
              onClick={async () => {
                setBusyAction('geo');
                try {
                  await onGeocodeRecord(record);
                } finally {
                  setBusyAction(null);
                }
              }}
            >
              <MapPin className="w-3.5 h-3.5 mr-1.5" />
              Geocodificar Endereço
            </Button>

            <Button
              type="button"
              size="sm"
              variant="secondary"
              onClick={() => {
                onOpenChange(false);
                onStartReposition(record);
              }}
            >
              <Crosshair className="w-3.5 h-3.5 mr-1.5" />
              {coords ? 'Mover Pino no Mapa' : 'Marcar Casa no Mapa'}
            </Button>
          </div>

          {/* Vínculo CTO + Porta */}
          <div className="rounded-xl border border-border/70 p-3.5 space-y-3">
            <div className="flex items-center gap-2">
              <Link2 className="w-4 h-4 text-blue-500" />
              <span className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                Vínculo com CTO & Porta
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <div className="sm:col-span-2 space-y-1">
                <Label htmlFor="cli-cto" className="text-xs">
                  CTO
                </Label>
                <select
                  id="cli-cto"
                  value={selectedCtoId}
                  onChange={(e) => setSelectedCtoId(e.target.value)}
                  className="flex h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-sm shadow-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
                >
                  <option value="">Sem CTO vinculada</option>
                  {ctos.map((c) => {
                    const m = ctoMetricsMap.get(c.id);
                    const livres = m ? m.vagasLivres : c.capacidade;
                    return (
                      <option key={c.id} value={c.id}>
                        {c.nome} ({livres} vagas livres / {c.capacidade})
                      </option>
                    );
                  })}
                </select>
              </div>
              <div className="space-y-1">
                <Label htmlFor="cli-port" className="text-xs">
                  Porta (nº)
                </Label>
                <Input
                  id="cli-port"
                  type="number"
                  min={1}
                  max={64}
                  value={selectedPort}
                  onChange={(e) => setSelectedPort(e.target.value)}
                  placeholder="Ex: 3"
                  disabled={!selectedCtoId}
                />
              </div>
            </div>
          </div>

          <DialogFooter className="flex items-center justify-between gap-2">
            {pin?.id ? (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="text-destructive"
                disabled={busyAction !== null}
                onClick={async () => {
                  setBusyAction('unlink');
                  try {
                    await onResetManualPin(pin.id);
                    onOpenChange(false);
                  } finally {
                    setBusyAction(null);
                  }
                }}
              >
                <X className="w-4 h-4 mr-1" />
                Remover Pino Manual
              </Button>
            ) : (
              <span />
            )}
            <div className="flex items-center gap-2">
              <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
                Fechar
              </Button>
              <Button
                type="button"
                disabled={busyAction !== null || (!coords && !selectedCtoId)}
                onClick={async () => {
                  const targetCto = ctos.find((c) => c.id === selectedCtoId);
                  const fallbackLat = coords?.[0] ?? targetCto?.latitude;
                  const fallbackLng = coords?.[1] ?? targetCto?.longitude;
                  if (fallbackLat === undefined || fallbackLng === undefined) return;
                  setBusyAction('save');
                  try {
                    await onSaveLink({
                      record,
                      latitude: fallbackLat,
                      longitude: fallbackLng,
                      ctoId: selectedCtoId || null,
                      ctoPorta: selectedCtoId && selectedPort ? Number(selectedPort) : null,
                    });
                    onOpenChange(false);
                  } finally {
                    setBusyAction(null);
                  }
                }}
              >
                <CheckCircle2 className="w-4 h-4 mr-1.5" />
                Salvar Vínculo
              </Button>
            </div>
          </DialogFooter>
        </div>
      </DialogContent>
    </Dialog>
  );
};
