import { ApiBase } from '../../ApiBase'

export interface ClienteApi {
    id: number
    nome: string
    cpfCnpj: string
}

const url = '/api/clientes'

export class ClientesApi extends ApiBase {
    async criarEmpresa(nome: string): Promise<ClienteApi> {
        const cliente = await this.gravar<ClienteApi>('post', url, { nome, cpfCnpj: '11222333000181', tipoPessoa: 'PJ' })
        this.aoLimpar(() => this.gravar('post', `${url}/${cliente.id}/inativar`))
        return cliente
    }
}
