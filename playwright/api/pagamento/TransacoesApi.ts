import type { APIResponse } from '@playwright/test'
import { ApiBase } from '../ApiBase'

export interface CobrancaApi {
    terminalId: number
    vendaId: number
    tipo: 'DEBITO' | 'CREDITO' | 'PIX'
    parcelas: number
    valor: number
}

export interface TransacaoApi {
    id: number
    status: 'PENDENTE' | 'APROVADA' | 'NEGADA' | 'CANCELADA' | 'ERRO'
    tipo: string
    mensagem: string
    nsu: string
    autorizacao: string
    bandeira: string
    parcelas: number
}

const url = '/api/pagamento/transacoes'

export class TransacoesApi extends ApiBase {
    /** Devolve a resposta crua: os testes conferem também as recusas. */
    tentarCobrar(cobranca: CobrancaApi): Promise<APIResponse> {
        return this.request.post(url, { headers: this.headers, data: cobranca })
    }

    async cobrar(cobranca: CobrancaApi): Promise<TransacaoApi> {
        return (await this.verificar(await this.tentarCobrar(cobranca), 'cobrar na maquininha')).json()
    }

    buscar(id: number): Promise<TransacaoApi> {
        return this.ler(`${url}/${id}`)
    }

    cancelar(id: number): Promise<TransacaoApi> {
        return this.gravar('post', `${url}/${id}/cancelar`)
    }
}
