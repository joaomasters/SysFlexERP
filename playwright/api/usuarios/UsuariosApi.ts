import { faker } from '@faker-js/faker'
import { ambiente } from '../../support/ambiente'
import { ApiBase } from '../ApiBase'

/** Sessão devolvida pelo login, no formato que o frontend guarda em `acougue_sessao`. */
export interface SessaoApi {
    token: string
    [campo: string]: unknown
}

const PERFIL_CAIXA = 4

export class UsuariosApi extends ApiBase {
    private readonly criados: number[] = []

    /** Cria um usuário com perfil CAIXA e já entra com ele. */
    async entrarComoCaixa(): Promise<SessaoApi> {
        const login = `caixa${faker.string.alphanumeric(8).toLowerCase()}`
        const senha = 'Caixa@12345'
        const criado = await this.request.post('/api/usuarios', {
            headers: this.headers, data: { nome: 'Caixa E2E', login, senha, perfilId: PERFIL_CAIXA, ativo: true },
        })
        await this.verificar(criado, 'criar usuário')
        this.criados.push((await criado.json()).id)

        const sessao = await this.request.post('/api/auth/login', {
            headers: { 'X-Tenant-Codigo': ambiente.empresa }, data: { username: login, password: senha },
        })
        await this.verificar(sessao, 'entrar como caixa')
        return sessao.json()
    }

    // O backend não exclui usuário: só inativa
    override async limpar() {
        for (const id of this.criados.splice(0)) {
            const resposta = await this.request.patch(`/api/usuarios/${id}/status`, {
                headers: this.headers, data: { ativo: false },
            })
            await this.verificar(resposta, 'inativar usuário')
        }
    }
}
