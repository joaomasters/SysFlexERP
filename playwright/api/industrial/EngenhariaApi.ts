import { ApiBase } from '../ApiBase'

export interface ComponenteApi {
    componenteId: number
    quantidade: number
    perdaPercentual?: number
}

export interface OperacaoRoteiroApi {
    descricao: string
    centroTrabalhoId: number
    tipoMaquinaId?: number
    tempoSetupMin: number
    tempoPorUnidadeMin: number
}

const url = '/api/industrial/engenharia'

// Estrutura (BOM), roteiro e ficha técnica. Versão ativada não pode ser excluída: fica no produto, que é inativado
export class EngenhariaApi extends ApiBase {
    /** Estrutura ativa, para uma unidade do produto. */
    async ativarEstrutura(produtoId: number, itens: ComponenteApi[]) {
        const { id } = await this.gravar<{ id: number }>('post', `${url}/boms`, { produtoId, quantidadeBase: 1, itens })
        await this.gravar('post', `${url}/boms/${id}/ativar`, {})
    }

    /** Roteiro ativo de uma operação só. */
    async ativarRoteiro(produtoId: number, operacao: OperacaoRoteiroApi) {
        const { id } = await this.gravar<{ id: number }>('post', `${url}/roteiros`, {
            produtoId, operacoes: [{ sequencia: 10, ...operacao }],
        })
        await this.gravar('post', `${url}/roteiros/${id}/ativar`, {})
    }

    async definirLiga(produtoId: number, ligaId: number) {
        await this.gravar('put', `${url}/fichas/${produtoId}`, { tipoItem: 'ACABADO', ligaId })
    }
}
