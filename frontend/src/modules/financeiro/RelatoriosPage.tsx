import { useMemo } from 'react'
import { useSearchParams } from 'react-router-dom'
import { PageHeader, Card, Field, baseInputClass } from '@/shared/components/ui'
import { usePermissao } from '@/shared/hooks/usePermissao'
import RelatorioEstoqueModal from '../produtos/components/RelatorioEstoqueModal'
import RelatorioValidadeModal from '../estoque/components/RelatorioValidadeModal'
import RelatorioPerdasModal from '../estoque/components/RelatorioPerdasModal'
import RelatorioComissoesModal from '../comissao/components/RelatorioComissoesModal'
import HistoricoPagamentosModal from './components/HistoricoPagamentosModal'
import DesempenhoRelatorio from './relatorios/DesempenhoRelatorio'
import PosicaoEstoqueRelatorio from './relatorios/PosicaoEstoqueRelatorio'
import ContasPagarPosicaoRelatorio from './relatorios/ContasPagarPosicaoRelatorio'
import ComprasFornecedorRelatorio from './relatorios/ComprasFornecedorRelatorio'
import HorariosRelatorio from './relatorios/HorariosRelatorio'
import CurvaAbcRelatorio from './relatorios/CurvaAbcRelatorio'
import MargemTipoRelatorio from './relatorios/MargemTipoRelatorio'
import OperadoresRelatorio from './relatorios/OperadoresRelatorio'
import FechamentosCaixaRelatorio from './relatorios/FechamentosCaixaRelatorio'
import InadimplenciaRelatorio from './relatorios/InadimplenciaRelatorio'
import FormasPagamentoRelatorio from './relatorios/FormasPagamentoRelatorio'
import ComparativoMensalRelatorio from './relatorios/ComparativoMensalRelatorio'
import ClientesRelatorio from './relatorios/ClientesRelatorio'
import DescontosCancelamentosRelatorio from './relatorios/DescontosCancelamentosRelatorio'
import ProdutosParadosRelatorio from './relatorios/ProdutosParadosRelatorio'
import { periodoPadrao } from './relatorios/PainelRelatorio'

type Grupo = 'Vendas e desempenho' | 'Produtos e margem' | 'Clientes' | 'Caixa e operadores' | 'Estoque' | 'Compras' | 'Financeiro'

interface Opcao {
  id: string
  grupo: Grupo
  titulo: string
  /** Módulo cujo acesso o relatório exige (as chamadas usam as permissões desse módulo). */
  modulo: string
  /** Relatórios que mostram quem fez (histórico de pagamentos, operadores, caixas): só administradores. */
  somenteAdmin?: boolean
  render: (periodo: { inicio: string; fim: string }) => JSX.Element
}

/**
 * Catálogo dos relatórios. Cada item só aparece para quem tem acesso ao módulo de origem —
 * os relatórios que já existem nas telas (Estoque, Validade, Perdas, Comissões, Histórico de
 * pagamentos) são os mesmos, reaproveitados aqui sem o modal.
 */
const OPCOES: Opcao[] = [
  { id: 'desempenho', grupo: 'Vendas e desempenho', titulo: 'Desempenho (vendas, margem e fluxo de caixa)', modulo: 'RELATORIOS',
    render: () => <DesempenhoRelatorio /> },
  { id: 'comparativo-mensal', grupo: 'Vendas e desempenho', titulo: 'Comparativo mensal (mês a mês e ano a ano)', modulo: 'RELATORIOS',
    render: () => <ComparativoMensalRelatorio /> },
  { id: 'formas-pagamento', grupo: 'Vendas e desempenho', titulo: 'Formas de pagamento, bandeiras e parcelas', modulo: 'RELATORIOS',
    render: () => <FormasPagamentoRelatorio /> },
  { id: 'descontos-cancelamentos', grupo: 'Vendas e desempenho', titulo: 'Descontos e cancelamentos', modulo: 'RELATORIOS',
    render: () => <DescontosCancelamentosRelatorio /> },
  { id: 'horarios', grupo: 'Vendas e desempenho', titulo: 'Vendas por horário e dia da semana', modulo: 'RELATORIOS',
    render: () => <HorariosRelatorio /> },
  { id: 'comissoes', grupo: 'Vendas e desempenho', titulo: 'Comissões', modulo: 'COMISSOES',
    render: p => <RelatorioComissoesModal embedded inicio={p.inicio} fim={p.fim} /> },

  { id: 'curva-abc', grupo: 'Produtos e margem', titulo: 'Curva ABC de produtos', modulo: 'RELATORIOS',
    render: () => <CurvaAbcRelatorio /> },
  { id: 'margem-tipo', grupo: 'Produtos e margem', titulo: 'Margem por tipo de produto', modulo: 'RELATORIOS',
    render: () => <MargemTipoRelatorio /> },
  { id: 'produtos-parados', grupo: 'Produtos e margem', titulo: 'Produtos parados (sem giro)', modulo: 'RELATORIOS',
    render: () => <ProdutosParadosRelatorio /> },

  // Mostram quem operou: só para quem vê a identificação dos usuários (o backend também exige)
  { id: 'operadores', grupo: 'Caixa e operadores', titulo: 'Vendas por operador (descontos e cancelamentos)', modulo: 'RELATORIOS',
    somenteAdmin: true, render: () => <OperadoresRelatorio /> },
  { id: 'fechamentos-caixa', grupo: 'Caixa e operadores', titulo: 'Fechamentos de caixa (sobras e faltas)', modulo: 'RELATORIOS',
    somenteAdmin: true, render: () => <FechamentosCaixaRelatorio /> },

  { id: 'estoque', grupo: 'Estoque', titulo: 'Estoque (produtos)', modulo: 'PRODUTOS',
    render: () => <RelatorioEstoqueModal embedded /> },
  { id: 'posicao-estoque', grupo: 'Estoque', titulo: 'Posição de estoque (valor e itens abaixo do mínimo)', modulo: 'RELATORIOS',
    render: () => <PosicaoEstoqueRelatorio /> },
  { id: 'validade', grupo: 'Estoque', titulo: 'Validade dos lotes', modulo: 'PRODUTOS',
    render: () => <RelatorioValidadeModal embedded /> },
  { id: 'perdas', grupo: 'Estoque', titulo: 'Perdas', modulo: 'PERDAS',
    render: p => <RelatorioPerdasModal embedded inicio={p.inicio} fim={p.fim} /> },

  { id: 'compras-fornecedor', grupo: 'Compras', titulo: 'Compras por fornecedor', modulo: 'RECEBIMENTO',
    render: () => <ComprasFornecedorRelatorio /> },

  { id: 'clientes', grupo: 'Clientes', titulo: 'Clientes: ranking, frequência e quem parou de comprar', modulo: 'RELATORIOS',
    render: () => <ClientesRelatorio /> },

  { id: 'inadimplencia', grupo: 'Financeiro', titulo: 'Contas a receber — inadimplência', modulo: 'RELATORIOS',
    render: () => <InadimplenciaRelatorio /> },
  { id: 'contas-pagar-posicao', grupo: 'Financeiro', titulo: 'Contas a pagar — posição em aberto', modulo: 'RELATORIOS',
    render: () => <ContasPagarPosicaoRelatorio /> },
  { id: 'pagamentos-pagar', grupo: 'Financeiro', titulo: 'Pagamentos realizados (contas a pagar)', modulo: 'CONTAS_PAGAR', somenteAdmin: true,
    render: () => <HistoricoPagamentosModal embedded tipo="pagar" /> },
  { id: 'pagamentos-receber', grupo: 'Financeiro', titulo: 'Recebimentos realizados (contas a receber)', modulo: 'CONTAS_RECEBER', somenteAdmin: true,
    render: () => <HistoricoPagamentosModal embedded tipo="receber" /> },
]

const ORDEM_GRUPOS: Grupo[] = ['Vendas e desempenho', 'Produtos e margem', 'Clientes', 'Caixa e operadores', 'Estoque', 'Compras', 'Financeiro']

export default function RelatoriosPage() {
  const { podeVer, podeVerIdentificacao, isSuperAdmin } = usePermissao()
  const [params, setParams] = useSearchParams()
  const periodo = useMemo(() => periodoPadrao(), [])

  const disponiveis = OPCOES.filter(o =>
    (isSuperAdmin || podeVer(o.modulo)) && (!o.somenteAdmin || podeVerIdentificacao)
  )
  const atual = disponiveis.find(o => o.id === params.get('relatorio')) ?? disponiveis[0]

  return (
    <div className="p-4 sm:p-6 space-y-6">
      <PageHeader
        title="Relatórios"
        subtitle="Todos os relatórios e indicadores do sistema em um só lugar"
      />

      <Card padding="sm" className="print:hidden">
        <Field label="Relatório">
          <select
            value={atual?.id ?? ''}
            onChange={e => setParams({ relatorio: e.target.value }, { replace: true })}
            className={`${baseInputClass} w-full sm:max-w-lg`}
          >
            {ORDEM_GRUPOS.map(grupo => {
              const itens = disponiveis.filter(o => o.grupo === grupo)
              if (itens.length === 0) return null
              return (
                <optgroup key={grupo} label={grupo}>
                  {itens.map(o => <option key={o.id} value={o.id}>{o.titulo}</option>)}
                </optgroup>
              )
            })}
          </select>
        </Field>
      </Card>

      {atual
        // key: ao trocar de relatório o estado (filtros, busca) recomeça do zero
        ? <div key={atual.id}>{atual.render(periodo)}</div>
        : <Card><p className="text-sm text-gray-500">Você não tem acesso a nenhum relatório.</p></Card>}
    </div>
  )
}