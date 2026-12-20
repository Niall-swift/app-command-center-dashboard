import React from 'react';

/**
 * Converte *negrito* e _itálico_ estilo WhatsApp em marcação React limpa para leitura na interface,
 * preservando o texto original intacto ao copiar ou enviar para o WhatsApp.
 */
export const FormattedWhatsAppText: React.FC<{ text: string; className?: string }> = ({
  text,
  className = '',
}) => {
  const lines = String(text || '').split('\n');

  const renderInline = (line: string): React.ReactNode[] => {
    const tokens = line.split(/(\*[^*\n]+\*|_[^_\n]+_)/g);
    return tokens.map((part, idx) => {
      if (part.startsWith('*') && part.endsWith('*') && part.length > 2) {
        return (
          <strong key={idx} className="font-bold text-foreground">
            {part.slice(1, -1)}
          </strong>
        );
      }
      if (part.startsWith('_') && part.endsWith('_') && part.length > 2) {
        return (
          <em key={idx} className="italic text-muted-foreground">
            {part.slice(1, -1)}
          </em>
        );
      }
      return <React.Fragment key={idx}>{part}</React.Fragment>;
    });
  };

  return (
    <div className={`space-y-1 ${className}`}>
      {lines.map((line, i) =>
        line.trim() === '' ? (
          <div key={i} className="h-2" />
        ) : (
          <div key={i} className="leading-relaxed">
            {renderInline(line)}
          </div>
        )
      )}
    </div>
  );
};
