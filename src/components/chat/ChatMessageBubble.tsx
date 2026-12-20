import React from 'react';
import { format, isToday, isYesterday } from 'date-fns';
import { ptBR } from 'date-fns/locale';
import { Reply } from 'lucide-react';
import type { Message } from '@/types/dashboard';
import { ChatMessageContent } from './ChatMessageContent';

interface ChatMessageBubbleProps {
  message: Message;
  isGroupChat?: boolean;
  showDayDivider: boolean;
  isGroupedWithPrev: boolean;
  isHighlighted: boolean;
  highlightQuery?: string;
  mentionLookup?: Record<string, string>;
  compactDensity?: boolean;
  fontSize?: 'sm' | 'md' | 'lg';
  onExpandImage: (url: string) => void;
  onRetryMessage: (message: Message) => void;
  onReactMessage: (message: Message, emoji: string) => void;
  onReplyMessage: (message: Message) => void;
  onEditMessage: (message: Message, newText: string) => Promise<boolean>;
  onDeleteForEveryone: (message: Message) => Promise<boolean>;
  onScrollToMessage: (messageId: string, zapiMessageId?: string | null) => void;
  onRegisterIspfyFromForm?: (message: Message) => void;
}

const GROUP_SENDER_COLORS = [
  'text-emerald-600 dark:text-emerald-400',
  'text-blue-600 dark:text-blue-400',
  'text-amber-600 dark:text-amber-400',
  'text-violet-600 dark:text-violet-400',
  'text-rose-600 dark:text-rose-400',
  'text-cyan-600 dark:text-cyan-400',
];

function getGroupSenderColorClass(senderName: string): string {
  let hash = 0;
  for (let i = 0; i < senderName.length; i++) {
    hash = (hash * 31 + senderName.charCodeAt(i)) >>> 0;
  }
  return GROUP_SENDER_COLORS[hash % GROUP_SENDER_COLORS.length];
}

function formatDaySeparator(date: Date): string {
  if (isToday(date)) return 'Hoje';
  if (isYesterday(date)) return 'Ontem';
  return format(date, "dd 'de' MMMM 'de' yyyy", { locale: ptBR });
}

const ChatMessageBubbleInner: React.FC<ChatMessageBubbleProps> = ({
  message,
  isGroupChat,
  showDayDivider,
  isGroupedWithPrev,
  isHighlighted,
  highlightQuery,
  mentionLookup,
  compactDensity = false,
  fontSize = 'md',
  onExpandImage,
  onRetryMessage,
  onReactMessage,
  onReplyMessage,
  onEditMessage,
  onDeleteForEveryone,
  onScrollToMessage,
  onRegisterIspfyFromForm,
}) => {
  return (
    <div className="relative hover:z-40 focus-within:z-40">
      {showDayDivider && (
        <div className="flex justify-center my-3">
          <span className="px-3 py-1 rounded-full text-[10px] font-semibold bg-card/95 border border-border/70 text-muted-foreground shadow-sm">
            {formatDaySeparator(message.timestamp)}
          </span>
        </div>
      )}

      <div
        data-msg-id={message.id}
        data-zapi-id={message.zapiMessageId || undefined}
        data-zaap-id={message.zapiZaapId || undefined}
        className={`group/msg relative flex items-center min-w-0 gap-1.5 ${
          message.fromMe ? 'justify-end' : 'justify-start'
        } ${
          message.isPrivate
            ? compactDensity
              ? 'my-1.5'
              : 'my-2.5'
            : isGroupedWithPrev
            ? compactDensity
              ? 'mt-0.5'
              : 'mt-1'
            : compactDensity
            ? 'mt-2'
            : 'mt-3'
        } ${message.reaction ? 'mb-4' : ''}`}
      >
        {message.fromMe && !message.isPrivate && !message.deletedForEveryone && (
          <button
            type="button"
            onClick={() => onReplyMessage(message)}
            title="Responder / citar esta mensagem"
            className="opacity-0 group-hover/msg:opacity-100 focus:opacity-100 transition-opacity h-7 w-7 rounded-full bg-card/90 hover:bg-secondary border border-border/70 text-muted-foreground hover:text-foreground flex items-center justify-center shadow-xs shrink-0"
          >
            <Reply className="w-3.5 h-3.5" />
          </button>
        )}

        <div
          className={`group/bubble min-w-0 max-w-[84%] sm:max-w-[74%] rounded-2xl ${
            compactDensity ? 'px-3 py-1.5' : 'px-3.5 py-2.5'
          } shadow-sm relative transition-shadow duration-150 ${
            isHighlighted ? 'ring-2 ring-amber-400 ring-offset-2 ring-offset-background' : ''
          } ${
            message.isPrivate
              ? 'bg-amber-500/15 border-2 border-amber-500/30 text-amber-600 dark:text-amber-200 rounded-xl mx-auto w-full max-w-[90%] shadow-md'
              : message.fromMe
              ? `bg-primary text-primary-foreground shadow-md shadow-primary/20 ${
                  isGroupedWithPrev ? 'rounded-2xl' : 'rounded-tr-none'
                }`
              : `bg-card text-card-foreground border border-border/80 ${
                  isGroupedWithPrev ? 'rounded-2xl' : 'rounded-tl-none'
                }`
          }`}
        >
          {isGroupChat && !message.fromMe && !message.isPrivate && !isGroupedWithPrev && message.user && (
            <p
              className={`text-[11px] font-bold mb-1 leading-none truncate ${getGroupSenderColorClass(
                message.user
              )}`}
            >
              {message.user}
            </p>
          )}
          <ChatMessageContent
            message={message}
            highlightQuery={highlightQuery}
            mentionLookup={mentionLookup}
            fontSize={fontSize}
            onExpandImage={onExpandImage}
            onRetryMessage={onRetryMessage}
            onReactMessage={onReactMessage}
            onReplyMessage={onReplyMessage}
            onEditMessage={onEditMessage}
            onDeleteForEveryone={onDeleteForEveryone}
            onScrollToMessage={onScrollToMessage}
            onRegisterIspfyFromForm={onRegisterIspfyFromForm}
          />
        </div>

        {!message.fromMe && !message.isPrivate && !message.deletedForEveryone && (
          <button
            type="button"
            onClick={() => onReplyMessage(message)}
            title="Responder / citar esta mensagem"
            className="opacity-35 group-hover/msg:opacity-100 focus:opacity-100 transition-opacity h-7 w-7 rounded-full bg-card/90 hover:bg-secondary border border-border/70 text-muted-foreground hover:text-foreground flex items-center justify-center shadow-xs shrink-0"
          >
            <Reply className="w-3.5 h-3.5" />
          </button>
        )}
      </div>
    </div>
  );
};

export const ChatMessageBubble = React.memo(
  ChatMessageBubbleInner,
  (prev, next) =>
    prev.message === next.message &&
    prev.isGroupChat === next.isGroupChat &&
    prev.showDayDivider === next.showDayDivider &&
    prev.isGroupedWithPrev === next.isGroupedWithPrev &&
    prev.isHighlighted === next.isHighlighted &&
    prev.highlightQuery === next.highlightQuery &&
    prev.mentionLookup === next.mentionLookup &&
    prev.compactDensity === next.compactDensity &&
    prev.fontSize === next.fontSize &&
    prev.onExpandImage === next.onExpandImage &&
    prev.onRetryMessage === next.onRetryMessage &&
    prev.onReactMessage === next.onReactMessage &&
    prev.onReplyMessage === next.onReplyMessage &&
    prev.onEditMessage === next.onEditMessage &&
    prev.onDeleteForEveryone === next.onDeleteForEveryone &&
    prev.onScrollToMessage === next.onScrollToMessage &&
    prev.onRegisterIspfyFromForm === next.onRegisterIspfyFromForm
);
