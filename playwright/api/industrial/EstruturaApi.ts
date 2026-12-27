import type { APIResponse } from '@playwright/test'
import { ApiBase } from '../ApiBase'

type Cadastro = 'unidades' | 'setores' | 'centros' | 'turnos' | 'tipos-maquina'

export interface CadastroApi {
    id: number
    codigo: string
    nome: string
}

export interface TipoMaquinaNovoApi {
    codigo: string
    nome: string
    categoria: 'PRENSA_EXTRUSAO' | 'FORNO'
    parametros?: {
        codigo: string; nome: string; unidade: string; tipoValor: 'NUMERO'; minimo: number; maximo: number; obrigatorio: boolean
    }[]
}

export interface MaquinaNovaApi {
    codigo: string
    descricao: string
    tipoMaquinaId: number
    centroTrabalhoId: number
    turnoIds?: number[]
}

interface MaquinaApi {
    id: number
    codigo: string
    status: string
    versao: number
}

const url = '/api/industrial'

// Unidades, setores, centros, turnos e máquinas. Nada é apagado no sistema: no fim do teste ficam inativos
export class EstruturaApi extends ApiBase {
    /** Devolve a resposta crua: os testes conferem também a recusa. */
    listarUnidades(): Promise<APIResponse> {
        return this.request.get(`${url}/unidades`, { headers: this.headers })
    }

    criarUnidade(dados: { codigo: string; nome: string }): Promise<CadastroApi> {
        return this.criar('unidades', dados)
    }

    criarSetor(dados: { unidadeId: number; codigo: string; nome: string }): Promise<CadastroApi> {
        return this.criar('setores', dados)
    }

    criarCentro(dados: { setorId: number; codigo: string; nome: string; custoHora?: number }): Promise<CadastroApi> {
        return this.criar('centros', dados)
    }

    /** Turno todos os dias da semana. */
    criarTurno(dados: { codigo: string; nome: string; horaInicio: string; horaFim: string }): Promise<CadastroApi> {
        return this.criar('turnos', { ...dados, diasSemana: '1111111' })
    }

    criarTipoMaquina(dados: TipoMaquinaNovoApi): Promise<CadastroApi> {
        return this.criar('tipos-maquina', { parametros: [], ...dados })
    }

    async criarMaquina(dados: MaquinaNovaApi): Promise<MaquinaApi> {
        const maquina = await this.gravar<MaquinaApi>('post', `${url}/maquinas`, { parametros: [], ...dados })
        this.limparMaquinaDepois(maquina.codigo)
        return maquina
    }

    /** Para cadastro feito pela tela: chame antes de salvar, na ordem em que um depende do outro. */
    limparDepois(cadastro: Cadastro, codigo: string) {
        this.aoLimpar(async () => {
            const registro = (await this.ler<CadastroApi[]>(`${url}/${cadastro}`)).find(r => r.codigo === codigo)
            if (registro) await this.gravar('post', `${url}/${cadastro}/${registro.id}/inativar`)
        })
    }

    limparMaquinaDepois(codigo: string) {
        this.aoLimpar(async () => {
            const maquina = (await this.ler<MaquinaApi[]>(`${url}/maquinas`)).find(m => m.codigo === codigo)
            if (!maquina) return
            await this.gravar('post', `${url}/maquinas/${maquina.id}/status`, {
                status: 'INATIVA', versao: maquina.versao, motivo: 'Fim do teste automatizado',
            })
        })
    }

    private async criar(cadastro: Cadastro, dados: object): Promise<CadastroApi> {
        const criado = await this.gravar<CadastroApi>('post', `${url}/${cadastro}`, dados)
        this.aoLimpar(() => this.gravar('post', `${url}/${cadastro}/${criado.id}/inativar`))
        return criado
    }
}
