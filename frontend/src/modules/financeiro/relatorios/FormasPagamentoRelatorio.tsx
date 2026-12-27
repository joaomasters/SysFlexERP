import { useQuery } from '@tanstack/react-query'
import { Wallet, Smartphone, Coins, NotebookPen } from 'lucide-react'
import { api } from '@/shared/api/axios'
import { formatBRL } from '@/shared/utils/mask'
import PainelRelatorio, { Indicador, BarraPercentual, TabelaResponsiva, Secao, usePeriodo, pct, nomeForma } from './PainelRelatorio'

interface Forma { formaPagamento: string; pagamentos: number; vendas: number; valor: number; participacao: number; ticketMedio: number }
interface Bandeira { bandeira: string; pagamentos: number; valor: number; participacao: number }
interface Parcelamento { parcelas: number; pagamentos: number; valor: number }
interface FormasPagamento {
  totalRecebido: number; trocoDevolvido: number; vendas: number; percentualDigital: number; totalFiado: number
  formas: Forma[]; bandeiras: Bandeira[]; parcelamentos: Parcelamento[]
}

/** Como os clientes pagam: participação de cada forma, ticket por forma, bandeiras, parcelas e troco. */
export default function FormasPagamentoRelatorio() {
  const p = usePeriodo()
  const { data } = useQuery<FormasPagamento>({
    queryKey: ['rel-formas-pagamento', p.inicio, p.fim],
    queryFn: () => api.get(`/financeiro/relatorios/formas-pagamento?${p.query}`).then(r => r.data),
    enabled: p.valido,
  })

  return (
    <PainelRelatorio id="rel-formas-pagamento-print" titulo="Formas de pagamento, bandeiras e parcelas"
      descricaoImpressao={p.descricao} filtros={p.filtros}>
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4 print:grid-cols-4 print:gap-2">
        <Indicador label="Total recebido" valor={formatBRL(data?.totalRecebido ?? 0)}
          detalhe={data ? `${data.vendas} vendas` : undefined}
          icone={<Wallet size={20} />} cor="text-primary-600 bg-primary-50" />
        <Indicador label="Pago no PIX ou cartão" valor={pct(data?.percentualDigital ?? 0)}
          icone={<Smartphone size={20} />} cor="text-info-600 bg-info-50" />
        <Indicador label="Troco devolvido" valor={formatBRL(data?.trocoDevolvido ?? 0)}
          detalhe="Já descontado do dinheiro"
          icone={<Coins size={20} />} cor="text-warning-600 bg-warning-50" />
        <Indicador label="Vendido no fiado" valor={formatBRL(data?.totalFiado ?? 0)}
          icone={<NotebookPen size={20} />} cor="text-danger-600 bg-danger-50" />
      </div>

      <Secao titulo="Por forma de pagamento">
        <TabelaResponsiva
          linhas={data?.formas ?? []}
          chave={f => f.formaPagamento}
          vazio="Nenhuma venda no período."
          colunas={[
            { titulo: 'Forma', valor: f => nomeForma(f.formaPagamento), className: 'font-medium' },
            { titulo: 'Valor', valor: f => formatBRL(f.valor), align: 'right' },
            { titulo: 'Participação', valor: f => pct(f.participacao), align: 'right' },
            { titulo: 'Vendas', valor: f => f.vendas, align: 'right' },
            { titulo: 'Ticket médio', valor: f => formatBRL(f.ticketMedio), align: 'right' },
            { titulo: 'Proporção', valor: f => <BarraPercentual valor={f.participacao} />, ocultarNoCelular: true, className: 'w-1/5' },
          ]}
        />
      </Secao>

      <div className="grid gap-4 sm:gap-6 lg:grid-cols-2">
        <Secao titulo="Cartões por bandeira">
          <TabelaResponsiva
            linhas={data?.bandeiras ?? []}
            chave={b => b.bandeira}
            vazio="Nenhum pagamento em cartão."
            colunas={[
              { titulo: 'Bandeira', valor: b => b.bandeira, className: 'font-medium' },
              { titulo: 'Valor', valor: b => formatBRL(b.valor), align: 'right' },
              { titulo: 'Participação', valor: b => pct(b.participacao), align: 'right' },
              { titulo: 'Pagamentos', valor: b => b.pagamentos, align: 'right' },
            ]}
          />
        </Secao>
        <Secao titulo="Crédito por número de parcelas">
          <TabelaResponsiva
            linhas={data?.parcelamentos ?? []}
            chave={x => x.parcelas}
            vazio="Nenhum pagamento no crédito."
            colunas={[
              { titulo: 'Parcelas', valor: x => (x.parcelas === 1 ? 'À vista' : `${x.parcelas}x`), className: 'font-medium' },
              { titulo: 'Valor', valor: x => formatBRL(x.valor), align: 'right' },
              { titulo: 'Pagamentos', valor: x => x.pagamentos, align: 'right' },
            ]}
          />
        </Secao>
      </div>
      <p className="text-xs text-gray-500">
        Só vendas fechadas. O dinheiro aparece já sem o troco devolvido ao cliente. Bandeira "Não informada" é
        cartão lançado sem a bandeira (maquininha não integrada).
      </p>
    </PainelRelatorio>
  )
}
