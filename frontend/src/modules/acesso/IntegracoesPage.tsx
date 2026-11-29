import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Copy, KeyRound, Plug, Trash2 } from 'lucide-react'
import toast from 'react-hot-toast'
import { api } from '@/shared/api/axios'
import { usePermissao } from '@/shared/hooks/usePermissao'
import {
  Button, Card, ConfirmDialog, EmptyState, Field, LoadingState, Modal, PageHeader, StatusBadge, Table, TBody, TD, TH, THead, TR,
  baseInputClass,
} from '@/shared/components/ui'

interface Chave {
  id: number
  nome: string
  prefixo: string
  criadaEm: string
  ultimoUso: string | null
  revogadaEm: string | null
}

const dataHora = (v: string | null) => (v ? new Date(v).toLocaleString('pt-BR') : '—')

/**
 * Chaves de API de leitura para sistemas de indicadores (SysAnalytics). A chave só lê vendas, clientes e
 * contas DESTA empresa e não serve para entrar no sistema. O segredo aparece uma única vez.
 */
export default function IntegracoesPage() {
  const qc = useQueryClient()
  const { pode } = usePermissao()
  const podeEditar = pode('USUARIOS', 'editar')
  const [nome, setNome] = useState('SysAnalytics')
  const [segredo, setSegredo] = useState<string | null>(null)
  const [revogando, setRevogando] = useState<Chave | null>(null)

  const { data: chaves = [], isLoading } = useQuery<Chave[]>({
    queryKey: ['integracao-chaves'],
    queryFn: () => api.get('/integracao/chaves').then(r => r.data),
  })

  const criar = useMutation({
    mutationFn: () => api.post<{ chave: Chave; segredo: string }>('/integracao/chaves', { nome }).then(r => r.data),
    onSuccess: r => {
      setSegredo(r.segredo)
      qc.invalidateQueries({ queryKey: ['integracao-chaves'] })
    },
  })

  const revogar = useMutation({
    mutationFn: (id: number) => api.delete(`/integracao/chaves/${id}`),
    onSuccess: () => {
      setRevogando(null)
      toast.success('Chave revogada: o sistema que a usava para de receber dados.')
      qc.invalidateQueries({ queryKey: ['integracao-chaves'] })
    },
  })

  async function copiar() {
    if (!segredo) return
    try {
      await navigator.clipboard.writeText(segredo)
      toast.success('Chave copiada.')
    } catch {
      toast.error('Não deu para copiar: selecione o texto e copie manualmente.')
    }
  }

  return (
    <div className="p-4 sm:p-6 space-y-5">
      <PageHeader
        title="Integrações"
        subtitle="Chaves para o SysAnalytics mostrar os indicadores desta empresa em tempo real"
      />

      {podeEditar && (
        <Card padding="md" className="space-y-3">
          <p className="text-sm text-gray-600">
            A chave só <strong>lê</strong> vendas, clientes, contas a receber e a pagar desta empresa; não entra no sistema
            nem altera nada. Cole-a no SysAnalytics, em Administração → Integrações.
          </p>
          <div className="flex flex-wrap items-end gap-3">
            <Field label="Nome da chave" htmlFor="integracao-nome" className="w-64">
              <input id="integracao-nome" value={nome} maxLength={80} onChange={e => setNome(e.target.value)} className={baseInputClass} />
            </Field>
            <Button variant="primary" loading={criar.isPending} disabled={nome.trim().length < 3} onClick={() => criar.mutate()}>
              <KeyRound size={16} /> Criar chave
            </Button>
          </div>
        </Card>
      )}

      <Card padding="md">
        {isLoading ? <LoadingState /> : chaves.length === 0 ? (
          <EmptyState>Nenhuma chave criada.</EmptyState>
        ) : (
          <Table>
            <THead>
              <TH>Nome</TH><TH>Chave</TH><TH>Criada em</TH><TH>Último uso</TH><TH>Situação</TH><TH />
            </THead>
            <TBody>
              {chaves.map(c => (
                <TR key={c.id}>
                  <TD><span className="inline-flex items-center gap-1.5"><Plug size={14} className="text-gray-400" />{c.nome}</span></TD>
                  <TD className="font-mono text-xs">{c.prefixo}…</TD>
                  <TD>{dataHora(c.criadaEm)}</TD>
                  <TD>{dataHora(c.ultimoUso)}</TD>
                  <TD>
                    {c.revogadaEm
                      ? <StatusBadge tone="neutral">Revogada</StatusBadge>
                      : <StatusBadge tone="success">Ativa</StatusBadge>}
                  </TD>
                  <TD align="right">
                    {podeEditar && !c.revogadaEm && (
                      <Button size="sm" variant="secondary" onClick={() => setRevogando(c)}>
                        <Trash2 size={14} /> Revogar
                      </Button>
                    )}
                  </TD>
                </TR>
              ))}
            </TBody>
          </Table>
        )}
      </Card>

      {segredo && (
        <Modal title="Chave criada" onClose={() => setSegredo(null)}
               footer={<Button variant="primary" onClick={() => setSegredo(null)}>Já guardei</Button>}>
          <div className="space-y-3">
            <p className="text-sm text-gray-600">
              Copie agora: por segurança, <strong>ela não aparece de novo</strong>. Se perder, revogue e crie outra.
              Não envie por e-mail ou chat; cole direto no SysAnalytics.
            </p>
            <div className="flex gap-2">
              <input readOnly value={segredo} aria-label="Chave de integração" onFocus={e => e.target.select()}
                     className={`${baseInputClass} font-mono text-xs`} />
              <Button variant="secondary" onClick={copiar}><Copy size={14} /> Copiar</Button>
            </div>
          </div>
        </Modal>
      )}

      {revogando && (
        <ConfirmDialog
          title={`Revogar a chave "${revogando.nome}"?`}
          message="O sistema que usa esta chave deixa de receber dados na hora. Não dá para desfazer."
          confirmLabel="Revogar"
          confirmVariant="danger"
          loading={revogar.isPending}
          onConfirm={() => revogar.mutate(revogando.id)}
          onCancel={() => setRevogando(null)}
        />
      )}
    </div>
  )
}
