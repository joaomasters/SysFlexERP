import { randomUUID } from 'node:crypto'
import { ApiBase } from '../ApiBase'

const url = '/api/industrial'

export class QualidadeApi extends ApiBase {
    /** Plano de inspeção com espessura de 1,9 a 2,1 mm e aspecto visual. Com plano, o lote produzido entra em quarentena. */
    async criarPlano(codigo: string, produtoId: number) {
        const { id } = await this.gravar<{ id: number }>('post', `${url}/qualidade/planos`, {
            codigo, descricao: 'Inspeção final', produtoId,
            caracteristicas: [
                { codigo: 'ESPESSURA', nome: 'Espessura', tipo: 'MEDIDA', unidade: 'mm', minimo: 1.9, maximo: 2.1 },
                { codigo: 'ASPECTO', nome: 'Aspecto visual', tipo: 'ATRIBUTO' },
            ],
        })
        this.aoLimpar(() => this.gravar('post', `${url}/qualidade/planos/${id}/inativar`))
    }

    /** Inspeção conforme em tudo: libera o lote. */
    async aprovarLote(codigoLote: string, produtoId: number) {
        const lotes = await this.ler<{ id: number; codigo: string }[]>(`${url}/lotes`, { produtoId })
        const lote = lotes.find(l => l.codigo === codigoLote)
        if (!lote) throw new Error(`Lote ${codigoLote} não encontrado`)
        await this.gravar('post', `${url}/qualidade/inspecoes`, {
            chave: randomUUID(), loteId: lote.id,
            valores: [{ codigo: 'ESPESSURA', valorNumero: 2 }, { codigo: 'ASPECTO', conforme: true }],
        })
    }
}
