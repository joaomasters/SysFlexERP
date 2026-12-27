import type { APIResponse } from '@playwright/test'
import { ApiBase } from '../ApiBase'

// Painel da plataforma. Só o login do JARVIS acessa: os testes conferem as recusas
export class JarvisApi extends ApiBase {
    listarEmpresas(): Promise<APIResponse> {
        return this.request.get('/api/jarvis/empresas', { headers: this.headers })
    }
}
