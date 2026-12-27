import { useQuery } from '@tanstack/react-query'
import { Users, UserPlus, Contact, Repeat } from 'lucide-react'
import { api } from '@/shared/api/axios'
import { formatBRL } from '@/shared/utils/mask'
import PainelRelatorio, { Indicador, TabelaResponsiva, Secao, usePeriodo, pct, dataHoraBR } from './PainelRelatorio'

interface ClienteRanking {
  clienteId: number; nome: string; compras: number; total: number; ticketMedio: number
  participacao: number; ultimaCompra: string; novo: boolean
}
interface ClienteSumido {
  clienteId: number; nome: string; comprasHistorico: number; totalHistorico: number; ultimaCompra: string; diasSemComprar: number
}
interface Clientes {
  clientesAtendidos: number; clientesNovos: number; vendasIdentificadas: number; vendasTotal: number
  percentualIdentificadas: number; faturamentoIdentificado: number; ticketMedioIdentificado: number
  ticketMedioGeral: number; frequenciaMedia: number; ranking: ClienteRanking[]; sumidos: ClienteSumido[]
}

const decimal = (n: number) => Number(n).toLocaleString('pt-BR', { maximumFractionDigits: 1 })

/** Quem compra, quanto e com que frequência — e os bons clientes que pararam de vir. */
export default function ClientesRelatorio() {
  const p = usePeriodo()
  const { data } = useQuery<Clientes>({
    queryKey: ['rel-clientes', p.inicio, p.fim],
    queryFn: () => api.get(`/financeiro/relatorios/clientes?${p.query}`).then(r => r.data),
    enabled: p.valido,
  })

  return (
    <PainelRelatorio id="rel-clientes-print" titulo="Clientes: ranking, frequência e quem parou de comprar"
      descricaoImpressao={p.descricao} filtros={p.filtros}>
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4 print:grid-cols-4 print:gap-2">
        <Indicador label="Clientes atendidos" valor={data?.clientesAtendidos ?? 0}
          detalhe={data ? `${data.clientesNovos} compraram pela 1ª vez` : undefined}
          icone={<Users size={20} />} cor="text-primary-600 bg-primary-50" />
        <Indicador label="Vendas com cliente identificado" valor={pct(data?.percentualIdentificadas ?? 0)}
          detalhe={data ? `${data.vendasIdentificadas} de ${data.vendasTotal} vendas` : undefined}
          icone={<Contact size={20} />} cor="text-info-600 bg-info-50" />
        <Indicador label="Ticket médio do cliente identificado" valor={formatBRL(data?.ticketMedioIdentificado ?? 0)}
          detalhe={data ? `Geral: ${formatBRL(data.ticketMedioGeral)}` : undefined}
          icone={<UserPlus size={20} />} cor="text-success-600 bg-success-50" />
        <Indicador label="Compras por cliente no período" valor={decimal(data?.frequenciaMedia ?? 0)}
          icone={<Repeat size={20} />} cor="text-warning-600 bg-warning-50" />
      </div>

      <Secao titulo="Clientes que mais compraram">
        <TabelaResponsiva
          linhas={data?.ranking ?? []}
          chave={c => c.clienteId}
          vazio="Nenhuma venda com cliente identificado no período."
          colunas={[
            { titulo: 'Cliente', className: 'font-medium', valor: c => (
              <span className="inline-flex items-center gap-2 flex-wrap">
                {c.nome}
                {c.novo && <span className="text-[10px] font-semibold uppercase bg-success-50 text-success-700 rounded px-1.5 py-0.5">Novo</span>}
              </span>
            ) },
            { titulo: 'Total', valor: c => formatBRL(c.total), align: 'right' },
            { titulo: 'Compras', valor: c => c.compras, align: 'right' },
            { titulo: 'Ticket médio', valor: c => formatBRL(c.ticketMedio), align: 'right' },
            { titulo: 'Participação', valor: c => pct(c.participacao), align: 'right', ocultarNoCelular: true },
            { titulo: 'Última compra', valor: c => dataHoraBR(c.ultimaCompra).slice(0, 10), align: 'right' },
          ]}
        />
      </Secao>

      <Secao titulo="Clientes que pararam de comprar">
        <TabelaResponsiva
          linhas={data?.sumidos ?? []}
          chave={c => c.clienteId}
          vazio="Nenhum cliente sumido: todos que compravam voltaram no período."
          colunas={[
            { titulo: 'Cliente', valor: c => c.nome, className: 'font-medium' },
            { titulo: 'Já comprou', valor: c => formatBRL(c.totalHistorico), align: 'right' },
            { titulo: 'Compras', valor: c => c.comprasHistorico, align: 'right' },
            { titulo: 'Última compra', valor: c => dataHoraBR(c.ultimaCompra).slice(0, 10), align: 'right' },
            { titulo: 'Dias sem vir', valor: c => c.diasSemComprar, align: 'right', className: 'font-medium text-warning-700' },
          ]}
        />
      </Secao>
      <p className="text-xs text-gray-500">
        Só vendas fechadas com cliente informado no caixa. "Pararam de comprar": compraram antes do período e não
        voltaram nele, dos que mais gastaram para os que menos gastaram — boa lista para um contato ou promoção.
      </p>
    </PainelRelatorio>
  )
}
