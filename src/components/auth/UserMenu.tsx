import React, { useEffect, useState } from 'react';
import {
  ChevronDown,
  Crown,
  Lock,
  LogOut,
  Palette,
  ShieldCheck,
  User,
} from '@/components/icons';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { useAuth } from '@/contexts/AuthContext';
import { useUiPreferences } from '@/contexts/UiPreferencesContext';
import { useToast } from '@/components/ui/use-toast';
import { getRoleDisplayLabel } from '@/config/permissions';

interface UserMenuProps {
  onOpenPersonalize?: () => void;
}

export const UserMenu: React.FC<UserMenuProps> = ({ onOpenPersonalize }) => {
  const { user, panelProfile, lockScreen, logout } = useAuth();
  const { preferences } = useUiPreferences();
  const { toast } = useToast();
  const [imgError, setImgError] = useState(false);

  const photoUrl = panelProfile?.photoUrl || user?.photoURL || '';

  useEffect(() => {
    setImgError(false);
  }, [photoUrl]);

  const handleLogout = async () => {
    try {
      await logout();
      toast({
        title: 'Logout realizado',
        description: 'Você foi desconectado com sucesso.',
      });
    } catch {
      toast({
        title: 'Erro no logout',
        description: 'Ocorreu um erro ao sair. Tente novamente.',
        variant: 'destructive',
      });
    }
  };

  if (!user) return null;

  const role = panelProfile?.role || 'operador';
  const displayName = panelProfile?.name || user.displayName || user.email || 'Operador';
  const roleLabel = getRoleDisplayLabel(role);
  const isCompactHeader = preferences.headerCompact || preferences.leanMode;

  const badgeClass =
    role === 'creator'
      ? 'bg-amber-500/15 text-amber-600 dark:text-amber-300 border-amber-500/30'
      : role === 'admin'
      ? 'bg-blue-500/15 text-blue-600 dark:text-blue-300 border-blue-500/30'
      : 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-300 border-emerald-500/30';

  const avatarEl =
    photoUrl && !imgError ? (
      <img
        src={photoUrl}
        alt={displayName}
        onError={() => setImgError(true)}
        className="w-6 h-6 rounded-full object-cover ring-1 ring-primary/40 shrink-0"
      />
    ) : (
      <div className="w-6 h-6 rounded-full bg-primary/15 flex items-center justify-center shrink-0">
        {role === 'creator' ? (
          <Crown className="h-3.5 w-3.5 text-amber-500" />
        ) : role === 'admin' ? (
          <ShieldCheck className="h-3.5 w-3.5 text-blue-500" />
        ) : (
          <User className="h-3.5 w-3.5 text-emerald-500" />
        )}
      </div>
    );

  return (
    <div className="flex items-center gap-1.5">
      {panelProfile?.hasPin && (
        <Button
          variant="outline"
          size="icon"
          data-avl-menu-click="true"
          onClick={lockScreen}
          className={`${
            isCompactHeader ? 'h-8 w-8' : 'h-9 w-9'
          } rounded-xl border-border/70 bg-background/70 hover:bg-secondary/80`}
          title={
            preferences.autoLockMinutes > 0
              ? `Bloquear tela agora (bloqueio automático em ${preferences.autoLockMinutes} min)`
              : 'Bloquear tela agora'
          }
        >
          <Lock className="h-3.5 w-3.5" />
        </Button>
      )}

      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <button
            type="button"
            data-avl-menu-click="true"
            title={`${displayName} (${user.email}) — ${roleLabel}`}
            className={`flex items-center gap-2 pl-1.5 pr-2 ${
              isCompactHeader ? 'h-8' : 'h-9'
            } rounded-xl bg-secondary/60 hover:bg-secondary border border-border/70 transition-colors outline-none focus-visible:ring-2 focus-visible:ring-primary/50`}
          >
            <span className="relative flex shrink-0">
              {avatarEl}
              <span className="absolute -bottom-0.5 -right-0.5 w-2 h-2 rounded-full bg-emerald-500 ring-2 ring-background" />
            </span>
            {!preferences.leanMode && (
              <>
                <span className="hidden md:inline text-xs font-semibold text-foreground max-w-[125px] truncate">
                  {displayName}
                </span>
                <Badge
                  variant="outline"
                  className={`hidden xl:inline-flex h-4 px-1.5 text-[9px] font-bold ${badgeClass}`}
                >
                  {roleLabel}
                </Badge>
              </>
            )}
            <ChevronDown className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
          </button>
        </DropdownMenuTrigger>

        <DropdownMenuContent align="end" className="w-56 rounded-xl p-1.5">
          <DropdownMenuLabel className="px-2 py-1.5 font-normal">
            <div className="flex items-center gap-2.5">
              {avatarEl}
              <div className="min-w-0 flex-1">
                <p className="text-xs font-bold text-foreground truncate">{displayName}</p>
                <p className="text-[10px] text-muted-foreground truncate">
                  {user.email || roleLabel}
                </p>
              </div>
            </div>
          </DropdownMenuLabel>
          <DropdownMenuSeparator />
          {onOpenPersonalize && (
            <DropdownMenuItem
              onClick={onOpenPersonalize}
              className="rounded-lg text-xs gap-2 cursor-pointer"
            >
              <Palette className="w-3.5 h-3.5 text-primary" />
              <span>Personalizar Aparência</span>
            </DropdownMenuItem>
          )}
          {panelProfile?.hasPin && (
            <DropdownMenuItem
              onClick={lockScreen}
              className="rounded-lg text-xs gap-2 cursor-pointer"
            >
              <Lock className="w-3.5 h-3.5 text-amber-500" />
              <span>Bloquear Tela (PIN)</span>
            </DropdownMenuItem>
          )}
          <DropdownMenuSeparator />
          <DropdownMenuItem
            onClick={handleLogout}
            className="rounded-lg text-xs gap-2 text-rose-600 dark:text-rose-400 focus:text-rose-600 dark:focus:text-rose-400 focus:bg-rose-500/10 cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Sair da conta</span>
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
};
