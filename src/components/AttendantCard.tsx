
import React, { useState, useEffect } from 'react';
import { Card, CardContent } from "@/components/ui/card";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { motion, AnimatePresence } from "framer-motion";
import { Sun, Moon, Sunrise, Send, Settings, User, X, Check, Search, Users } from "@/components/icons";
import { db } from "@/config/firebase";
import { collection, query, where, onSnapshot } from "firebase/firestore";

import type { ChatMediaPayload } from "@/types/dashboard";

interface AttendantProfile {
  id?: string;
  name: string;
  role: string;
  avatar: string;
}

interface AttendantCardProps {
  onSendMessage: (message: string, media?: ChatMediaPayload) => void;
}

function AttendantCardInner({ onSendMessage }: AttendantCardProps) {
  const [greeting, setGreeting] = useState("");
  const [icon, setIcon] = useState<React.ReactNode>(null);
  const [isSelecting, setIsSelecting] = useState(false);
  const [allAttendants, setAllAttendants] = useState<AttendantProfile[]>([]);
  
  // Perfil selecionado
  const [attendant, setAttendant] = useState<AttendantProfile>(() => {
    const saved = localStorage.getItem('avl_selected_attendant');
    return saved ? (JSON.parse(saved) as AttendantProfile) : {
      name: "Selecionar Atendente",
      role: "Clique na engrenagem",
      avatar: ""
    };
  });

  // Carregar lista de atendentes ativos
  useEffect(() => {
    const q = query(collection(db, "attendants"), where("status", "==", "ativo"));
    const unsubscribe = onSnapshot(q, (snapshot) => {
      const data: AttendantProfile[] = snapshot.docs.map((docSnap) => {
        const raw = docSnap.data();
        return {
          id: docSnap.id,
          name: String(raw.name || 'Atendente'),
          role: String(raw.role || ''),
          avatar: String(raw.avatar || ''),
        };
      });
      setAllAttendants(data);
    });
    return () => unsubscribe();
  }, []);

  useEffect(() => {
    const updateGreeting = () => {
      const hour = new Date().getHours();
      if (hour >= 5 && hour < 12) {
        setGreeting("Bom dia");
        setIcon(<Sunrise className="w-4 h-4 text-orange-400" />);
      } else if (hour >= 12 && hour < 18) {
        setGreeting("Boa tarde");
        setIcon(<Sun className="w-4 h-4 text-yellow-400" />);
      } else {
        setGreeting("Boa noite");
        setIcon(<Moon className="w-4 h-4 text-blue-300" />);
      }
    };

    updateGreeting();
    const interval = setInterval(updateGreeting, 60000);
    return () => clearInterval(interval);
  }, []);

  const selectProfile = (p: AttendantProfile) => {
    setAttendant(p);
    localStorage.setItem('avl_selected_attendant', JSON.stringify(p));
    setIsSelecting(false);
  };

  const welcomeMessage = `Olá, ${greeting}! Me chamo ${attendant.name}, sou atendente da AVL Telecom. Como posso te ajudar hoje?`;

  return (
    <div className="relative">
      <Card className="bg-card text-card-foreground border border-border/80 shadow-sm overflow-hidden relative group">
        <CardContent className="p-3.5 relative z-10 space-y-3">
          <div className="flex items-center gap-3">
            <div className="relative">
              <Avatar className="w-11 h-11 ring-1 ring-border">
                <AvatarImage src={attendant.avatar} />
                <AvatarFallback className="bg-primary/10 text-primary font-bold">
                  {attendant.name[0]}
                </AvatarFallback>
              </Avatar>
              {attendant.avatar && (
                <div className="absolute -bottom-0.5 -right-0.5 w-3 h-3 bg-emerald-500 rounded-full border-2 border-card" />
              )}
            </div>
            
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-1.5 mb-0.5">
                <span className="text-[10px] font-semibold text-primary uppercase tracking-wider">{greeting}</span>
                {icon}
              </div>
              <h3 className="text-sm font-bold text-foreground truncate leading-tight">{attendant.name}</h3>
              <p className="text-[10px] text-muted-foreground font-medium truncate uppercase tracking-wider">{attendant.role}</p>
            </div>

            <Button 
              variant="ghost" 
              size="icon" 
              aria-label="Trocar perfil de atendente"
              title="Trocar perfil de atendente"
              className="h-8 w-8 rounded-lg opacity-80 md:opacity-65 group-hover:opacity-100 hover:bg-secondary text-muted-foreground hover:text-foreground shrink-0"
              onClick={() => setIsSelecting(true)}
            >
              <Settings className="w-4 h-4" />
            </Button>
          </div>

          <Button 
            size="sm"
            variant="outline"
            disabled={!attendant.avatar || attendant.name === "Selecionar Atendente"}
            title="Envia imediatamente no WhatsApp uma apresentação com sua foto"
            className="w-full h-8 text-[11px] font-semibold gap-1.5 border-primary/30 text-primary hover:bg-primary/10"
            onClick={() => onSendMessage(welcomeMessage, { type: 'image', url: attendant.avatar })}
          >
            <Send className="w-3.5 h-3.5" />
            Enviar Saudação no WhatsApp
          </Button>
        </CardContent>
      </Card>

      {/* Modal de Seleção de Atendente */}
      <AnimatePresence>
        {isSelecting && (
          <motion.div 
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 bg-black/60 backdrop-blur-sm z-[60] flex items-center justify-center p-4"
            onClick={() => setIsSelecting(false)}
          >
            <motion.div 
              initial={{ scale: 0.95, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.95, opacity: 0 }}
              className="bg-card text-card-foreground border border-border rounded-2xl w-full max-w-sm overflow-hidden shadow-2xl flex flex-col max-h-[80vh]"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="bg-muted/40 border-b border-border/80 p-5 text-center relative">
                <button 
                  type="button"
                  aria-label="Fechar seleção de atendente"
                  className="absolute top-3 right-3 inline-flex h-9 w-9 items-center justify-center rounded-lg text-muted-foreground hover:text-foreground hover:bg-secondary transition-colors touch-manipulation"
                  onClick={() => setIsSelecting(false)}
                >
                  <X className="w-4 h-4" />
                </button>
                <div className="w-11 h-11 bg-primary/15 rounded-full flex items-center justify-center mx-auto mb-2.5">
                  <Users className="w-5 h-5 text-primary" />
                </div>
                <h2 className="text-base font-bold text-foreground">Quem está atendendo?</h2>
                <p className="text-xs text-muted-foreground mt-0.5">Selecione seu perfil de atendimento</p>
              </div>

              <div className="p-4 overflow-y-auto space-y-2">
                {allAttendants.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    className={`w-full flex items-center gap-3.5 p-3 rounded-xl border transition-all text-left ${
                      attendant.id === p.id 
                        ? 'border-primary bg-primary/10 shadow-sm' 
                        : 'border-border/70 hover:border-primary/40 hover:bg-secondary/60'
                    }`}
                    onClick={() => selectProfile(p)}
                  >
                    <Avatar className="w-10 h-10 border border-border/70 shadow-sm">
                      <AvatarImage src={p.avatar} />
                      <AvatarFallback className="bg-muted text-muted-foreground font-bold">{p.name[0]}</AvatarFallback>
                    </Avatar>
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-bold text-foreground truncate">{p.name}</p>
                      <p className="text-[10px] text-muted-foreground uppercase font-medium truncate">{p.role}</p>
                    </div>
                    {attendant.id === p.id && <Check className="w-4 h-4 text-primary shrink-0" />}
                  </button>
                ))}

                {allAttendants.length === 0 && (
                  <div className="text-center py-8">
                    <p className="text-sm text-muted-foreground italic">Nenhum atendente cadastrado.</p>
                    <p className="text-xs text-muted-foreground/80 mt-1">Peça ao Admin para cadastrar em Configurações.</p>
                  </div>
                )}
              </div>
              
              <div className="p-4 bg-muted/30 border-t border-border/80">
                <Button variant="outline" className="w-full" onClick={() => setIsSelecting(false)}>
                  Fechar
                </Button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

const AttendantCard = React.memo(AttendantCardInner);
export default AttendantCard;
