import { faker } from '@faker-js/faker'
import type { APIResponse } from '@playwright/test'
import { ambiente } from '../../../support/ambiente'
import { ApiBase } from '../../ApiBase'

export interface EmpresaApi {
    id: number
    codigo: string
    moduloIndustrial: boolean
}

export interface EmpresaNova {
    codigo: string
    login: string
    senha: string
}

const url = '/api/admin/tenants'

// Só o super admin da empresa principal gerencia as empresas
export class EmpresasApi extends ApiBase {
    listar(): Promise<APIResponse> {
        return this.request.get(url, { headers: this.headers })
    }

    /** Liga ou desliga os módulos industriais da empresa de teste. Volta como estava no fim. */
    async definirIndustria(habilitado: boolean) {
        const empresas: EmpresaApi[] = await (await this.verificar(await this.listar(), 'listar empresas')).json()
        const propria = empresas.find(e => e.codigo === ambiente.empresa)
        if (!propria) throw new Error(`Empresa ${ambiente.empresa} não encontrada`)
        const mudar = (valor: boolean) => this.gravar('patch', `${url}/${propria.id}/modulo-industrial`, { habilitado: valor })
        this.aoLimpar(() => mudar(propria.moduloIndustrial))
        await mudar(habilitado)
    }

    /** Empresa ativa, vazia e com um administrador. O backend não exclui empresa: fica desativada no fim. */
    async criar(): Promise<EmpresaNova> {
        const login = `admin${faker.string.alphanumeric(6).toLowerCase()}`
        const senha = 'Senha@123456'
        // Cria o schema da empresa e roda todas as migrations: demora mais que uma chamada comum
        const resposta = await this.request.post(url, {
            headers: this.headers, timeout: 90_000,
            data: { nome: `Empresa ${faker.string.uuid()}`, adminNome: 'Admin', adminLogin: login, adminSenha: senha },
        })
        await this.verificar(resposta, 'criar empresa')
        const empresa: EmpresaApi = await resposta.json()
        // Empresa nova nasce inativa
        await this.gravar('patch', `${url}/${empresa.id}/ativar`)
        this.aoLimpar(() => this.gravar('patch', `${url}/${empresa.id}/desativar`))
        return { codigo: empresa.codigo, login, senha }
    }
}
