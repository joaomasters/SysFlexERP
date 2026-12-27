import { dataISO } from '../../support/dados/datas'
import { ApiBase } from '../ApiBase'

export interface LigaApi {
    id: number
    codigo: string
    descricao: string
}

interface LoteMpApi {
    id: number
    numero: string
    status: 'QUARENTENA' | 'LIBERADO' | 'BLOQUEADO'
    versao: number
}

const url = '/api/industrial/extrusao'

// Ligas, lotes de matéria-prima e receitas de processo
export class ExtrusaoApi extends ApiBase {
    /** Liga com faixa só de magnésio. */
    async criarLiga(dados: { codigo: string; descricao: string; mgMinimo: number; mgMaximo: number }): Promise<LigaApi> {
        const { mgMinimo, mgMaximo, ...liga } = dados
        this.limparLigaDepois(liga.codigo)
        return this.gravar('post', `${url}/ligas`, { ...liga, elementos: [{ elemento: 'Mg', minimo: mgMinimo, maximo: mgMaximo }] })
    }

    limparLigaDepois(codigo: string) {
        this.aoLimpar(async () => {
            const liga = (await this.ler<LigaApi[]>(`${url}/ligas`)).find(l => l.codigo === codigo)
            if (liga) await this.gravar('post', `${url}/ligas/${liga.id}/inativar`)
        })
    }

    /** Lote recebido hoje, em quarentena. */
    async receberLote(dados: { numero: string; produtoId: number; ligaId: number; quantidade: number; mg: number }): Promise<LoteMpApi> {
        const { mg, ...lote } = dados
        this.bloquearLotesDepois(dados.produtoId)
        return this.gravar('post', `${url}/lotes`, {
            ...lote, dataRecebimento: dataISO(), composicao: [{ elemento: 'Mg', percentual: mg }],
        })
    }

    async liberarLote({ id, versao }: LoteMpApi) {
        await this.gravar('post', `${url}/lotes/${id}/status`, { status: 'LIBERADO', versao })
    }

    /** Lote não é excluído: bloqueado, não aparece mais para consumo. */
    bloquearLotesDepois(produtoId: number) {
        this.aoLimpar(async () => {
            const lotes = await this.ler<LoteMpApi[]>(`${url}/lotes`, { produtoId })
            for (const { id, versao } of lotes.filter(l => l.status !== 'BLOQUEADO')) {
                await this.gravar('post', `${url}/lotes/${id}/status`, { status: 'BLOQUEADO', versao, motivo: 'Fim do teste automatizado' })
            }
        })
    }

    /** Receita de aquecimento com a faixa de temperatura do tarugo, em °C. */
    async criarReceitaAquecimento(dados: { codigo: string; ligaId: number; tipoMaquinaId: number; minimo: number; maximo: number }) {
        const { minimo, maximo, ...receita } = dados
        const { id } = await this.gravar<{ id: number }>('post', `${url}/receitas`, {
            ...receita, descricao: 'Aquecimento', etapa: 'AQUECIMENTO',
            parametros: [{ codigo: 'TEMP', nome: 'Temperatura do tarugo', unidade: '°C', minimo, maximo }],
        })
        this.aoLimpar(() => this.gravar('post', `${url}/receitas/${id}/inativar`))
    }
}
