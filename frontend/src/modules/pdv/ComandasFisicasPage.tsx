import { useState } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { FileDown, Plus } from 'lucide-react'
import toast from 'react-hot-toast'
import { api } from '@/shared/api/axios'
import { usePermissao } from '@/shared/hooks/usePermissao'
import { useFuncionalidade } from '@/shared/hooks/useFuncionalidade'
import {
  PageHeader, Card, Button, StatusBadge, Field, baseInputClass, FilterTabs,
  Table, THead, TH, TBody, TR, TD, EmptyState, LoadingState, Paginacao,
} from '@/shared/components/ui'
import { usePaginacao } from '@/shared/hooks/usePaginacao'
import type { BadgeTone } from '@/shared/components/ui'
import type { ComandaFisica, LoteComanda } from './comandaFisica/codigo'

type Layout = 'CARTAO' | 'ETIQUETA'
type Filtro = 'TODAS' | ComandaFisica['situacao']

const SITUACAO: Record<ComandaFisica['situacao'], { rotulo: string; tom: BadgeTone }> = {
  LIVRE:   { rotulo: 'Livre',   tom: 'success' },
  EM_USO:  { rotulo: 'Em uso',  tom: 'info' },
  INATIVA: { rotulo: 'Inativa', tom: 'danger' },
}

const CHAVE_TITULO = 'comandas-fisicas.titulo'
const dataHora = (iso: string) => new Date(iso).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })

/**
 * Cartões de comanda física com código de barras (Code 128). Gera lotes, imprime em PDF e mostra
 * quais estão livres ou em uso. A abertura de comandas no PDV não muda: o cartão só identifica
 * uma comanda já aberta pelo "Nova Comanda".
 */
export default function ComandasFisicasPage() {
  const qc = useQueryClient()
  const { podeEditar } = usePermissao()
  const podeGerenciar = podeEditar('PDV')
  const ligada = useFuncionalidade('comanda-fisica')

  const [quantidade, setQuantidade] = useState(50)
  const [descricao, setDescricao] = useState('')
  const [titulo, setTitulo] = useState(() => localStorage.getItem(CHAVE_TITULO) ?? '')
  const [filtro, setFiltro] = useState<Filtro>('TODAS')
  const [baixando, setBaixando] = useState<string | null>(null)

  const { data: lotes = [], isLoading: carregandoLotes } = useQuery<LoteComanda[]>({
    queryKey: ['comandas-fisicas-lotes'],
    queryFn: () => api.get('/pdv/comandas-fisicas/lotes').then(r => r.data),
  })
  const { data: cartoes = [], isLoading: carregandoCartoes } = useQuery<ComandaFisica[]>({
    queryKey: ['comandas-fisicas'],
    queryFn: () => api.get('/pdv/comandas-fisicas').then(r => r.data),
    refetchInterval: 30_000,
  })

  const gerar = useMutation({
    mutationFn: () => api.post<LoteComanda>('/pdv/comandas-fisicas/lotes', {
      quantidade, descricao: descricao.trim() || null,
    }).then(r => r.data),
    onSuccess: lote => {
      toast.success(`Lote #${lote.id} gerado: ${lote.primeiroCodigo} a ${lote.ultimoCodigo}`)
      setDescricao('')
      qc.invalidateQueries({ queryKey: ['comandas-fisicas-lotes'] })
      qc.invalidateQueries({ queryKey: ['comandas-fisicas'] })
    },
  })

  const alterarAtiva = useMutation({
    mutationFn: ({ id, ativa }: { id: number; ativa: boolean }) =>
      api.put(`/pdv/comandas-fisicas/${id}/ativa`, null, { params: { ativa } }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['comandas-fisicas'] }),
  })

  /** Abre o PDF numa aba nova para imprimir; se o navegador bloquear, baixa o arquivo. */
  async function abrirPdf(lote: LoteComanda, layout: Layout) {
    const chave = `${lote.id}-${layout}`
    setBaixando(chave)
    localStorage.setItem(CHAVE_TITULO, titulo)
    const aba = window.open('', '_blank')
    try {
      const r = await api.get(`/pdv/comandas-fisicas/lotes/${lote.id}/pdf`, {
        params: { layout, titulo: titulo.trim() || undefined }, responseType: 'blob', silent: true,
      } as never) as { data: Blob }
      const url = URL.createObjectURL(new Blob([r.data], { type: 'application/pdf' }))
      if (aba) {
        aba.location.href = url
      } else {
        const a = document.createElement('a')
        a.href = url
        a.download = `comandas-lote-${lote.id}-${layout.toLowerCase()}.pdf`
        a.click()
      }
      setTimeout(() => URL.revokeObjectURL(url), 60_000)
    } catch {
      aba?.close()
      toast.error('Não foi possível gerar o PDF.')
    } finally {
      setBaixando(null)
    }
  }

  const visiveis = filtro === 'TODAS' ? cartoes : cartoes.filter(c => c.situacao === filtro)
  const contagem = (s: ComandaFisica['situacao']) => cartoes.filter(c => c.situacao === s).length
  const pagLotes = usePaginacao(lotes)
  const pagCartoes = usePaginacao(visiveis, filtro)

  return (
    <div className="p-4 sm:p-6 space-y-6">
      <PageHeader
        title="Comandas físicas"
        subtitle="Cartões com código de barras para identificar comandas no balcão e no caixa"
      />

      {!ligada && (
        <Card>
          <p className="text-sm text-warning-700">
            A funcionalidade <strong>comanda-fisica</strong> está desligada: o PDV não reconhece os cartões.
            Os lotes podem ser gerados e impressos mesmo assim.
          </p>
        </Card>
      )}

      <Card>
        <div className="text-sm text-gray-600 space-y-1">
          <p><strong>Como usar:</strong> abra a comanda no PDV pelo <em>Nova Comanda</em>, como sempre, e bipe um cartão livre para vinculá-lo.</p>
          <p>No balcão, bipe o cartão para lançar os produtos na comanda dele. No caixa, bipe o cartão para trazer a comanda e receber (F3 também abre a leitura).</p>
          <p>Depois do pagamento (ou do cancelamento) o cartão fica livre para a próxima comanda.</p>
        </div>
      </Card>

      {podeGerenciar && (
        <Card>
          <h2 className="font-semibold mb-3">Gerar lote</h2>
          <div className="grid gap-3 sm:grid-cols-[140px_1fr_auto] items-end">
            <Field label="Quantidade (1 a 500)">
              <input type="number" min={1} max={500} value={quantidade}
                onChange={e => setQuantidade(Math.max(0, Math.min(500, Number(e.target.value) || 0)))}
                className={baseInputClass} />
            </Field>
            <Field label="Descrição (opcional)">
              <input value={descricao} maxLength={100} onChange={e => setDescricao(e.target.value)}
                placeholder="Ex.: Cartões do balcão" className={baseInputClass} />
            </Field>
            <Button onClick={() => gerar.mutate()} loading={gerar.isPending} disabled={quantidade < 1}>
              <Plus size={16} /> Gerar
            </Button>
          </div>
        </Card>
      )}

      <Card padding="none" className="overflow-hidden">
        <div className="p-4 flex flex-wrap items-end justify-between gap-3">
          <h2 className="font-semibold">Lotes</h2>
          <Field label="Título impresso no cartão (opcional)" className="w-full sm:w-80">
            <input value={titulo} maxLength={40} onChange={e => setTitulo(e.target.value)}
              placeholder="COMANDA" className={baseInputClass} />
          </Field>
        </div>
        {carregandoLotes ? <LoadingState /> : lotes.length === 0 ? (
          <EmptyState>Nenhum lote gerado ainda.</EmptyState>
        ) : (
          <Table>
            <THead>
              <tr>
                <TH>Lote</TH><TH>Descrição</TH><TH>Códigos</TH><TH align="right">Qtd.</TH><TH>Gerado em</TH><TH align="right">Imprimir</TH>
              </tr>
            </THead>
            <TBody>
              {pagLotes.itens.map(l => (
                <TR key={l.id}>
                  <TD>#{l.id}</TD>
                  <TD>{l.descricao ?? '—'}</TD>
                  <TD className="font-mono text-xs">{l.primeiroCodigo} a {l.ultimoCodigo}</TD>
                  <TD align="right">{l.quantidade}</TD>
                  <TD>{dataHora(l.criadoEm)}</TD>
                  <TD align="right">
                    <div className="flex justify-end gap-2">
                      <Button size="sm" variant="secondary" loading={baixando === `${l.id}-CARTAO`}
                        onClick={() => abrirPdf(l, 'CARTAO')} title="Cartões 85,6 × 54 mm, 10 por folha A4, com linha de corte">
                        <FileDown size={14} /> Cartões
                      </Button>
                      <Button size="sm" variant="secondary" loading={baixando === `${l.id}-ETIQUETA`}
                        onClick={() => abrirPdf(l, 'ETIQUETA')} title="Etiquetas 63,5 × 38,1 mm, 21 por folha (Pimaco A4256)">
                        <FileDown size={14} /> Etiquetas
                      </Button>
                    </div>
                  </TD>
                </TR>
              ))}
            </TBody>
          </Table>
        )}
        <Paginacao paginacao={pagLotes} rotulo="lotes" />
      </Card>

      <Card padding="none" className="overflow-hidden">
        <div className="p-4 flex flex-wrap items-center justify-between gap-3">
          <h2 className="font-semibold">Cartões</h2>
          <div className="flex flex-wrap gap-2">
            <FilterTabs<Filtro>
              value={filtro}
              onChange={setFiltro}
              options={[
                { value: 'TODAS', label: `Todos (${cartoes.length})` },
                { value: 'LIVRE', label: `Livres (${contagem('LIVRE')})` },
                { value: 'EM_USO', label: `Em uso (${contagem('EM_USO')})` },
                { value: 'INATIVA', label: `Inativos (${contagem('INATIVA')})` },
              ]}
            />
          </div>
        </div>
        {carregandoCartoes ? <LoadingState /> : visiveis.length === 0 ? (
          <EmptyState>Nenhum cartão aqui.</EmptyState>
        ) : (
          <Table>
            <THead>
              <tr>
                <TH>Código</TH><TH>Lote</TH><TH>Situação</TH><TH>Comanda</TH>
                {podeGerenciar && <TH align="right">Ação</TH>}
              </tr>
            </THead>
            <TBody>
              {pagCartoes.itens.map(c => (
                <TR key={c.id}>
                  <TD className="font-mono">{c.codigo}</TD>
                  <TD>#{c.loteId}</TD>
                  <TD><StatusBadge tone={SITUACAO[c.situacao].tom}>{SITUACAO[c.situacao].rotulo}</StatusBadge></TD>
                  <TD>{c.vendaId ? `#${c.vendaId}` : '—'}</TD>
                  {podeGerenciar && (
                    <TD align="right">
                      {c.ativa ? (
                        <Button size="sm" variant="ghost" disabled={c.situacao === 'EM_USO' || alterarAtiva.isPending}
                          title={c.situacao === 'EM_USO' ? 'Em uso: finalize a comanda antes' : 'Cartão perdido ou danificado'}
                          onClick={() => alterarAtiva.mutate({ id: c.id, ativa: false })}>
                          Inativar
                        </Button>
                      ) : (
                        <Button size="sm" variant="ghost" disabled={alterarAtiva.isPending}
                          onClick={() => alterarAtiva.mutate({ id: c.id, ativa: true })}>
                          Reativar
                        </Button>
                      )}
                    </TD>
                  )}
                </TR>
              ))}
            </TBody>
          </Table>
        )}
        <Paginacao paginacao={pagCartoes} rotulo="cartões" />
      </Card>
    </div>
  )
}
