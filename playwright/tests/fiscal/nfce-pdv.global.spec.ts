import type { Page } from '@playwright/test'
import { test, expect } from '../../fixtures'
import type { PdvApi } from '../../api/pdv/PdvApi'
import type { ProdutosApi } from '../../api/estoque/produtos/ProdutosApi'
import type { PdvPage } from '../../pages/pdv/PdvPage'
import { mesAtual } from '../../support/dados/datas'
import { num } from '../../support/dados/dinheiro'

/*
 NFC-e no PDV (botão NFC-e / F11 e "CPF na nota?") com o provedor SIMULADO, que só existe com o backend rodando com
 FISCAL_PROVEDOR_SIMULADO=true. Liga a emissão da empresa inteira: por isso é um *.global.spec,
 que roda depois dos outros testes (ver playwright.config.ts), e desliga no fim.
*/
const CPF = '52998224725'
// O provedor simulado "fica sem resposta" para este CPF (ProvedorFiscalSimulado.CPF_SEM_RESPOSTA)
const CPF_SEM_RESPOSTA = '11144477735'

/** Comanda com um produto criado pelo teste: os da base podem não ter os dados fiscais que a nota exige. */
async function abrirVendaFiscal(pdvApi: PdvApi, produtosApi: ProdutosApi) {
    const produto = await produtosApi.criar({ unidadeMedida: 'KG', precoVenda: 69.9, estoqueAtual: 5 })
    const { id: vendaId } = await pdvApi.abrirVenda()
    const { total } = await pdvApi.adicionarItem(vendaId, produto.id)
    return { vendaId, total }
}

/** Paga em dinheiro, valor exato, e para com as duas modalidades de finalização liberadas. */
async function lancarDinheiro(page: Page, pdvPage: PdvPage, venda: { vendaId: number; total: number }) {
    const { pagamento } = pdvPage
    await test.step('Lançar o pagamento em dinheiro', async () => {
        await pdvPage.abrirComanda(venda.vendaId)
        await expect(pdvPage.btnFinalizar).toBeEnabled()
        await page.keyboard.press('F10')
        await page.keyboard.press('F1')
        await expect(pagamento.valor).toHaveValue(num(venda.total))
        await pagamento.btnLancar.click()
        await expect(pagamento.btnFinalizarNaoFiscal).toBeEnabled()
        await expect(pagamento.btnFinalizarNfce).toBeEnabled()
    })
}

test.describe('NFC-e no PDV: venda fiscal e não fiscal', () => {
    test.beforeEach(async ({ fiscalApi }) => {
        const { provedores } = await fiscalApi.configuracao()
        test.skip(!provedores.some(p => p.codigo === 'SIMULADO'), 'Backend sem FISCAL_PROVEDOR_SIMULADO=true')
        test.skip(await fiscalApi.temCertificadoProprio(), 'A empresa tem certificado próprio, e trocar não tem volta')
        await fiscalApi.ligarNfceSimulada()
    })

    test('Deve emitir a NFC-e com o CPF e oferecer o DANFE', async ({ page, pdvPage, pdvApi, produtosApi, fiscalApi, evidencia }) => {
        const venda = await abrirVendaFiscal(pdvApi, produtosApi)
        await lancarDinheiro(page, pdvPage, venda)

        await test.step('F11 pergunta o CPF', async () => {
            await page.keyboard.press('F11')
            await expect(pdvPage.cpfNaNota.janela).toBeVisible()
            await pdvPage.cpfNaNota.documento.fill(CPF)
            await expect(pdvPage.cpfNaNota.documento).toHaveValue('529.982.247-25')
            await evidencia('01 - CPF na nota')
        })

        await test.step('A nota é autorizada', async () => {
            await page.keyboard.press('Enter')
            await expect(pdvPage.vendaFinalizada.perguntaDanfe).toBeVisible()
            const nfce = await fiscalApi.nfceDaVenda(venda.vendaId)
            expect(nfce.status).toBe('AUTORIZADA')
            expect(nfce.destinatarioDocumento).toBe(CPF)
            expect(nfce.chave).toMatch(/^4\d{43}$/)
            expect(nfce.qrCodeSvg).toContain('<svg')
            await evidencia('02 - NFC-e autorizada')
        })
    })

    test('Deve baixar o XML da nota pela lista do mês, e só levar produção no .zip do contador', async ({ emissaoFiscalPage, emissaoFiscalPage: { documentos }, pdvApi, produtosApi, fiscalApi, evidencia }) => {
        const { vendaId, total } = await abrirVendaFiscal(pdvApi, produtosApi)
        await pdvApi.fecharVendaEmDinheiro(vendaId, total)
        const emissao = await fiscalApi.tentarEmitirNfce(vendaId, null)
        expect(emissao.ok(), await emissao.text()).toBeTruthy()

        const nota = await test.step('A nota está na lista do mês, com o XML à parte', async () => {
            const daVenda = (await fiscalApi.nfcesDoMes(mesAtual())).find(d => d.vendaId === vendaId)!
            expect(daVenda).toMatchObject({ status: 'AUTORIZADA', temXml: true })
            expect(daVenda.xml).toBeUndefined()   // a lista não carrega o XML
            expect(await fiscalApi.xml(daVenda.id)).toContain(`<chNFe>${daVenda.chave}</chNFe>`)
            return daVenda
        })

        await test.step('Só há homologação: o .zip do mês avisa em vez de vir vazio', async () => {
            const zip = await fiscalApi.xmlDoMes(mesAtual())
            expect(zip.status()).toBe(422)
            expect((await zip.json()).message).toContain('Nenhuma nota de produção')
        })

        await test.step('Baixar pela tela', async () => {
            await emissaoFiscalPage.abrir()
            await emissaoFiscalPage.abrirDocumentos()
            await expect(documentos.mes).toHaveValue(mesAtual())
            await expect(documentos.btnBaixarXmlsDoMes).toBeDisabled()
            const xml = await documentos.baixarXml(nota.serie, nota.numero)
            expect(xml.suggestedFilename()).toBe(`${nota.chave}-nfce.xml`)
            await evidencia('01 - Documentos emitidos')
        })
    })

    test('Deve finalizar pela impressora (F10) sem falar com a SEFAZ', async ({ page, pdvPage, pdvApi, produtosApi, fiscalApi, evidencia }) => {
        const venda = await abrirVendaFiscal(pdvApi, produtosApi)
        await lancarDinheiro(page, pdvPage, venda)

        await page.keyboard.press('F10')
        await expect(pdvPage.vendaFinalizada.perguntaImpressao).toBeVisible()
        await expect(pdvPage.cpfNaNota.janela).toHaveCount(0)
        expect((await fiscalApi.respostaNfce(venda.vendaId)).status()).toBe(204)
        await evidencia('01 - Venda não fiscal')
    })

    test('Deve emitir para o consumidor não identificado com Enter em branco', async ({ page, pdvPage, pdvApi, produtosApi, fiscalApi, evidencia }) => {
        const venda = await abrirVendaFiscal(pdvApi, produtosApi)
        await lancarDinheiro(page, pdvPage, venda)

        await page.keyboard.press('F11')
        await expect(pdvPage.cpfNaNota.janela).toBeVisible()
        await page.keyboard.press('Enter')
        await expect(pdvPage.vendaFinalizada.perguntaDanfe).toBeVisible()
        const nfce = await fiscalApi.nfceDaVenda(venda.vendaId)
        expect(nfce.status).toBe('AUTORIZADA')
        expect(nfce.destinatarioDocumento).toBeNull()
        await evidencia('01 - NFC-e sem CPF')
    })

    test('Não deve fechar a venda com CPF errado, e Esc volta ao pagamento', async ({ page, pdvPage, pdvApi, produtosApi, evidencia }) => {
        const venda = await abrirVendaFiscal(pdvApi, produtosApi)
        await lancarDinheiro(page, pdvPage, venda)

        await test.step('CPF com dígito errado é recusado', async () => {
            await page.keyboard.press('F11')
            await pdvPage.cpfNaNota.documento.fill('52998224724')
            await page.keyboard.press('Enter')
            await expect(pdvPage.cpfNaNota.documentoInvalido).toBeVisible()
            await evidencia('01 - CPF inválido')
        })

        await test.step('Esc volta com o pagamento ainda lançado', async () => {
            await page.keyboard.press('Escape')
            await expect(pdvPage.cpfNaNota.janela).toHaveCount(0)
            await expect(pdvPage.pagamento.btnFinalizarNfce).toBeEnabled()
        })
    })

    test('Não deve permitir nova emissão com resultado desconhecido até a consulta resolver', async ({ page, pdvPage, emissaoFiscalPage, emissaoFiscalPage: { documentos }, pdvApi, produtosApi, fiscalApi, toast, evidencia }) => {
        const venda = await abrirVendaFiscal(pdvApi, produtosApi)
        await lancarDinheiro(page, pdvPage, venda)

        await test.step('Sem resposta da SEFAZ, a janela só oferece consultar ou desistir da nota', async () => {
            await page.keyboard.press('F11')
            await pdvPage.cpfNaNota.documento.fill(CPF_SEM_RESPOSTA)
            await expect(pdvPage.cpfNaNota.documento).toHaveValue('111.444.777-35')
            await page.keyboard.press('Enter')
            await expect(pdvPage.emissaoNfce.semResposta).toBeVisible()
            await expect(pdvPage.emissaoNfce.btnConsultar).toBeVisible()
            await expect(pdvPage.emissaoNfce.btnTentarNovamente).toHaveCount(0)
            await evidencia('01 - Sem resposta da SEFAZ')
        })

        await test.step('Concluir sem a nota imprime o comprovante não fiscal', async () => {
            await pdvPage.emissaoNfce.btnConcluirSemNfce.click()
            await expect(pdvPage.vendaFinalizada.perguntaImpressao).toBeVisible()
        })

        const nfce = await test.step('O servidor bloqueia outra emissão', async () => {
            const pendente = await fiscalApi.nfceDaVenda(venda.vendaId)
            expect(pendente.status).toBe('DESCONHECIDO')
            expect(pendente.chave).toMatch(/^4\d{43}$/)   // gravada antes do envio
            const outra = await fiscalApi.tentarEmitirNfce(venda.vendaId, CPF)
            expect(outra.status()).toBe(422)
            expect((await outra.json()).message).toContain('resultado desconhecido')
            return pendente
        })

        await test.step('Consultar a situação na lista resolve a mesma nota', async () => {
            await emissaoFiscalPage.abrir()
            await emissaoFiscalPage.abrirDocumentos()
            await expect(documentos.avisoResultadoDesconhecido).toBeVisible()
            await expect(documentos.nota(nfce.numero)).toContainText('Resultado desconhecido')
            await documentos.consultarSituacao(nfce.numero)
            await expect(toast.comMensagem('Situação na SEFAZ: Autorizada')).toBeVisible()
            await expect(documentos.nota(nfce.numero)).toContainText('Autorizada')
            await evidencia('02 - Nota resolvida pela consulta')

            expect(await fiscalApi.nfceDaVenda(venda.vendaId)).toMatchObject({ status: 'AUTORIZADA', chave: nfce.chave })
        })
    })

    test('Deve concluir a venda fiscal consultando a SEFAZ na própria janela do PDV', async ({ page, pdvPage, pdvApi, produtosApi, fiscalApi, evidencia }) => {
        const venda = await abrirVendaFiscal(pdvApi, produtosApi)
        await lancarDinheiro(page, pdvPage, venda)

        await test.step('Emitir e ficar sem resposta', async () => {
            await page.keyboard.press('F11')
            await pdvPage.cpfNaNota.documento.fill(CPF_SEM_RESPOSTA)
            await page.keyboard.press('Enter')
            await expect(pdvPage.emissaoNfce.semResposta).toBeVisible()
        })

        await test.step('Enter consulta e autoriza, sem emitir outra nota', async () => {
            await expect(pdvPage.emissaoNfce.btnConsultar).toBeFocused()
            await page.keyboard.press('Enter')
            await expect(pdvPage.vendaFinalizada.perguntaDanfe).toBeVisible()
            expect((await fiscalApi.nfceDaVenda(venda.vendaId)).status).toBe('AUTORIZADA')
            const daVenda = (await fiscalApi.nfcesDoMes(mesAtual())).filter(d => d.vendaId === venda.vendaId)
            expect(daVenda).toHaveLength(1)
            await evidencia('01 - Autorizada pela consulta')
        })
    })

    test('Deve mostrar o número pulado e inutilizá-lo pela tela', async ({ emissaoFiscalPage, emissaoFiscalPage: { documentos }, fiscalApi, evidencia }) => {
        const { nfceProximoNumero: pulado } = await fiscalApi.configuracao()

        await test.step('Avançar dois números sem emitir; voltar é recusado', async () => {
            await fiscalApi.alterar({ nfceProximoNumero: pulado + 2 })
            expect((await fiscalApi.tentarAlterar({ nfceProximoNumero: 1 })).status()).toBe(422)
        })

        await test.step('A faixa aparece sem documento', async () => {
            await emissaoFiscalPage.abrir()
            await emissaoFiscalPage.abrirDocumentos()
            await expect(documentos.lacuna(pulado, pulado + 1)).toContainText('Sem documento')
            await evidencia('01 - Números a inutilizar')
        })

        await test.step('Inutilizar tira a faixa da lista', async () => {
            await documentos.inutilizar(pulado, pulado + 1, 'Numeracao pulada no teste automatizado')
            await expect(emissaoFiscalPage.aviso(`Números ${pulado} a ${pulado + 1} inutilizados.`)).toBeVisible()
            await expect(documentos.lacuna(pulado, pulado + 1)).toHaveCount(0)
        })
    })

    // A venda com produto antigo sem NCM é coberta no NfceServiceTest
    test('Não deve gravar produto sem NCM', async ({ produtosApi }) => {
        const produto = await produtosApi.criar()
        const semNcm = await produtosApi.tentarAlterar(produto, { ncm: null })
        expect(semNcm.status()).toBe(422)
        expect((await semNcm.json()).message).toContain('NCM')
    })
})
