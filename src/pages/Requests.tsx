import React, { useEffect, useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { CheckCircle, XCircle, Clock, Filter, MessageCircle, Eye, Loader2, Inbox } from '@/components/icons';
import { collection, doc, onSnapshot, serverTimestamp, updateDoc } from 'firebase/firestore';
import { db } from '@/config/firebase';
import { toast } from 'sonner';
import UserDetailsModal from '@/components/UserDetailsModal';
import ISPFYPreRegistrationForm from '@/components/ISPFYPreRegistrationForm';
import type { Request } from '@/types/dashboard';

function parseFirestoreDate(raw: any): Date {
  if (!raw) return new Date();
  if (typeof raw?.toDate === 'function') return raw.toDate();
  if (typeof raw?.seconds === 'number') return new Date(raw.seconds * 1000);
  const parsed = new Date(raw);
  return Number.isNaN(parsed.getTime()) ? new Date() : parsed;
}

export default function Requests() {
  const [requests, setRequests] = useState<Request[]>([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [selectedUser, setSelectedUser] = useState<Request | null>(null);

  useEffect(() => {
    const unsub = onSnapshot(
      collection(db, 'registrations'),
      (snapshot) => {
        const mapped: Request[] = snapshot.docs
          .map((docSnap) => {
            const data = docSnap.data() || {};
            const rawStatus = String(data.status || 'pending').toLowerCase();
            const status: Request['status'] =
              rawStatus === 'approved' || rawStatus === 'aprovado'
                ? 'approved'
                : rawStatus === 'rejected' || rawStatus === 'rejeitado'
                  ? 'rejected'
                  : 'pending';

            const planLabel = String(data.plano || data.plan || '').trim();
            const fullName = String(data.nome || data.name || data.user || 'Cliente via App').trim();
            const fullAddress = [data.endereco, data.numero, data.complemento]
              .map((v) => String(v || '').trim())
              .filter(Boolean)
              .join(', ');

            const summaryParts = [
              planLabel ? `Plano solicitado: ${planLabel}` : null,
              data.vencimento ? `Vencimento: dia ${data.vencimento}` : null,
              data.bairro ? `Bairro: ${data.bairro}` : null,
              data.wifiName ? `Wi-Fi desejado: ${data.wifiName}` : null,
            ].filter(Boolean);

            return {
              id: docSnap.id,
              title: String(
                data.title ||
                  (planLabel ? `Assinatura via App: ${planLabel}` : 'Solicitação via App')
              ),
              description:
                String(data.description || '').trim() ||
                summaryParts.join(' • ') ||
                'Nova solicitação enviada pelo formulário do aplicativo.',
              status,
              user: fullName,
              createdAt: parseFirestoreDate(data.timestamp || data.createdAt),
              priority:
                data.priority === 'low' || data.priority === 'medium' ? data.priority : 'high',
              userDetails: {
                name: fullName,
                email: String(data.email || ''),
                phone: String(data.telefone || data.phone || ''),
                cpf: String(data.cpf || ''),
                cep: String(data.cep || ''),
                address: fullAddress,
                bairro: String(data.bairro || ''),
                city: String(data.cidade || data.city || ''),
                state: String(data.estado || data.state || ''),
              },
            };
          })
          .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());

        setRequests(mapped);
        setLoading(false);
      },
      (err) => {
        console.error('Erro ao carregar solicitações:', err);
        setLoading(false);
        toast.error('Não foi possível carregar as solicitações.');
      }
    );

    return () => unsub();
  }, []);

  const handleStatusChange = async (requestId: string, newStatus: 'approved' | 'rejected') => {
    try {
      await updateDoc(doc(db, 'registrations', requestId), {
        status: newStatus,
        updatedAt: serverTimestamp(),
      });
      toast.success(
        newStatus === 'approved' ? 'Solicitação aprovada!' : 'Solicitação rejeitada!'
      );
    } catch (error) {
      console.error('Erro ao atualizar status da solicitação:', error);
      toast.error('Erro ao atualizar status da solicitação.');
    }
  };

  const handleWhatsAppClick = (phone: string) => {
    const digits = phone.replace(/\D/g, '');
    if (!digits) {
      toast.error('Telefone não informado nesta solicitação.');
      return;
    }
    const finalDigits = digits.startsWith('55') || digits.length > 11 ? digits : `55${digits}`;
    window.open(`https://wa.me/${finalDigits}`, '_blank');
  };

  const filteredRequests = requests.filter(req => 
    statusFilter === 'all' || req.status === statusFilter
  );

  const getStatusIcon = (status: string) => {
    switch (status) {
      case 'approved':
        return <CheckCircle className="w-4 h-4 text-green-600" />;
      case 'rejected':
        return <XCircle className="w-4 h-4 text-red-600" />;
      default:
        return <Clock className="w-4 h-4 text-yellow-600" />;
    }
  };

  const getStatusColor = (status: string) => {
    switch (status) {
      case 'approved':
        return 'bg-green-100 text-green-800';
      case 'rejected':
        return 'bg-red-100 text-red-800';
      default:
        return 'bg-yellow-100 text-yellow-800';
    }
  };

  const getPriorityColor = (priority: string) => {
    switch (priority) {
      case 'high':
        return 'bg-red-100 text-red-800';
      case 'medium':
        return 'bg-orange-100 text-orange-800';
      default:
        return 'bg-gray-100 text-gray-800';
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-2xl font-bold text-foreground">Solicitações</h2>
          <p className="text-muted-foreground">Gerencie todas as solicitações dos usuários</p>
        </div>
        <div className="flex items-center gap-2">
          <Filter className="w-4 h-4 text-muted-foreground" />
          <Select value={statusFilter} onValueChange={setStatusFilter}>
            <SelectTrigger className="w-40">
              <SelectValue placeholder="Filtrar por status" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Todos</SelectItem>
              <SelectItem value="pending">Pendente</SelectItem>
              <SelectItem value="approved">Aprovado</SelectItem>
              <SelectItem value="rejected">Rejeitado</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </div>

      <div className="grid gap-6">
        {loading ? (
          <Card className="bg-card border-border">
            <CardContent className="flex items-center justify-center py-12 text-muted-foreground gap-2">
              <Loader2 className="w-5 h-5 animate-spin" />
              Carregando solicitações do aplicativo...
            </CardContent>
          </Card>
        ) : filteredRequests.length === 0 ? (
          <Card className="bg-card border-border">
            <CardContent className="flex flex-col items-center justify-center py-12 text-muted-foreground gap-2">
              <Inbox className="w-8 h-8 opacity-60" />
              <p className="text-sm font-medium">Nenhuma solicitação encontrada.</p>
            </CardContent>
          </Card>
        ) : (
          filteredRequests.map((request) => (
          <Card key={request.id} className="bg-card border-border shadow-sm hover:shadow-md transition-all text-card-foreground">
            <CardHeader>
              <div className="flex items-start justify-between">
                <div className="flex-1">
                  <CardTitle className="text-lg font-semibold text-foreground">
                    {request.title}
                  </CardTitle>
                  <div className="flex items-center gap-2 mt-2">
                    <Badge className={getPriorityColor(request.priority)}>
                      {request.priority === 'high' ? 'Alta' : 
                       request.priority === 'medium' ? 'Média' : 'Baixa'}
                    </Badge>
                    <Badge className={getStatusColor(request.status)} variant="outline">
                      <div className="flex items-center gap-1">
                        {getStatusIcon(request.status)}
                        {request.status === 'pending' ? 'Pendente' :
                         request.status === 'approved' ? 'Aprovado' : 'Rejeitado'}
                      </div>
                    </Badge>
                  </div>
                </div>
              </div>
            </CardHeader>
            <CardContent>
              <p className="text-muted-foreground mb-4">{request.description}</p>
              
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-sm text-muted-foreground">
                    Por: <span className="font-medium text-foreground">{request.user}</span>
                  </p>
                  <p className="text-sm text-muted-foreground">
                    {request.createdAt.toLocaleDateString('pt-BR')}
                  </p>
                </div>
                
                <div className="flex gap-2 items-center flex-wrap">
                  <Button
                    onClick={() => handleWhatsAppClick(request.userDetails.phone)}
                    size="sm"
                    variant="outline"
                    className="bg-green-500/10 border-green-500/30 text-green-600 dark:text-green-400 hover:bg-green-500/20"
                  >
                    <MessageCircle className="w-4 h-4 mr-1" />
                    WhatsApp
                  </Button>
                  
                  <Button
                    onClick={() => setSelectedUser(request)}
                    size="sm"
                    variant="outline"
                    className="bg-blue-500/10 border-blue-500/30 text-blue-600 dark:text-blue-400 hover:bg-blue-500/20"
                  >
                    <Eye className="w-4 h-4 mr-1" />
                    Detalhes
                  </Button>

                  <ISPFYPreRegistrationForm 
                    userDetails={request.userDetails}
                    requestId={request.id}
                  />
                  
                  {request.status === 'pending' && (
                    <>
                      <Button
                        onClick={() => handleStatusChange(request.id, 'approved')}
                        size="sm"
                        className="bg-green-600 hover:bg-green-700"
                      >
                        <CheckCircle className="w-4 h-4 mr-1" />
                        Aprovar
                      </Button>
                      <Button
                        onClick={() => handleStatusChange(request.id, 'rejected')}
                        size="sm"
                        variant="destructive"
                      >
                        <XCircle className="w-4 h-4 mr-1" />
                        Rejeitar
                      </Button>
                    </>
                  )}
                </div>
              </div>
            </CardContent>
          </Card>
        ))
        )}
      </div>

      {selectedUser && (
        <UserDetailsModal
          isOpen={!!selectedUser}
          onClose={() => setSelectedUser(null)}
          userDetails={selectedUser.userDetails}
        />
      )}
    </div>
  );
}
