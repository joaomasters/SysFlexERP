import { ApiBase } from '../ApiBase'

export interface RegistroAuditoriaApi {
    descricao: string
    nomeUsuario: string
}

export class AuditoriaApi extends ApiBase {
    listar(filtro: { modulo: string; acao: string }): Promise<RegistroAuditoriaApi[]> {
        return this.ler('/api/auditoria', filtro)
    }
}
