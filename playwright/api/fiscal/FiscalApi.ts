import type { APIResponse } from '@playwright/test'
import { CERTIFICADO_TESTE, lerCertificadoTeste } from '../../support/fiscal/certificado'
import { ApiBase } from '../ApiBase'

export interface ConfiguracaoFiscalApi {
    emitirNfce: boolean
    emitirNfe: boolean
    provedor: string
    provedores: { codigo: string }[]
    cnpj: string | null
    nfceSerie: number
    nfceProximoNumero: number
    nfceModo: 'TODAS' | 'SOB_DEMANDA'
    percentualTributos: number | null
    cscConfigurado: boolean
    certificadoConfigurado: boolean
    certificadoTitular: string | null
    pendenciasNfce: string[]
    pendenciasNfe: string[]
    [campo: string]: unknown
}

export interface NfceApi {
    status: 'AUTORIZADA' | 'DESCONHECIDO' | string
    numero: number
    chave: string
    destinatarioDocumento: string | null
    qrCodeSvg?: string
}

export interface DocumentoFiscalApi {
    id: number
    vendaId: number
    serie: number
    numero: number
    chave: string
    status: string
    temXml: boolean
    xml?: string
}

interface SaneamentoApi {
    grupos: { codigo: string; quantidade: number }[]
}

export const EMITENTE_TESTE = {
    razaoSocial: 'Loja Teste Ltda', cnpj: '11222333000181', inscricaoEstadual: '1234567850',
    logradouro: 'Rua XV de Novembro', numeroEndereco: '100', bairro: 'Centro', municipio: 'Rolândia',
    codigoMunicipio: '4122404', cep: '86600000', cscId: '000001', cscToken: 'CSC-DE-TESTE-123',
}

const url = '/api/fiscal'

export class FiscalApi extends ApiBase {
    private guardada = false

    configuracao(): Promise<ConfiguracaoFiscalApi> {
        return this.ler(`${url}/configuracao`)
    }

    /**
     * Guarda a configuração atual para devolver no fim. Chame antes de mudar algo pela tela; as mudanças
     * pela API já chamam. O CSC e o certificado não voltam: o sistema não os devolve depois de salvos.
     */
    async restaurarDepois() {
        if (this.guardada) return
        this.guardada = true
        const original = await this.configuracao()
        this.aoLimpar(async () => {
            // A numeração não pode andar para trás: mantém a atual
            const { nfceProximoNumero } = await this.configuracao()
            await this.verificar(await this.enviar({ ...original, nfceProximoNumero }), 'restaurar configuração fiscal')
            if (!original.certificadoConfigurado) await this.gravar('delete', `${url}/configuracao/certificado`)
        })
    }

    /** Muda só os campos informados. Devolve a resposta crua: os testes conferem também as recusas. */
    async tentarAlterar(mudancas: Partial<ConfiguracaoFiscalApi>): Promise<APIResponse> {
        await this.restaurarDepois()
        return this.enviar({ ...await this.configuracao(), ...mudancas })
    }

    async alterar(mudancas: Partial<ConfiguracaoFiscalApi>) {
        await this.verificar(await this.tentarAlterar(mudancas), 'alterar configuração fiscal')
    }

    /** Trocar o certificado não tem volta: os testes só podem mexer na empresa sem certificado ou com o de teste. */
    async temCertificadoProprio(): Promise<boolean> {
        const { certificadoConfigurado, certificadoTitular } = await this.configuracao()
        return certificadoConfigurado && certificadoTitular !== CERTIFICADO_TESTE.titular
    }

    /** Emissão de NFC-e em homologação com o provedor SIMULADO, para o emitente de teste. */
    async ligarNfceSimulada() {
        const emitente = {
            ...EMITENTE_TESTE, emitirNfe: false, ambiente: 'HOMOLOGACAO', provedor: 'SIMULADO', nfceModo: 'SOB_DEMANDA' as const,
        }
        await this.alterar({ ...emitente, emitirNfce: false })
        await this.gravar('post', `${url}/configuracao/certificado`, {
            arquivoBase64: lerCertificadoTeste().toString('base64'), senha: CERTIFICADO_TESTE.senha,
        })
        await this.alterar({ ...emitente, emitirNfce: true })
    }

    /** Devolve a resposta crua: 204 quando a venda não tem nota. */
    respostaNfce(vendaId: number): Promise<APIResponse> {
        return this.request.get(`${url}/nfce/venda/${vendaId}`, { headers: this.headers })
    }

    nfceDaVenda(vendaId: number): Promise<NfceApi> {
        return this.ler(`${url}/nfce/venda/${vendaId}`)
    }

    tentarEmitirNfce(vendaId: number, documento: string | null): Promise<APIResponse> {
        return this.request.post(`${url}/nfce/venda/${vendaId}`, { headers: this.headers, data: { documento } })
    }

    nfcesDoMes(mes: string): Promise<DocumentoFiscalApi[]> {
        return this.ler(`${url}/documentos`, { mes, modelo: 65 })
    }

    async xml(documentoId: number): Promise<string> {
        const resposta = await this.request.get(`${url}/documentos/${documentoId}/xml`, { headers: this.headers })
        return (await this.verificar(resposta, 'baixar o XML da nota')).text()
    }

    /** Devolve a resposta crua: os testes conferem também a recusa. */
    xmlDoMes(mes: string): Promise<APIResponse> {
        return this.request.get(`${url}/documentos/xml-do-mes`, { headers: this.headers, params: { mes } })
    }

    async quantidadeNoSaneamento(codigo: 'PRODUTO_FISCAL' | 'FORNECEDOR_SEM_DOCUMENTO'): Promise<number> {
        const { grupos } = await this.ler<SaneamentoApi>(`${url}/saneamento`)
        const grupo = grupos.find(g => g.codigo === codigo)
        if (!grupo) throw new Error(`Grupo ${codigo} não veio no saneamento`)
        return grupo.quantidade
    }

    // cscToken nulo mantém o CSC salvo: a API nunca devolve o valor dele
    private enviar(dados: Partial<ConfiguracaoFiscalApi>): Promise<APIResponse> {
        return this.request.put(`${url}/configuracao`, { headers: this.headers, data: { cscToken: null, ...dados } })
    }
}
