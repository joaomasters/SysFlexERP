import { ApiBase } from '../ApiBase'

export interface DadosTerminalApi {
    nome: string
    provedor: string
    modoIntegracao: string
    identificadorDispositivo?: string
    aceitaVoucher?: boolean
    aceitaPix?: boolean
    agenteUrl?: string
}

export interface TerminalApi extends DadosTerminalApi {
    id: number
}

interface ProvedorApi {
    provedor: string
    ativo: boolean
    ambiente: string
}

/** Aceita pelo support/veloce-falso.mjs. */
export const CREDENCIAL_VELOCE = { login: 'integracao@loja.com', senha: 'Senha#123456', cnpj: '28803350000105' }

const url = '/api/maquininhas/terminais'
const urlProvedores = '/api/maquininhas/provedores'

export class MaquininhasApi extends ApiBase {
    private readonly criados: TerminalApi[] = []

    // Terminal ativo que aceita débito e crédito em até 6 vezes
    async criarTerminal(dados: DadosTerminalApi): Promise<TerminalApi> {
        const resposta = await this.request.post(url, {
            headers: this.headers,
            data: { aceitaDebito: true, aceitaCredito: true, maxParcelas: 6, ativo: true, ...dados },
        })
        await this.verificar(resposta, 'criar terminal')
        const terminal: TerminalApi = await resposta.json()
        this.criados.push(terminal)
        return terminal
    }

    async veloceAtiva(): Promise<boolean> {
        return (await this.veloce()).ativo
    }

    /** Volta a Veloce para ativa/inativa como estava. A credencial não volta: o sistema não a devolve. */
    async restaurarVeloceDepois() {
        const { ativo, ambiente } = await this.veloce()
        this.aoLimpar(() => this.gravar('put', `${urlProvedores}/VELOCE`, { ativo, ambiente }))
    }

    /** Veloce ativa com a credencial do simulador. */
    async ativarVeloce() {
        await this.restaurarVeloceDepois()
        await this.gravar('put', `${urlProvedores}/VELOCE`, {
            ativo: true, ambiente: 'PRODUCAO', codigoEstabelecimento: CREDENCIAL_VELOCE.cnpj,
            accessToken: JSON.stringify(CREDENCIAL_VELOCE),
        })
    }

    private async veloce(): Promise<ProvedorApi> {
        const provedores = await this.ler<ProvedorApi[]>(urlProvedores)
        return provedores.find(p => p.provedor === 'VELOCE')!
    }

    // O backend não exclui terminal: só inativa
    override async limpar() {
        await super.limpar()
        for (const terminal of this.criados.splice(0)) {
            const resposta = await this.request.put(`${url}/${terminal.id}`, {
                headers: this.headers, data: { ...terminal, ativo: false },
            })
            await this.verificar(resposta, 'inativar terminal')
        }
    }
}
