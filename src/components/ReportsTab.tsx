import { useMemo, useState } from 'react';
import { BarChart3, Download, ArrowUpRight } from 'lucide-react';
import {
  toTimestampMs,
  type AIAgent,
  type AILeadSession,
  type Campaign,
  type Lead,
  type MessageLog,
  type MessageTemplate,
  type WorkspaceTab,
} from '../types';
import {
  Badge,
  Button,
  Card,
  EmptyState,
  KpiCard,
  PageHeader,
  Table,
  TableBody,
  TableContainer,
  TableHead,
  TableRow,
  Td,
  Th,
} from './ui';

interface ReportsTabProps {
  campaigns: Campaign[];
  leads: Lead[];
  messages: MessageLog[];
  aiAgents: AIAgent[];
  aiLeadSessions: AILeadSession[];
  templates: MessageTemplate[];
  isEscala: boolean;
  onNavigate: (tab: WorkspaceTab) => void;
}

type ReportRange = '7' | '30' | 'all';

export function ReportsTab({
  campaigns,
  leads,
  messages,
  aiAgents,
  aiLeadSessions,
  templates,
  isEscala,
  onNavigate,
}: ReportsTabProps) {
  const [range, setRange] = useState<ReportRange>('30');

  const cutoffMs = useMemo(() => {
    if (range === 'all') return 0;
    return Date.now() - Number(range) * 24 * 60 * 60 * 1000;
  }, [range]);

  const filteredMessages = useMemo(
    () =>
      cutoffMs === 0
        ? messages
        : messages.filter((m) => toTimestampMs(m.createdAt) >= cutoffMs),
    [messages, cutoffMs]
  );

  const summary = useMemo(() => {
    const sent = filteredMessages.filter((m) => m.direction === 'outbound' && m.status !== 'failed').length;
    const delivered = filteredMessages.filter(
      (m) => m.direction === 'outbound' && (m.status === 'delivered' || m.status === 'read')
    ).length;
    const failed = filteredMessages.filter((m) => m.direction === 'outbound' && m.status === 'failed').length;
    const rejected = filteredMessages.filter((m) => m.direction === 'outbound' && m.status === 'rejected').length;
    const replies = filteredMessages.filter((m) => m.direction === 'inbound').length;
    const sales = aiLeadSessions.filter(
      (s) =>
        (s.saleCompleted || s.status === 'converted' || s.salesStage === 'venda_concluida') &&
        (cutoffMs === 0 || toTimestampMs(s.updatedAt || s.createdAt) >= cutoffMs)
    ).length;
    const replyRate = sent > 0 ? Math.round((replies / sent) * 1000) / 10 : 0;
    const deliveryRate = sent > 0 ? Math.round((delivered / sent) * 1000) / 10 : 0;
    return { sent, delivered, failed, rejected, replies, sales, replyRate, deliveryRate };
  }, [filteredMessages, aiLeadSessions, cutoffMs]);

  const campaignRows = useMemo(() => {
    return campaigns.map((camp) => {
      const campLogs = filteredMessages.filter((m) => m.campaignId === camp.id);
      const inboundPhones = new Set(
        aiLeadSessions.filter((s) => s.campaignId === camp.id).map((s) => s.phone.replace(/\D/g, ''))
      );
      const salesCount = aiLeadSessions.filter(
        (s) =>
          s.campaignId === camp.id &&
          (s.saleCompleted || s.status === 'converted' || s.salesStage === 'venda_concluida')
      ).length;
      const sent = camp.sentCount || campLogs.filter((m) => m.direction === 'outbound' && m.status !== 'failed').length;
      const delivered = camp.deliveredCount ?? campLogs.filter((m) => m.status === 'delivered' || m.status === 'read').length;
      const replies = inboundPhones.size;
      const replyRate = sent > 0 ? Math.round((replies / sent) * 1000) / 10 : 0;
      const agent = aiAgents.find((a) => a.id === camp.aiAgentId);

      return {
        id: camp.id,
        name: camp.name,
        status: camp.status,
        totalLeads: camp.totalLeads,
        sent,
        delivered,
        failed: camp.failedCount || 0,
        rejected: camp.rejectedCount ?? 0,
        replies,
        replyRate,
        salesCount,
        agentName: agent?.name || '—',
      };
    });
  }, [campaigns, filteredMessages, aiLeadSessions, aiAgents]);

  const agentRows = useMemo(() => {
    return aiAgents.map((agent) => {
      const sessions = aiLeadSessions.filter((s) => s.agentId === agent.id);
      const interested = sessions.filter((s) =>
        ['interesse', 'proposta', 'fechamento', 'venda_concluida'].includes(s.salesStage)
      ).length;
      const sales = sessions.filter(
        (s) => s.saleCompleted || s.status === 'converted' || s.salesStage === 'venda_concluida'
      ).length;
      const totalReplies = sessions.reduce((acc, s) => acc + (s.aiRepliesCount || 0), 0);
      return {
        id: agent.id,
        name: agent.name,
        enabled: agent.enabled && !agent.pausedManually,
        sessionsCount: sessions.length,
        interested,
        sales,
        totalReplies,
        conversion: sessions.length > 0 ? Math.round((sales / sessions.length) * 1000) / 10 : 0,
      };
    });
  }, [aiAgents, aiLeadSessions]);

  function exportCsv() {
    const header = [
      'Campanha',
      'Status',
      'Total Leads',
      'Enviadas',
      'Entregues',
      'Falhas',
      'Rejeitadas',
      'Respostas',
      'Taxa Resposta (%)',
      'Vendas',
      'Agente IA',
    ];
    const rows = campaignRows.map((r) => [
      `"${r.name.replace(/"/g, '""')}"`,
      r.status,
      r.totalLeads,
      r.sent,
      r.delivered,
      r.failed,
      r.rejected,
      r.replies,
      r.replyRate,
      r.salesCount,
      `"${r.agentName.replace(/"/g, '""')}"`,
    ]);
    const csv = [header.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `outvance-relatorio-${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Relatórios"
        subtitle="Análise consolidada de entregas, respostas, modelos de envio e conversão por campanha."
        actions={
          <>
            <div className="inline-flex items-center rounded-[8px] border border-[#EAECF0] bg-white p-0.5 dark:border-slate-800 dark:bg-[#111622]">
              {(
                [
                  { id: '7', label: '7 dias' },
                  { id: '30', label: '30 dias' },
                  { id: 'all', label: 'Todo período' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setRange(opt.id)}
                  className={`cursor-pointer rounded-[6px] px-2.5 py-1 text-xs font-medium transition-colors ${
                    range === opt.id
                      ? 'bg-[#F2F4F7] text-[#101828] dark:bg-slate-800 dark:text-white'
                      : 'text-[#667085] hover:text-[#101828] dark:text-slate-400'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
            <Button variant="secondary" size="sm" onClick={exportCsv} disabled={campaignRows.length === 0}>
              <Download className="h-3.5 w-3.5" />
              Exportar CSV
            </Button>
          </>
        }
      />

      {/* Consolidated Period KPIs */}
      <div className="grid grid-cols-2 gap-3.5 sm:grid-cols-3 lg:grid-cols-6">
        <KpiCard label="Enviadas" value={summary.sent} description="No período" />
        <KpiCard
          label="Entregues"
          value={summary.delivered}
          description={`${summary.deliveryRate}% entrega`}
          tone="green"
        />
        <KpiCard
          label="Respostas"
          value={summary.replies}
          description={`${summary.replyRate}% taxa`}
          tone="blue"
        />
        <KpiCard
          label="Falhas / Rejeitadas"
          value={summary.failed + summary.rejected}
          description={`${summary.rejected} rejeitada(s)`}
          tone={summary.failed + summary.rejected > 0 ? 'red' : 'gray'}
        />
        <KpiCard label="Base de leads" value={leads.length} description={`${templates.length} modelo(s)`} />
        <KpiCard label="Vendas concluídas" value={summary.sales} description="Conversões" tone="green" />
      </div>

      {/* Campaign Performance Table */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold text-[#101828] dark:text-white">
            Desempenho por campanha
          </h2>
          <Button variant="ghost" size="xs" onClick={() => onNavigate('campaigns')}>
            <span>Ir para Campanhas</span>
            <ArrowUpRight className="h-3.5 w-3.5" />
          </Button>
        </div>

        {campaignRows.length === 0 ? (
          <EmptyState
            icon={<BarChart3 className="h-5 w-5" />}
            title="Nenhuma campanha registrada"
            description="Crie sua primeira campanha no Disparador para acompanhar métricas detalhadas de entrega e resposta."
            action={
              <Button variant="primary" size="sm" onClick={() => onNavigate('campaigns')}>
                Criar campanha
              </Button>
            }
          />
        ) : (
          <TableContainer>
            <Table>
              <TableHead>
                <tr>
                  <Th>Campanha</Th>
                  <Th>Status</Th>
                  <Th className="text-right">Enviadas</Th>
                  <Th className="text-right">Entregues</Th>
                  <Th className="text-right">Falhas</Th>
                  <Th className="text-right">Respostas</Th>
                  <Th className="text-right">Taxa resp.</Th>
                  <Th className="text-right">Vendas</Th>
                  <Th>Agente IA</Th>
                </tr>
              </TableHead>
              <TableBody>
                {campaignRows.map((row) => (
                  <TableRow key={row.id}>
                    <Td className="font-medium text-[#101828] dark:text-white">{row.name}</Td>
                    <Td>
                      <Badge
                        variant={
                          row.status === 'em_execucao'
                            ? 'green'
                            : row.status === 'pausada'
                              ? 'amber'
                              : row.status === 'erro'
                                ? 'red'
                                : 'gray'
                        }
                      >
                        {row.status}
                      </Badge>
                    </Td>
                    <Td className="text-right font-mono tabular-nums">{row.sent}</Td>
                    <Td className="text-right font-mono tabular-nums text-[#16A36A]">{row.delivered}</Td>
                    <Td className="text-right font-mono tabular-nums text-[#667085]">
                      {row.failed + row.rejected}
                    </Td>
                    <Td className="text-right font-mono tabular-nums">{row.replies}</Td>
                    <Td className="text-right font-mono tabular-nums">{row.replyRate}%</Td>
                    <Td className="text-right font-mono font-semibold tabular-nums text-[#101828] dark:text-white">
                      {row.salesCount}
                    </Td>
                    <Td className="text-xs text-[#667085] dark:text-slate-400">{row.agentName}</Td>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </TableContainer>
        )}
      </div>

      {/* Agent Performance (Plano Escala) */}
      {isEscala && agentRows.length > 0 && (
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-[#101828] dark:text-white">
              Desempenho por Agente IA
            </h2>
            <Button variant="ghost" size="xs" onClick={() => onNavigate('ai_agents')}>
              <span>Configurar agentes</span>
              <ArrowUpRight className="h-3.5 w-3.5" />
            </Button>
          </div>
          <TableContainer>
            <Table>
              <TableHead>
                <tr>
                  <Th>Agente</Th>
                  <Th>Estado</Th>
                  <Th className="text-right">Conversas</Th>
                  <Th className="text-right">Respostas IA</Th>
                  <Th className="text-right">Interessados</Th>
                  <Th className="text-right">Vendas</Th>
                  <Th className="text-right">Conversão</Th>
                </tr>
              </TableHead>
              <TableBody>
                {agentRows.map((a) => (
                  <TableRow key={a.id}>
                    <Td className="font-medium text-[#101828] dark:text-white">{a.name}</Td>
                    <Td>
                      <Badge variant={a.enabled ? 'green' : 'gray'}>
                        {a.enabled ? 'Ativo' : 'Pausado'}
                      </Badge>
                    </Td>
                    <Td className="text-right font-mono tabular-nums">{a.sessionsCount}</Td>
                    <Td className="text-right font-mono tabular-nums">{a.totalReplies}</Td>
                    <Td className="text-right font-mono tabular-nums">{a.interested}</Td>
                    <Td className="text-right font-mono font-semibold tabular-nums text-[#16A36A]">
                      {a.sales}
                    </Td>
                    <Td className="text-right font-mono tabular-nums">{a.conversion}%</Td>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </TableContainer>
        </div>
      )}

      {/* Template Summary Card */}
      <Card padding="none" className="overflow-hidden">
        <div className="flex items-center justify-between border-b border-[#EAECF0] px-5 py-3.5 dark:border-slate-800">
          <div>
            <h3 className="text-sm font-semibold text-[#101828] dark:text-white">
              Top modelos de envio
            </h3>
            <p className="text-xs text-[#667085] dark:text-slate-400">
              Desempenho real por resposta e conversão
            </p>
          </div>
          <Button variant="ghost" size="xs" onClick={() => onNavigate('templates')}>
            Biblioteca de modelos
          </Button>
        </div>
        {templates.length === 0 ? (
          <div className="p-6 text-center text-xs text-[#667085]">
            Nenhum modelo cadastrado ainda.
          </div>
        ) : (
          <div className="divide-y divide-[#EAECF0] dark:divide-slate-800">
            {templates.slice(0, 6).map((tpl) => (
              <div key={tpl.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3 text-xs">
                <div className="min-w-0">
                  <p className="font-medium text-[#101828] dark:text-white truncate">{tpl.name}</p>
                  <p className="text-[11px] text-[#667085]">{tpl.category}</p>
                </div>
                <div className="flex items-center gap-4 font-mono text-[11px] tabular-nums text-[#475467] dark:text-slate-300">
                  <span>Envios: {tpl.sentCount ?? 0}</span>
                  <span>Resp: {tpl.repliesCount ?? 0}</span>
                  <span className="text-[#16A36A] font-medium">Vendas: {tpl.salesCount ?? 0}</span>
                </div>
              </div>
            ))}
          </div>
        )}
      </Card>
    </div>
  );
}
