import React from 'react';
import { format, isToday } from 'date-fns';
import { Bot, Users } from 'lucide-react';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { getChatTagMeta, normalizeChatTags } from '@/config/chatTags';
import type { Client } from '@/types/dashboard';

interface ChatConversationItemProps {
  client: Client;
  isSelected: boolean;
  onSelect: (client: Client) => void;
  compact?: boolean;
  showAvatar?: boolean;
  showTags?: boolean;
  presenceLabel?: string | null;
}

function isAvatarImageUrl(avatar?: string): boolean {
  return Boolean(avatar && /^https?:\/\//i.test(avatar.trim()));
}

const ChatConversationItemInner: React.FC<ChatConversationItemProps> = ({
  client,
  isSelected,
  onSelect,
  compact = false,
  showAvatar = true,
  showTags = true,
  presenceLabel = null,
}) => {
  return (
    <div
      onClick={() => onSelect(client)}
      style={{ contentVisibility: 'auto', containIntrinsicSize: compact ? '56px' : '74px' }}
      className={`${compact ? 'px-2.5 py-2 rounded-lg' : 'p-3 rounded-xl'} cursor-pointer transition-colors relative overflow-hidden ${
        isSelected
          ? 'bg-primary/12 border border-primary/35 shadow-sm'
          : 'hover:bg-secondary/60 border border-transparent'
      }`}
    >
      {isSelected && (
        <span className="absolute left-0 top-2.5 bottom-2.5 w-1 rounded-r-full bg-primary" />
      )}
      <div className={`flex items-center min-w-0 ${compact ? 'gap-2.5' : 'gap-3'}`}>
        {showAvatar && (
          <div className="relative shrink-0">
            <Avatar className={`${compact ? 'h-9 w-9' : 'h-11 w-11'} border-2 border-border shadow-sm`}>
              {isAvatarImageUrl(client.avatar) && (
                <AvatarImage
                  src={client.avatar}
                  alt={client.name}
                  loading="lazy"
                  decoding="async"
                />
              )}
              <AvatarFallback
                className={
                  client.isGroup
                    ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 font-bold text-xs'
                    : 'bg-primary/10 text-primary font-bold text-xs'
                }
              >
                {client.isGroup ? (
                  <Users className="w-4 h-4" />
                ) : (
                  client.name.substring(0, 2).toUpperCase()
                )}
              </AvatarFallback>
            </Avatar>
            {client.isOnline && !client.isGroup && (
              <span className="absolute bottom-0 right-0 w-3 h-3 bg-emerald-500 border-2 border-card rounded-full" />
            )}
            {client.aiEnabled && !client.isGroup && (
              <div
                className="absolute -top-1 -right-1 bg-indigo-600 text-white p-0.5 rounded-full border border-card shadow-sm"
                title="IA Ativa"
              >
                <Bot className="w-2.5 h-2.5" />
              </div>
            )}
          </div>
        )}

        <div className="flex-1 min-w-0">
          <div className="flex items-center justify-between mb-0.5 gap-1">
            <h4 className="font-bold text-sm text-foreground truncate flex items-center gap-1.5">
              <span className="truncate">{client.name}</span>
              {client.isGroup ? (
                <Badge className="bg-teal-500/15 text-teal-700 dark:text-teal-300 border-none text-[9px] h-4 px-1.5 font-bold inline-flex items-center gap-0.5 shrink-0">
                  <Users className="w-2.5 h-2.5" />
                  Grupo
                </Badge>
              ) : client.source === 'whatsapp' ? (
                <Badge className="bg-emerald-500/15 text-emerald-600 dark:text-emerald-300 border-none text-[9px] h-3.5 px-1 font-bold shrink-0">
                  WA
                </Badge>
              ) : null}
            </h4>
            <span
              className={`text-[10px] shrink-0 font-mono ${
                client.unreadCount > 0
                  ? 'text-emerald-600 dark:text-emerald-400 font-bold'
                  : 'text-muted-foreground'
              }`}
            >
              {client.lastMessageTime.getTime() <= 0
                ? '—'
                : isToday(client.lastMessageTime)
                  ? format(client.lastMessageTime, 'HH:mm')
                  : format(client.lastMessageTime, 'dd/MM/yy')}
            </span>
          </div>
          {presenceLabel ? (
            <p className="text-xs truncate leading-relaxed text-emerald-600 dark:text-emerald-400 font-semibold flex items-center gap-1.5">
              <span className="inline-block w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse shrink-0" />
              <span className="truncate">{presenceLabel}</span>
            </p>
          ) : (
            <p
              className={`text-xs truncate leading-relaxed ${
                client.unreadCount > 0
                  ? 'text-foreground font-medium'
                  : 'text-muted-foreground'
              }`}
            >
              {client.lastMessage}
            </p>
          )}
          {showTags && (() => {
            const normalizedTags = normalizeChatTags(client.tags);
            if (normalizedTags.length === 0) return null;
            const visibleTags = normalizedTags.slice(0, 3);
            const extraCount = normalizedTags.length - visibleTags.length;
            return (
              <div className="flex flex-wrap items-center gap-1 mt-1.5">
                {visibleTags.map((tagId) => {
                  const meta = getChatTagMeta(tagId);
                  if (!meta) {
                    return (
                      <span
                        key={tagId}
                        className="inline-flex items-center gap-1 px-1.5 py-0.2 rounded-full text-[9px] font-semibold border bg-muted/60 text-muted-foreground border-border"
                      >
                        <span className="w-1.5 h-1.5 rounded-full bg-muted-foreground" />
                        {tagId}
                      </span>
                    );
                  }
                  return (
                    <span
                      key={tagId}
                      className={`inline-flex items-center gap-1 px-1.5 py-0.2 rounded-full text-[9px] font-semibold border leading-tight ${meta.badgeClass}`}
                    >
                      <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${meta.dotClass}`} />
                      {meta.shortLabel}
                    </span>
                  );
                })}
                {extraCount > 0 && (
                  <span className="text-[9px] font-semibold text-muted-foreground px-1">
                    +{extraCount}
                  </span>
                )}
              </div>
            );
          })()}
        </div>

        {client.unreadCount > 0 && (
          <Badge className="bg-emerald-600 text-white border-none h-5 min-w-[20px] justify-center px-1.5 text-[10px] font-bold shadow-sm">
            {client.unreadCount > 99 ? '99+' : client.unreadCount}
          </Badge>
        )}
      </div>
    </div>
  );
};

export const ChatConversationItem = React.memo(
  ChatConversationItemInner,
  (prev, next) =>
    prev.isSelected === next.isSelected &&
    prev.onSelect === next.onSelect &&
    prev.client.id === next.client.id &&
    prev.client.name === next.client.name &&
    prev.client.avatar === next.client.avatar &&
    prev.client.lastMessage === next.client.lastMessage &&
    prev.client.lastMessageTime.getTime() === next.client.lastMessageTime.getTime() &&
    prev.client.unreadCount === next.client.unreadCount &&
    prev.client.isOnline === next.client.isOnline &&
    prev.client.aiEnabled === next.client.aiEnabled &&
    prev.client.source === next.client.source &&
    prev.client.isGroup === next.client.isGroup &&
    prev.compact === next.compact &&
    prev.showAvatar === next.showAvatar &&
    prev.showTags === next.showTags &&
    prev.presenceLabel === next.presenceLabel &&
    (prev.client.tags?.join(',') || '') === (next.client.tags?.join(',') || '')
);
