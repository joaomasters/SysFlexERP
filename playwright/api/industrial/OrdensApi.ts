import { randomUUID } from 'node:crypto'
import { dataISO } from '../../support/dados/datas'
import { ApiBase } from '../ApiBase'

export interface OrdemApi {
    ordem: { id: number; numero: string; produtoId: number; status: string }
    versao: number
    operacoes: { id: number }[]
}

interface ApontamentoApi {
    id: number
    lote: string
}

const url = '/api/industrial'
const chave = () => randomUUID()

// Ordens de produção (PCP) e o apontamento delas no chão de fábrica
export class OrdensApi extends ApiBase {
    /** OP planejada para hoje. */
    async criar(produtoId: number, quantidade: number): Promise<OrdemApi> {
        this.limparDepois(produtoId)
        return this.gravar('post', `${url}/ordens`, {
            produtoId, quantidade, inicioPrevisto: dataISO(), fimPrevisto: dataISO(), prioridade: 1,
        })
    }

    async criarLiberada(produtoId: number, quantidade: number): Promise<OrdemApi> {
        return this.mudarStatus(await this.criar(produtoId, quantidade), 'LIBERADA')
    }

    /** Tira da carga e do MRP as OPs do produto que ainda estiverem abertas. Serve também para as criadas pela tela. */
    limparDepois(produtoId: number) {
        this.aoLimpar(async () => {
            const ordens = await this.ler<OrdemApi['ordem'][]>(`${url}/ordens`)
            for (const { id, status } of ordens.filter(o => o.produtoId === produtoId)) {
                const ordem = await this.ler<OrdemApi>(`${url}/ordens/${id}`)
                if (['PLANEJADA', 'LIBERADA'].includes(status)) await this.mudarStatus(ordem, 'CANCELADA')
                // Com apontamento, o sistema não deixa cancelar
                if (status === 'EM_PRODUCAO') await this.mudarStatus(ordem, 'CONCLUIDA')
            }
        })
    }

    /** O operador só pode ter um apontamento aberto: um esquecido travaria os testes seguintes. */
    async encerrarApontamentoAberto() {
        const resposta = await this.request.get(`${url}/chao/meu-apontamento`, { headers: this.headers })
        await this.verificar(resposta, 'consultar o apontamento aberto')
        if (resposta.status() === 204) return
        const { id }: ApontamentoApi = await resposta.json()
        await this.finalizar(id, 0, false)
    }

    /** Produz a OP inteira, com uma parada no meio se for informado o motivo. Devolve o código do lote. */
    async produzir(op: OrdemApi, quantidadeBoa: number, opcoes: { maquinaId?: number; motivoParada?: string } = {}): Promise<string> {
        const { id } = await this.gravar<ApontamentoApi>('post', `${url}/apontamentos`, {
            chave: chave(), operacaoId: op.operacoes[0].id, maquinaId: opcoes.maquinaId,
        })
        if (opcoes.motivoParada) {
            const motivos = await this.ler<{ id: number; descricao: string }[]>(`${url}/motivos-parada`)
            const motivo = motivos.find(m => m.descricao === opcoes.motivoParada)
            if (!motivo) throw new Error(`Motivo de parada "${opcoes.motivoParada}" não encontrado`)
            await this.gravar('post', `${url}/apontamentos/${id}/pausar`, { chave: chave(), motivoId: motivo.id })
            await this.gravar('post', `${url}/apontamentos/${id}/retomar`)
        }
        return (await this.finalizar(id, quantidadeBoa, true)).lote
    }

    private finalizar(id: number, quantidadeBoa: number, concluirOperacao: boolean): Promise<ApontamentoApi> {
        return this.gravar('post', `${url}/apontamentos/${id}/finalizar`, {
            chave: chave(), quantidadeBoa, quantidadeRefugo: 0, concluirOperacao,
        })
    }

    private mudarStatus({ ordem, versao }: OrdemApi, status: string): Promise<OrdemApi> {
        return this.gravar('post', `${url}/ordens/${ordem.id}/status`, { status, versao, motivo: 'Teste automatizado' })
    }
}
