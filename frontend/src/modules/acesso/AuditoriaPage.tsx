import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Filter, Plus, Pencil, Trash2 } from 'lucide-react'
import { api } from '@/shared/api/axios'
import type { LogAuditoria, ModuloInfo, Usuario } from '@/types/acesso'
import { PageHeader, Card, StatusBadge, Field, EmptyState, LoadingState, Paginacao, FilterTabs } from '@/shared/components/ui'
import TicketsSaidaRelatorio from './TicketsSaidaRelatorio'
import { usePaginacao } from '@/shared/hooks/usePaginacao'
import type { BadgeTone } from '@/shared/components/ui'
import { hojeISO } from '@/shared/utils/data'
import { usePermissao } from '@/shared/hooks/usePermissao'

const hoje = hojeISO()
const seteDiasAtras = hojeISO(-7)

// Criar = positivo; Editar = neutro/informativo; Excluir = negativo/atenção.
const acaoConfig: Record<string, { label: string; tone: BadgeTone; icone: typeof Plus }> = {
  CRIAR:   { label: 'Criou',    tone: 'success', icone: Plus },
  EDITAR:  { label: 'Editou',   tone: 'info',    icone: Pencil },
  EXCLUIR: { label: 'Excluiu',  tone: 'danger',  icone: Trash2 },
}

const selectClass = 'border border-gray-300 rounded-lg px-3 py-1.5 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-primary-500'

export default function AuditoriaPage() {
  const { sessao } = usePermissao()
  const [aba, setAba] = useState<'acoes' | 'tickets'>('acoes')
  const [filtroInicio, setFiltroInicio]     = useState(seteDiasAtras)
  const [filtroFim, setFiltroFim]           = useState(hoje)
  const [filtroModulo, setFiltroModulo]     = useState('')
  const [filtroAcao, setFiltroAcao]         = useState('')
  const [filtroUsuarioId, setFiltroUsuarioId] = useState('')

  const { data: modulos = [] } = useQuery<ModuloInfo[]>({
    queryKey: ['modulos'],
    queryFn: () => api.get('/perfis/modulos').then(r => r.data),
  })
  const rotuloDoModulo = (nome: string) => modulos.find(m => m.nome === nome)?.rotulo ?? nome

  const { data: usuarios = [] } = useQuery<Usuario[]>({
    queryKey: ['usuarios'],
    queryFn: () => api.get('/usuarios').then(r => r.data),
  })
  // O backend só devolve as ações do SUPER_ADMIN para outro SUPER_ADMIN; aqui ele sai também do filtro
  const usuariosFiltro = sessao?.superAdmin ? usuarios : usuarios.filter(u => !u.perfil?.superAdmin)

  const { data: logs = [], isLoading } = useQuery<LogAuditoria[]>({
    queryKey: ['auditoria', filtroInicio, filtroFim, filtroModulo, filtroAcao, filtroUsuarioId],
    queryFn: () => api.get('/auditoria', {
      params: {
        inicio: filtroInicio || undefined,
        fim: filtroFim || undefined,
        modulo: filtroModulo || undefined,
        acao: filtroAcao || undefined,
        usuarioId: filtroUsuarioId || undefined,
      },
    }).then(r => r.data),
  })
  const pag = usePaginacao(logs, [filtroInicio, filtroFim, filtroModulo, filtroAcao, filtroUsuarioId].join('|'))

  return (
    <div className="p-4 sm:p-6">
      <PageHeader title="Auditoria" subtitle="Histórico de ações administrativas e tickets de saída" />

      <div className="mb-4 flex flex-wrap gap-2">
        <FilterTabs
          options={[
            { value: 'acoes', label: 'REGISTRO DE AÇÕES' },
            { value: 'tickets', label: 'TICKETS DE SAÍDA' },
          ]}
          value={aba}
          onChange={v => setAba(v as 'acoes' | 'tickets')}
        />
      </div>

      {aba === 'tickets' ? <TicketsSaidaRelatorio /> : (<>

      {/* Filtros */}
      <Card padding="sm" className="mb-4 flex flex-wrap items-end gap-3">
        <Filter size={16} className="text-gray-400 mb-2" />
        <Field label="De">
          <input type="date" value={filtroInicio} onChange={e => setFiltroInicio(e.target.value)} className={selectClass} />
        </Field>
        <Field label="Até">
          <input type="date" value={filtroFim} onChange={e => setFiltroFim(e.target.value)} className={selectClass} />
        </Field>
        <Field label="Módulo">
          <select value={filtroModulo} onChange={e => setFiltroModulo(e.target.value)} className={`${selectClass} min-w-[160px]`}>
            <option value="">Todos</option>
            {modulos.map(m => <option key={m.nome} value={m.nome}>{m.rotulo}</option>)}
          </select>
        </Field>
        <Field label="Ação">
          <select value={filtroAcao} onChange={e => setFiltroAcao(e.target.value)} className={selectClass}>
            <option value="">Todas</option>
            <option value="CRIAR">Criou</option>
            <option value="EDITAR">Editou</option>
            <option value="EXCLUIR">Excluiu</option>
          </select>
        </Field>
        <Field label="Usuário">
          <select value={filtroUsuarioId} onChange={e => setFiltroUsuarioId(e.target.value)} className={`${selectClass} min-w-[160px]`}>
            <option value="">Todos</option>
            {usuariosFiltro.map(u => <option key={u.id} value={u.id}>{u.nome}</option>)}
          </select>
        </Field>
      </Card>

      {/* Lista */}
      <Card padding="none" className="overflow-hidden">
        {isLoading ? (
          <LoadingState />
        ) : (
          <table className="w-full text-sm">
            <thead className="bg-gray-50 border-b">
              <tr>
                <th className="px-4 py-3 text-left text-xs font-semibold text-gray-500 uppercase tracking-wide">Quando</th>
                <th className="px-4 py-3 text-left text-xs font-semibold text-gray-500 uppercase tracking-wide">Usuário</th>
                <th className="px-4 py-3 text-left text-xs font-semibold text-gray-500 uppercase tracking-wide">Módulo</th>
                <th className="px-4 py-3 text-center text-xs font-semibold text-gray-500 uppercase tracking-wide">Ação</th>
                <th className="px-4 py-3 text-left text-xs font-semibold text-gray-500 uppercase tracking-wide">O quê</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {pag.itens.map(l => {
                const cfg = acaoConfig[l.acao] ?? acaoConfig.EDITAR
                const Icone = cfg.icone
                return (
                  <tr key={l.id} className="hover:bg-gray-50">
                    <td className="px-4 py-3 text-gray-500 text-xs whitespace-nowrap">
                      {new Date(l.criadoEm).toLocaleString('pt-BR', {
                        day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit',
                      })}
                    </td>
                    <td className="px-4 py-3">
                      <span className="font-medium">{l.nomeUsuario}</span>
                      {l.perfilUsuario && (
                        <span className="text-xs text-gray-400 ml-1.5">({l.perfilUsuario})</span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-gray-600">{rotuloDoModulo(l.modulo)}</td>
                    <td className="px-4 py-3 text-center">
                      <StatusBadge tone={cfg.tone}>
                        <span className="flex items-center gap-1"><Icone size={11} /> {cfg.label}</span>
                      </StatusBadge>
                    </td>
                    <td className="px-4 py-3 text-gray-600 text-xs break-words min-w-[260px] max-w-xl">{l.descricao ?? '—'}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        )}
        {!isLoading && logs.length === 0 && (
          <EmptyState>Nenhuma ação registrada para os filtros selecionados.</EmptyState>
        )}
        {!isLoading && <Paginacao paginacao={pag} rotulo="registros" />}
      </Card>
      </>)}
    </div>
  )
}