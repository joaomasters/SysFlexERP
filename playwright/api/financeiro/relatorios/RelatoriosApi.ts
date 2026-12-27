import { ApiBase } from '../../ApiBase'

interface Periodo {
    inicio: string
    fim: string
}

const url = '/api/financeiro/relatorios'

export class RelatoriosApi extends ApiBase {
    vendas(periodo: Periodo): Promise<{ totalVendas: number; totalCMV: number; quantidadeVendas: number }> {
        return this.ler(`${url}/vendas`, { ...periodo })
    }

    curvaAbc(periodo: Periodo): Promise<{ classe: 'A' | 'B' | 'C'; acumulado: number }[]> {
        return this.ler(`${url}/curva-abc`, { ...periodo })
    }

    horarios(periodo: Periodo): Promise<{ porHora: unknown[]; porDiaSemana: unknown[] }> {
        return this.ler(`${url}/horarios`, { ...periodo })
    }
}
