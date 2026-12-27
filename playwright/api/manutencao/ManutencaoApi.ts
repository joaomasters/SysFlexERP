import type { APIResponse } from '@playwright/test'
import { ApiBase } from '../ApiBase'

export interface ResultadoSqlApi {
    colunas: string[]
    linhas: string[][]
}

// Ferramentas do SUPER_ADMIN: consulta SQL e cache
export class ManutencaoApi extends ApiBase {
    /** Devolve a resposta crua: os testes conferem também as recusas. */
    tentarSql(sql: string): Promise<APIResponse> {
        return this.request.post('/api/manutencao/consulta-sql', { headers: this.headers, data: { sql } })
    }

    consultarSql(sql: string): Promise<ResultadoSqlApi> {
        return this.gravar('post', '/api/manutencao/consulta-sql', { sql })
    }

    cache(): Promise<{ versao: number; limpoPor?: string }> {
        return this.ler('/api/manutencao/cache')
    }
}
