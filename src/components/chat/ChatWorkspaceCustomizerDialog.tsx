import React from 'react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import {
  CHAT_WORKSPACE_PRESETS,
  type ChatFontSize,
  type ChatListWidth,
  type ChatPresetId,
  type ChatRightWidth,
  type ChatWallpaperMode,
  type ChatWorkspacePrefs,
} from '@/hooks/useChatWorkspacePrefs';
import {
  Columns3,
  Eye,
  LayoutTemplate,
  MessageSquare,
  RotateCcw,
  SlidersHorizontal,
  Sparkles,
} from '@/components/icons';

interface ChatWorkspaceCustomizerDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  prefs: ChatWorkspacePrefs;
  onUpdatePrefs: (
    updater: Partial<ChatWorkspacePrefs> | ((prev: ChatWorkspacePrefs) => ChatWorkspacePrefs)
  ) => void;
  onApplyPreset: (presetId: ChatPresetId) => void;
  onResetPrefs: () => void;
}

const ToggleRow: React.FC<{
  label: string;
  description?: string;
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
}> = ({ label, description, checked, onCheckedChange }) => (
  <div className="flex items-center justify-between gap-3 py-1.5">
    <div className="min-w-0">
      <p className="text-xs font-semibold text-foreground leading-tight">{label}</p>
      {description && (
        <p className="text-[11px] text-muted-foreground leading-snug mt-0.5">{description}</p>
      )}
    </div>
    <Switch checked={checked} onCheckedChange={onCheckedChange} />
  </div>
);

export const ChatWorkspaceCustomizerDialog: React.FC<ChatWorkspaceCustomizerDialogProps> = ({
  open,
  onOpenChange,
  prefs,
  onUpdatePrefs,
  onApplyPreset,
  onResetPrefs,
}) => {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl max-h-[88vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-base">
            <SlidersHorizontal className="w-5 h-5 text-primary" />
            Personalizar Tela do Chat
          </DialogTitle>
          <DialogDescription className="text-xs">
            Ajuste colunas, limpeza visual, densidade, tamanho de fonte e botões exibidos. Suas
            preferências ficam salvas automaticamente para o seu operador.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-5 pt-1">
          {/* 1. Presets rápidos */}
          <div className="space-y-2">
            <p className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5 text-primary" />
              Perfis Prontos (1 clique)
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              {(Object.keys(CHAT_WORKSPACE_PRESETS) as ChatPresetId[]).map((presetId) => {
                const preset = CHAT_WORKSPACE_PRESETS[presetId];
                return (
                  <button
                    key={presetId}
                    type="button"
                    onClick={() => onApplyPreset(presetId)}
                    className="p-3 rounded-xl border border-border/80 bg-secondary/35 hover:bg-secondary/75 hover:border-primary/40 text-left transition-all"
                  >
                    <p className="text-xs font-bold text-foreground">{preset.label}</p>
                    <p className="text-[11px] text-muted-foreground mt-0.5 leading-snug">
                      {preset.description}
                    </p>
                  </button>
                );
              })}
            </div>
          </div>

          {/* 2. Colunas e Foco */}
          <div className="rounded-xl border border-border/70 bg-secondary/20 p-3.5 space-y-3">
            <p className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
              <Columns3 className="w-3.5 h-3.5 text-sky-500" />
              Colunas &amp; Foco
            </p>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <p className="text-xs font-semibold text-foreground">Largura da lista esquerda</p>
                <div className="grid grid-cols-3 gap-1.5">
                  {(
                    [
                      { id: 'compact', label: 'Compacta' },
                      { id: 'normal', label: 'Padrão' },
                      { id: 'wide', label: 'Ampla' },
                    ] as Array<{ id: ChatListWidth; label: string }>
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => onUpdatePrefs({ listWidth: opt.id })}
                      className={`py-1.5 px-2 rounded-lg text-[11px] font-semibold border transition-colors ${
                        prefs.listWidth === opt.id
                          ? 'bg-primary text-primary-foreground border-primary'
                          : 'bg-background text-muted-foreground border-border hover:text-foreground'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-1.5">
                <p className="text-xs font-semibold text-foreground">Largura da ficha 360°</p>
                <div className="grid grid-cols-2 gap-1.5">
                  {(
                    [
                      { id: 'normal', label: 'Padrão (320px)' },
                      { id: 'wide', label: 'Ampla (380px)' },
                    ] as Array<{ id: ChatRightWidth; label: string }>
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => onUpdatePrefs({ rightWidth: opt.id })}
                      className={`py-1.5 px-2 rounded-lg text-[11px] font-semibold border transition-colors ${
                        prefs.rightWidth === opt.id
                          ? 'bg-primary text-primary-foreground border-primary'
                          : 'bg-background text-muted-foreground border-border hover:text-foreground'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="border-t border-border/50 pt-2 space-y-1">
              <ToggleRow
                label="Modo Foco (tela limpa)"
                description="Oculta a lista lateral quando uma conversa está aberta para focar 100% no chat."
                checked={prefs.focusMode}
                onCheckedChange={(checked) => onUpdatePrefs({ focusMode: checked })}
              />
              <ToggleRow
                label="Abrir Ficha 360° automaticamente"
                description="Desative para manter o painel direito fechado até clicar no ícone de detalhes."
                checked={prefs.openRightPanelByDefault}
                onCheckedChange={(checked) => onUpdatePrefs({ openRightPanelByDefault: checked })}
              />
            </div>
          </div>

          {/* 3. Lista de Conversas */}
          <div className="rounded-xl border border-border/70 bg-secondary/20 p-3.5 space-y-1">
            <p className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5 mb-2">
              <LayoutTemplate className="w-3.5 h-3.5 text-emerald-500" />
              Lista de Conversas
            </p>
            <ToggleRow
              label="Lista compacta"
              description="Reduz o espaçamento dos cards para caber mais conversas na tela."
              checked={prefs.compactList}
              onCheckedChange={(checked) => onUpdatePrefs({ compactList: checked })}
            />
            <ToggleRow
              label="Exibir fotos / avatares"
              checked={prefs.showListAvatars}
              onCheckedChange={(checked) => onUpdatePrefs({ showListAvatars: checked })}
            />
            <ToggleRow
              label="Exibir etiquetas coloridas nos cards"
              checked={prefs.showListTags}
              onCheckedChange={(checked) => onUpdatePrefs({ showListTags: checked })}
            />
            <ToggleRow
              label="Exibir barra de filtros acima da lista"
              checked={prefs.showTagFilterBar}
              onCheckedChange={(checked) => onUpdatePrefs({ showTagFilterBar: checked })}
            />
          </div>

          {/* 4. Mensagens e Leitura */}
          <div className="rounded-xl border border-border/70 bg-secondary/20 p-3.5 space-y-3">
            <p className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
              <MessageSquare className="w-3.5 h-3.5 text-indigo-500" />
              Mensagens &amp; Leitura
            </p>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <p className="text-xs font-semibold text-foreground">Fundo da conversa</p>
                <div className="grid grid-cols-3 gap-1.5">
                  {(
                    [
                      { id: 'pattern', label: 'Padrão' },
                      { id: 'soft', label: 'Suave' },
                      { id: 'clean', label: 'Liso' },
                    ] as Array<{ id: ChatWallpaperMode; label: string }>
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => onUpdatePrefs({ wallpaper: opt.id })}
                      className={`py-1.5 px-2 rounded-lg text-[11px] font-semibold border transition-colors ${
                        prefs.wallpaper === opt.id
                          ? 'bg-primary text-primary-foreground border-primary'
                          : 'bg-background text-muted-foreground border-border hover:text-foreground'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-1.5">
                <p className="text-xs font-semibold text-foreground">Tamanho do texto</p>
                <div className="grid grid-cols-3 gap-1.5">
                  {(
                    [
                      { id: 'sm', label: 'Pequeno' },
                      { id: 'md', label: 'Padrão' },
                      { id: 'lg', label: 'Grande' },
                    ] as Array<{ id: ChatFontSize; label: string }>
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => onUpdatePrefs({ fontSize: opt.id })}
                      className={`py-1.5 px-2 rounded-lg text-[11px] font-semibold border transition-colors ${
                        prefs.fontSize === opt.id
                          ? 'bg-primary text-primary-foreground border-primary'
                          : 'bg-background text-muted-foreground border-border hover:text-foreground'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="border-t border-border/50 pt-1">
              <ToggleRow
                label="Bolhas compactas"
                description="Diminui margens verticais entre mensagens."
                checked={prefs.compactBubbles}
                onCheckedChange={(checked) => onUpdatePrefs({ compactBubbles: checked })}
              />
            </div>
          </div>

          {/* 5. Botões Visíveis */}
          <div className="rounded-xl border border-border/70 bg-secondary/20 p-3.5 space-y-3">
            <p className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
              <Eye className="w-3.5 h-3.5 text-amber-500" />
              Botões Visíveis (Limpar Barra)
            </p>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-1">
              <div className="space-y-1">
                <p className="text-[10px] font-bold uppercase text-muted-foreground mb-1">
                  Cabeçalho da conversa
                </p>
                <ToggleRow
                  label="Botão Cadastro (ISPFY)"
                  checked={prefs.headerActions.cadastro}
                  onCheckedChange={(v) =>
                    onUpdatePrefs((prev) => ({
                      ...prev,
                      headerActions: { ...prev.headerActions, cadastro: v },
                    }))
                  }
                />
                <ToggleRow
                  label="Botão Nova O.S."
                  checked={prefs.headerActions.os}
                  onCheckedChange={(v) =>
                    onUpdatePrefs((prev) => ({
                      ...prev,
                      headerActions: { ...prev.headerActions, os: v },
                    }))
                  }
                />
                <ToggleRow
                  label="Botão Gerar Protocolo"
                  checked={prefs.headerActions.protocolo}
                  onCheckedChange={(v) =>
                    onUpdatePrefs((prev) => ({
                      ...prev,
                      headerActions: { ...prev.headerActions, protocolo: v },
                    }))
                  }
                />
                <ToggleRow
                  label="Buscar mensagens"
                  checked={prefs.headerActions.search}
                  onCheckedChange={(v) =>
                    onUpdatePrefs((prev) => ({
                      ...prev,
                      headerActions: { ...prev.headerActions, search: v },
                    }))
                  }
                />
                <ToggleRow
                  label="Marcar não lida"
                  checked={prefs.headerActions.markUnread}
                  onCheckedChange={(v) =>
                    onUpdatePrefs((prev) => ({
                      ...prev,
                      headerActions: { ...prev.headerActions, markUnread: v },
                    }))
                  }
                />
                <ToggleRow
                  label="Atalho WhatsApp Web"
                  checked={prefs.headerActions.whatsappWeb}
                  onCheckedChange={(v) =>
                    onUpdatePrefs((prev) => ({
                      ...prev,
                      headerActions: { ...prev.headerActions, whatsappWeb: v },
                    }))
                  }
                />
              </div>

              <div className="space-y-1">
                <p className="text-[10px] font-bold uppercase text-muted-foreground mb-1">
                  Barra de digitação
                </p>
                <ToggleRow
                  label="Nota Interna (cadeado)"
                  checked={prefs.composerTools.privateNote}
                  onCheckedChange={(v) =>
                    onUpdatePrefs((prev) => ({
                      ...prev,
                      composerTools: { ...prev.composerTools, privateNote: v },
                    }))
                  }
                />
                <ToggleRow
                  label="Anexos (clipe)"
                  checked={prefs.composerTools.attach}
                  onCheckedChange={(v) =>
                    onUpdatePrefs((prev) => ({
                      ...prev,
                      composerTools: { ...prev.composerTools, attach: v },
                    }))
                  }
                />
                <ToggleRow
                  label="Botão de Emojis"
                  checked={prefs.composerTools.emoji}
                  onCheckedChange={(v) =>
                    onUpdatePrefs((prev) => ({
                      ...prev,
                      composerTools: { ...prev.composerTools, emoji: v },
                    }))
                  }
                />
                <ToggleRow
                  label="Botão Atalhos (/)"
                  description="Digitar / no texto continua funcionando."
                  checked={prefs.composerTools.slash}
                  onCheckedChange={(v) =>
                    onUpdatePrefs((prev) => ({
                      ...prev,
                      composerTools: { ...prev.composerTools, slash: v },
                    }))
                  }
                />
                <ToggleRow
                  label="Copiloto IA (estrelas)"
                  checked={prefs.composerTools.ai}
                  onCheckedChange={(v) =>
                    onUpdatePrefs((prev) => ({
                      ...prev,
                      composerTools: { ...prev.composerTools, ai: v },
                    }))
                  }
                />
                <ToggleRow
                  label="Botão rápido Formulário"
                  checked={prefs.composerTools.form}
                  onCheckedChange={(v) =>
                    onUpdatePrefs((prev) => ({
                      ...prev,
                      composerTools: { ...prev.composerTools, form: v },
                    }))
                  }
                />
              </div>
            </div>
          </div>

          <div className="flex items-center justify-between pt-2 border-t border-border/60">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={onResetPrefs}
              className="h-8 text-xs gap-1.5 text-muted-foreground hover:text-foreground"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Restaurar Padrão
            </Button>
            <Button type="button" onClick={() => onOpenChange(false)} className="h-8 text-xs">
              Concluir
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
};
