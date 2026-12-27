import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { PackageX, Banknote, Percent, Ban } from 'lucide-react'
import { api } from '@/shared/api/axios'
import { formatBRL } from '@/shared/utils/mask'
import { nomeTipoProduto } from '@/types/produto'
import PainelRelatorio, { Indicador, TabelaResponsiva, pct, dataHoraBR } from './PainelRelatorio'

interface ProdutoParado {
  produtoId: number; nome: string; tipoProduto: string | null; unidadeMedida: string | null
  estoque: number; precoCusto: number | null; valorParado: number; ultimaVenda: string | null; diasSemVenda: number | null
}
interface ProdutosParados {
  dias: number; produtosComEstoque: number; parados: number; valorParado: number; valorEstoque: number
  percentualParado: number; nuncaVendidos: number; produtos: ProdutoParado[]
}

const JANELAS = [7, 15, 30, 60, 90]
const qtd = (n: number) => Number(n).toLocaleString('pt-BR', { maximumFractionDigits: 3 })

/** Dinheiro parado na prateleira: produtos com estoque que não venderam nos últimos N dias. */
export default function ProdutosParadosRelatorio() {
  const [dias, setDias] = useState(30)
  const { data } = useQuery<ProdutosParados>({
    queryKey: ['rel-produtos-parados', dias],
    queryFn: () => api.get(`/financeiro/relatorios/produtos-parados?dias=${dias}`).then(r => r.data),
  })

  const filtros = (
    <div>
      <label className="text-[11px] text-gray-500 block mb-1">Sem venda há pelo menos</label>
      <select value={dias} onChange={e => setDias(Number(e.target.value))}
        className="border border-gray-300 rounded-lg px-2 py-1.5 text-sm bg-white">
        {JANELAS.map(d => <option key={d} value={d}>{d} dias</option>)}
      </select>
    </div>
  )

  return (
    <PainelRelatorio id="rel-produtos-parados-print" titulo="Produtos parados (sem giro)"
      descricaoImpressao={`Sem venda nos últimos ${dias} dias`} filtros={filtros}>
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4 print:grid-cols-4 print:gap-2">
        <Indicador label="Produtos parados" valor={data?.parados ?? 0}
          detalhe={data ? `de ${data.produtosComEstoque} com estoque` : undefined}
          icone={<PackageX size={20} />} cor="text-warning-600 bg-warning-50" />
        <Indicador label="Dinheiro parado (a custo)" valor={formatBRL(data?.valorParado ?? 0)}
          icone={<Banknote size={20} />} cor="text-danger-600 bg-danger-50" />
        <Indicador label="Do valor total do estoque" valor={pct(data?.percentualParado ?? 0)}
          detalhe={data ? `Estoque: ${formatBRL(data.valorEstoque)}` : undefined}
          icone={<Percent size={20} />} cor="text-primary-600 bg-primary-50" />
        <Indicador label="Nunca vendidos" valor={data?.nuncaVendidos ?? 0}
          icone={<Ban size={20} />} cor="text-gray-600 bg-gray-100" />
      </div>

      <TabelaResponsiva
        linhas={data?.produtos ?? []}
        chave={x => x.produtoId}
        vazio="Nenhum produto parado. Tudo que tem estoque vendeu no período."
        colunas={[
          { titulo: 'Produto', valor: x => x.nome, className: 'font-medium' },
          { titulo: 'Tipo', valor: x => (x.tipoProduto ? nomeTipoProduto(x.tipoProduto) : '—'), ocultarNoCelular: true, className: 'text-gray-600' },
          { titulo: 'Estoque', valor: x => `${qtd(x.estoque)} ${x.unidadeMedida ?? ''}`.trim(), align: 'right' },
          { titulo: 'Valor parado', valor: x => formatBRL(x.valorParado), align: 'right' },
          { titulo: 'Última venda', valor: x => (x.ultimaVenda ? dataHoraBR(x.ultimaVenda).slice(0, 10) : 'Nunca'), align: 'right' },
          { titulo: 'Dias sem venda', valor: x => x.diasSemVenda ?? '—', align: 'right',
            className: 'font-medium text-warning-700' },
        ]}
      />
      <p className="text-xs text-gray-500">
        Produtos ativos com estoque maior que zero. O valor parado usa o preço de custo do cadastro; produto sem
        custo aparece com R$ 0,00. Bom para decidir promoções, devolução ao fornecedor e o que deixar de comprar.
      </p>
    </PainelRelatorio>
  )
}
