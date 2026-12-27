import { ApiBase } from '../ApiBase'

export interface ConfiguracaoComprovanteApi {
    larguraPapelMm: number
    [campo: string]: unknown
}

const url = '/api/comprovante/configuracao'

export class ComprovanteApi extends ApiBase {
    private original?: ConfiguracaoComprovanteApi

    /** Muda só os campos informados. A configuração original volta no fim do teste. */
    async alterarConfiguracao(mudancas: Partial<ConfiguracaoComprovanteApi>) {
        this.original ??= await this.configuracao()
        await this.salvar({ ...this.original, ...mudancas })
    }

    override async limpar() {
        if (this.original) await this.salvar(this.original)
        this.original = undefined
    }

    private async configuracao(): Promise<ConfiguracaoComprovanteApi> {
        const resposta = await this.request.get(url, { headers: this.headers })
        await this.verificar(resposta, 'consultar configuração do comprovante')
        return resposta.json()
    }

    private async salvar(dados: ConfiguracaoComprovanteApi) {
        const resposta = await this.request.put(url, { headers: this.headers, data: dados })
        await this.verificar(resposta, 'salvar configuração do comprovante')
    }
}
