import { useQuery } from '@tanstack/react-query'
import { Tag, Percent, XCircle, Receipt } from 'lucide-react'
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from 'recharts'
import { api } from '@/shared/api/axios'
import { formatBRL } from '@/shared/utils/mask'
import { Card } from '@/shared/components/ui'
import { COR_GRAFICO } from '@/config/tema'
import PainelRelatorio, { Indicador, TabelaResponsiva, Secao, usePeriodo, pct, dataBR, dataHoraBR } from './PainelRelatorio'

interface DiaDescontos { data: string; desconto: number; canceladas: number; valorCancelado: number }
interface ProdutoDesconto { produtoId: number; nome: string; vezes: number; desconto: number }
interface VendaCancelada { vendaId: number; data: string; total: number; motivo: string | null }
interface DescontosCancelamentos {
  faturamentoBruto: number; descontoVendas: number; descontoItens: number; descontoTotal: number
  percentualDesconto: number; vendasComDesconto: number; vendasFechadas: number
  canceladas: number; valorCancelado: number; percentualCanceladas: number
  porDia: DiaDescontos[]; produtos: ProdutoDesconto[]; cancelamentos: VendaCancelada[]
}

const compacto = new Intl.NumberFormat('pt-BR', { notation: 'compact', maximumFractionDigits: 1 })

/** Quanto se deixa de ganhar em descontos e quanto se cancela — por dia, por produto e venda a venda. */
export default function DescontosCancelamentosRelatorio() {
  const p = usePeriodo()
  const { data } = useQuery<DescontosCancelamentos>({
    queryKey: ['rel-descontos', p.inicio, p.fim],
    queryFn: () => api.get(`/financeiro/relatorios/descontos-cancelamentos?${p.query}`).then(r => r.data),
    enabled: p.valido,
  })
  const porDia = (data?.porDia ?? []).map(d => ({ ...d, rotulo: dataBR(d.data).slice(0, 5) }))

  return (
    <PainelRelatorio id="rel-descontos-print" titulo="Descontos e cancelamentos" descricaoImpressao={p.descricao} filtros={p.filtros}>
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4 print:grid-cols-4 print:gap-2">
        <Indicador label="Total em descontos" valor={formatBRL(data?.descontoTotal ?? 0)}
          detalhe={data ? `Venda ${formatBRL(data.descontoVendas)} · itens ${formatBRL(data.descontoItens)}` : undefined}
          icone={<Tag size={20} />} cor="text-warning-600 bg-warning-50" />
        <Indicador label="Desconto sobre o bruto" valor={pct(data?.percentualDesconto ?? 0)}
          detalhe={data ? `Bruto: ${formatBRL(data.faturamentoBruto)}` : undefined}
          icone={<Percent size={20} />} cor="text-primary-600 bg-primary-50" />
        <Indicador label="Vendas com desconto no total" valor={data?.vendasComDesconto ?? 0}
          detalhe={data ? `de ${data.vendasFechadas} fechadas` : undefined}
          icone={<Receipt size={20} />} cor="text-info-600 bg-info-50" />
        <Indicador label="Vendas canceladas" valor={data?.canceladas ?? 0}
          detalhe={data ? `${formatBRL(data.valorCancelado)} · ${pct(data.percentualCanceladas)} das vendas` : undefined}
          icone={<XCircle size={20} />} cor="text-danger-600 bg-danger-50" />
      </div>

      {porDia.length > 0 && (
        <Card className="print:hidden">
          <h3 className="text-sm sm:text-base font-semibold text-gray-700 mb-3">Descontos por dia</h3>
          <div className="h-56 sm:h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={porDia} margin={{ left: 0, right: 8, top: 5, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke={COR_GRAFICO.grade} />
                <XAxis dataKey="rotulo" tick={{ fontSize: 11, fill: COR_GRAFICO.eixo }} minTickGap={12} />
                <YAxis tickFormatter={n => compacto.format(Number(n))} tick={{ fontSize: 11, fill: COR_GRAFICO.eixo }} width={44} />
                <Tooltip formatter={(n: number) => formatBRL(n)} labelFormatter={l => `Dia ${l}`} />
                <Bar dataKey="desconto" name="Descontos" fill={COR_GRAFICO.alerta} radius={[4, 4, 0, 0]} maxBarSize={28} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>
      )}

      <div className="grid gap-4 sm:gap-6 lg:grid-cols-2">
        <Secao titulo="Produtos com mais desconto">
          <TabelaResponsiva
            linhas={data?.produtos ?? []}
            chave={x => x.produtoId}
            vazio="Nenhum desconto em item no período."
            colunas={[
              { titulo: 'Produto', valor: x => x.nome, className: 'font-medium' },
              { titulo: 'Desconto', valor: x => formatBRL(x.desconto), align: 'right' },
              { titulo: 'Vezes', valor: x => x.vezes, align: 'right' },
            ]}
          />
        </Secao>
        <Secao titulo="Vendas canceladas">
          <TabelaResponsiva
            linhas={data?.cancelamentos ?? []}
            chave={x => x.vendaId}
            vazio="Nenhuma venda cancelada no período."
            colunas={[
              { titulo: 'Venda', valor: x => `#${x.vendaId}`, className: 'font-medium' },
              { titulo: 'Quando', valor: x => dataHoraBR(x.data) },
              { titulo: 'Total', valor: x => formatBRL(x.total), align: 'right' },
              { titulo: 'Motivo', valor: x => x.motivo ?? '—', className: 'text-gray-600' },
            ]}
          />
        </Secao>
      </div>
      <p className="text-xs text-gray-500">
        Bruto = vendas fechadas + descontos. Desconto de item é o dado num produto; desconto da venda é o dado no
        total. Mostra os 50 maiores produtos e os 50 cancelamentos mais recentes. Quem deu o desconto está no
        relatório "Vendas por operador".
      </p>
    </PainelRelatorio>
  )
}
