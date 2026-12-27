import { ApiBase } from '../../ApiBase'

export interface ItemInventarioApi {
    produto: { nome: string; codigoInterno?: string }
}

const url = '/api/estoque/inventario'

export class InventarioApi extends ApiBase {
    /** Só pode haver um inventário aberto: usa o que já estiver aberto; senão abre um, cancelado no fim. */
    async aberto(): Promise<number> {
        const novo = await this.request.post(`${url}/abrir`, { headers: this.headers, data: { observacao: 'Teste E2E' } })
        if (novo.ok()) {
            const { id } = await novo.json()
            this.aoLimpar(() => this.gravar('post', `${url}/${id}/cancelar`))
            return id
        }
        const inventarios = await this.ler<{ id: number; status: string }[]>(url)
        const atual = inventarios.find(i => i.status === 'ABERTO')
        if (!atual) throw new Error(`Não abriu inventário: ${novo.status()} ${await novo.text()}`)
        return atual.id
    }

    itens(inventarioId: number): Promise<ItemInventarioApi[]> {
        return this.ler(`${url}/${inventarioId}/itens`)
    }
}
