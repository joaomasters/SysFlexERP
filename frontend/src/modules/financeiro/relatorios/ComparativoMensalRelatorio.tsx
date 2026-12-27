import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { CalendarRange, TrendingUp, Target, Trophy } from 'lucide-react'
import { ComposedChart, Bar, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from 'recharts'
import { api } from '@/shared/api/axios'
import { formatBRL } from '@/shared/utils/mask'
import { Card } from '@/shared/components/ui'
import { COR_GRAFICO } from '@/config/tema'
import PainelRelatorio, { Indicador, TabelaResponsiva, Variacao, pct, nomeMes } from './PainelRelatorio'

interface Mes {
  ano: number; mes: number; vendas: number; faturamento: number; ticketMedio: number; custo: number
  margem: number; percentualMargem: number; variacaoMesAnterior: number | null; variacaoAnoAnterior: number | null
  parcial: boolean
}
interface ComparativoMensal { meses: Mes[]; mediaMensal: number; projecaoMesAtual: number; crescimentoPeriodo: number | null }

const compacto = new Intl.NumberFormat('pt-BR', { notation: 'compact', maximumFractionDigits: 1 })
const OPCOES = [6, 12, 24]

/** Mês a mês: faturamento, vendas, ticket e margem, com variação sobre o mês anterior e o ano passado. */
export default function ComparativoMensalRelatorio() {
  const [meses, setMeses] = useState(12)
  const { data } = useQuery<ComparativoMensal>({
    queryKey: ['rel-comparativo-mensal', meses],
    queryFn: () => api.get(`/financeiro/relatorios/comparativo-mensal?meses=${meses}`).then(r => r.data),
  })
  const lista = data?.meses ?? []
  const completos = lista.filter(m => !m.parcial)
  const melhor = completos.reduce<Mes | null>((a, m) => (!a || m.faturamento > a.faturamento ? m : a), null)
  const grafico = lista.map(m => ({ ...m, rotulo: nomeMes(m.ano, m.mes) }))
  // Mais recente primeiro na tabela: é o que se olha
  const linhas = [...lista].reverse()

  const filtros = (
    <div>
      <label className="text-[11px] text-gray-500 block mb-1">Período</label>
      <select value={meses} onChange={e => setMeses(Number(e.target.value))}
        className="border border-gray-300 rounded-lg px-2 py-1.5 text-sm bg-white">
        {OPCOES.map(n => <option key={n} value={n}>Últimos {n} meses</option>)}
      </select>
    </div>
  )

  return (
    <PainelRelatorio id="rel-comparativo-print" titulo="Comparativo mensal" descricaoImpressao={`Últimos ${meses} meses`} filtros={filtros}>
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4 print:grid-cols-4 print:gap-2">
        <Indicador label="Média por mês" valor={formatBRL(data?.mediaMensal ?? 0)} detalhe="Só meses completos"
          icone={<CalendarRange size={20} />} cor="text-primary-600 bg-primary-50" />
        <Indicador label="Projeção do mês atual" valor={formatBRL(data?.projecaoMesAtual ?? 0)}
          detalhe="No ritmo de vendas até hoje"
          icone={<Target size={20} />} cor="text-info-600 bg-info-50" />
        <Indicador label="Crescimento no período" valor={data?.crescimentoPeriodo == null ? '—' : <Variacao valor={data.crescimentoPeriodo} />}
          detalhe="Último mês completo vs o primeiro"
          icone={<TrendingUp size={20} />} cor="text-success-600 bg-success-50" />
        <Indicador label="Melhor mês" valor={melhor && melhor.faturamento > 0 ? nomeMes(melhor.ano, melhor.mes) : '—'}
          detalhe={melhor && melhor.faturamento > 0 ? formatBRL(melhor.faturamento) : undefined}
          icone={<Trophy size={20} />} cor="text-warning-600 bg-warning-50" />
      </div>

      {grafico.length > 0 && (
        <Card className="print:hidden">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
            <h3 className="text-sm sm:text-base font-semibold text-gray-700">Faturamento e margem por mês</h3>
            <div className="flex items-center gap-4 text-xs text-gray-600">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-3 h-3 rounded-sm" style={{ background: COR_GRAFICO.primaria }} /> Faturamento
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-3 h-0.5" style={{ background: COR_GRAFICO.sucesso }} /> Margem
              </span>
            </div>
          </div>
          <div className="h-60 sm:h-72">
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart data={grafico} margin={{ left: 0, right: 8, top: 5, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke={COR_GRAFICO.grade} />
                <XAxis dataKey="rotulo" tick={{ fontSize: 11, fill: COR_GRAFICO.eixo }} minTickGap={8} />
                <YAxis tickFormatter={n => compacto.format(Number(n))} tick={{ fontSize: 11, fill: COR_GRAFICO.eixo }} width={44} />
                <Tooltip formatter={(n: number, nome: string) => [formatBRL(n), nome]} />
                <Bar dataKey="faturamento" name="Faturamento" fill={COR_GRAFICO.primaria} radius={[4, 4, 0, 0]} maxBarSize={36} />
                <Line dataKey="margem" name="Margem" stroke={COR_GRAFICO.sucesso} strokeWidth={2} dot={{ r: 3 }} type="monotone" />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        </Card>
      )}

      <TabelaResponsiva
        linhas={linhas}
        chave={m => `${m.ano}-${m.mes}`}
        vazio="Nenhuma venda nos meses escolhidos."
        destaque={m => (m.parcial ? 'bg-primary-50/40' : undefined)}
        colunas={[
          { titulo: 'Mês', className: 'font-medium', valor: m => (
            <span className="inline-flex items-center gap-2">
              {nomeMes(m.ano, m.mes)}
              {m.parcial && <span className="text-[10px] font-semibold uppercase text-primary-700">em andamento</span>}
            </span>
          ) },
          { titulo: 'Faturamento', valor: m => formatBRL(m.faturamento), align: 'right' },
          { titulo: 'vs mês anterior', valor: m => <Variacao valor={m.variacaoMesAnterior} />, align: 'right' },
          { titulo: 'vs ano passado', valor: m => <Variacao valor={m.variacaoAnoAnterior} />, align: 'right' },
          { titulo: 'Vendas', valor: m => m.vendas, align: 'right' },
          { titulo: 'Ticket médio', valor: m => formatBRL(m.ticketMedio), align: 'right' },
          { titulo: 'Margem', valor: m => formatBRL(m.margem), align: 'right', ocultarNoCelular: true },
          { titulo: 'Margem %', valor: m => pct(m.percentualMargem), align: 'right' },
        ]}
      />
      <p className="text-xs text-gray-500">
        Só vendas fechadas. Margem = faturamento menos o custo dos produtos vendidos (custo gravado na venda).
        O mês atual ainda está em andamento: a comparação dele com os outros meses é parcial.
      </p>
    </PainelRelatorio>
  )
}
