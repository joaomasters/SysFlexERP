import { test, expect } from '../../fixtures'
import { CERTIFICADO_TESTE } from '../../support/fiscal/certificado'
import { mesAtual } from '../../support/dados/datas'

test.describe('Emissão de notas (NFC-e / NF-e)', () => {
    // Um de cada vez: todos leem ou mudam a mesma configuração fiscal da empresa. Nenhum depende do anterior
    test.describe.configure({ mode: 'default' })

    test('Deve ficar no cupom não fiscal, sem deixar ligar a NFC-e com pendências', async ({ emissaoFiscalPage, fiscalApi, evidencia }) => {
        await fiscalApi.alterar({ emitirNfce: false, emitirNfe: false, provedor: 'NENHUM' })

        await emissaoFiscalPage.abrir()
        await expect(emissaoFiscalPage.avisoCupomNaoFiscal).toBeVisible()
        await expect(emissaoFiscalPage.emitirNfce).toBeDisabled()
        // Uma pendência para cada modelo de nota
        await expect(emissaoFiscalPage.aviso('Ainda não há provedor de comunicação com a SEFAZ')).toHaveCount(2)
        await evidencia('01 - NFC-e bloqueada por pendências')
    })

    test('Deve salvar o emitente do Paraná e o certificado A1, e as pendências diminuem', async ({ emissaoFiscalPage, fiscalApi, toast, evidencia }) => {
        test.skip(await fiscalApi.temCertificadoProprio(), 'A empresa tem certificado próprio, e trocar não tem volta')
        await fiscalApi.alterar({ emitirNfce: false, emitirNfe: false, provedor: 'NENHUM' })

        await test.step('Salvar o emitente', async () => {
            await emissaoFiscalPage.abrir()
            await emissaoFiscalPage.preencherEmitente({
                razaoSocial: 'Loja Teste Ltda', cnpj: '11.222.333/0001-81', inscricaoEstadual: '123.45678-50',
                logradouro: 'Rua XV de Novembro', numero: '100', bairro: 'Centro', municipio: 'Rolândia',
                codigoIbge: '4122404', cep: '86600-000', cscId: '000001', cscToken: 'CSC-DE-TESTE-123',
            })
            await emissaoFiscalPage.btnSalvar.click()
            await expect(toast.comMensagem('Configuração fiscal salva.')).toBeVisible()
        })

        await test.step('Enviar o certificado', async () => {
            await emissaoFiscalPage.enviarCertificado(CERTIFICADO_TESTE.arquivo, CERTIFICADO_TESTE.senha)
            await expect(toast.comMensagem('Certificado digital salvo.')).toBeVisible()
            await expect(emissaoFiscalPage.aviso(CERTIFICADO_TESTE.titular)).toBeVisible()
            await evidencia('01 - Emitente e certificado salvos')
        })

        await test.step('Sobra só a pendência do provedor, e o CSC não é devolvido', async () => {
            const configuracao = await fiscalApi.configuracao()
            expect(configuracao.pendenciasNfe).toEqual([expect.stringContaining('provedor')])
            expect(configuracao.pendenciasNfce).toEqual([expect.stringContaining('provedor')])
            expect(JSON.stringify(configuracao)).not.toContain('CSC-DE-TESTE-123')
            expect(configuracao.cscConfigurado).toBe(true)
            expect(configuracao.cnpj).toBe('11222333000181')
        })

        await test.step('O servidor também recusa ligar com pendência', async () => {
            expect((await fiscalApi.tentarAlterar({ emitirNfce: true })).status()).toBe(422)
        })
    })

    test('Não deve aceitar certificado com senha errada', async ({ emissaoFiscalPage, evidencia }) => {
        await emissaoFiscalPage.abrir()
        await emissaoFiscalPage.enviarCertificado(CERTIFICADO_TESTE.arquivo, 'errada')
        await expect(emissaoFiscalPage.aviso(/confira o arquivo .pfx e a senha/)).toBeVisible()
        await evidencia('01 - Senha do certificado recusada')
    })

    test('Deve avisar quando não há documentos fiscais no mês', async ({ emissaoFiscalPage: { documentos }, emissaoFiscalPage, evidencia }) => {
        await emissaoFiscalPage.abrir()
        await emissaoFiscalPage.abrirDocumentos()
        await expect(documentos.mes).toHaveValue(mesAtual())
        // Um mês anterior ao sistema: a lista com notas é conferida em nfce-pdv.global.spec
        await documentos.mes.fill('2020-01')
        await expect(documentos.nenhumaNota).toBeVisible()
        await evidencia('01 - Mês sem notas')
    })

    test('Deve mostrar o regime tributário com uma única vigência em vigor', async ({ emissaoFiscalPage, evidencia }) => {
        await emissaoFiscalPage.abrir()
        await expect(emissaoFiscalPage.secao('Vigências do regime tributário')).toBeVisible()
        await expect(emissaoFiscalPage.vigenciaAtual).toHaveCount(1)
        await evidencia('01 - Vigência atual')
    })

    test('Deve pedir token e CST de PIS/COFINS no lugar do CSC com a Focus NFe', async ({ emissaoFiscalPage, evidencia }) => {
        await emissaoFiscalPage.abrir()
        // Só escolhe na tela, sem salvar
        await emissaoFiscalPage.provedor.selectOption({ label: 'Focus NFe' })
        await expect(emissaoFiscalPage.secao('Acesso ao provedor fiscal')).toBeVisible()
        await expect(emissaoFiscalPage.tokenHomologacao).toBeVisible()
        await expect(emissaoFiscalPage.pisCofins).toBeVisible()
        await expect(emissaoFiscalPage.secao('CSC da NFC-e')).toHaveCount(0)
        await evidencia('01 - Campos da Focus NFe')
    })

    test('Deve fechar o faturamento do mês com as formas de pagamento e baixar o extrato em CSV', async ({ emissaoFiscalPage, pdvApi, evidencia }) => {
        const { vendaId, total } = await pdvApi.abrirVendaComItem()
        await pdvApi.fecharVendaEmDinheiro(vendaId, total)

        await test.step('As formas de pagamento somam o total', async () => {
            await emissaoFiscalPage.abrir()
            const { totais } = await emissaoFiscalPage.abrirFaturamento()
            const somaFormas = Object.values(totais.porForma).reduce((s, v) => s + Number(v), 0)
            expect(somaFormas).toBeCloseTo(Number(totais.total), 2)
            expect(Number(totais.totalComNfce)).toBeLessThanOrEqual(Number(totais.total))

            await expect(emissaoFiscalPage.mesFaturamento).toHaveValue(mesAtual())
            await expect(emissaoFiscalPage.totalDoMes).toContainText(String(totais.vendas))
            await evidencia('01 - Faturamento do mês')
        })

        await test.step('Baixar o extrato', async () => {
            const extrato = await emissaoFiscalPage.baixarExtrato()
            expect(extrato.suggestedFilename()).toBe(`faturamento-${mesAtual()}.csv`)
        })

        await test.step('Mês sem vendas mostra o aviso', async () => {
            await emissaoFiscalPage.mesFaturamento.fill('2020-01')
            await expect(emissaoFiscalPage.nenhumaVendaNoMes).toBeVisible()
        })
    })

    test('Deve mostrar na prévia do DANFE o código, a quantidade de itens e os tributos da Lei 12.741', async ({ emissaoFiscalPage, comprovantePage, fiscalApi, evidencia }) => {
        await fiscalApi.alterar({ percentualTributos: 4.5 })

        await test.step('Aceitar 4,5% e recusar mais de 100%', async () => {
            expect((await fiscalApi.tentarAlterar({ percentualTributos: 101 })).status()).toBe(400)
            await emissaoFiscalPage.abrir()
            await expect(emissaoFiscalPage.percentualTributos).toHaveValue('4,5')
        })

        await test.step('O cupom comum avisa que não é documento fiscal', async () => {
            await comprovantePage.abrir()
            await expect(comprovantePage.previa).toContainText('NÃO É DOCUMENTO FISCAL')
        })

        await test.step('O DANFE traz os dados da venda de exemplo', async () => {
            await comprovantePage.btnDanfe.click()
            await expect(comprovantePage.previa).toContainText('Documento Auxiliar da Nota Fiscal de Consumidor Eletrônica')
            await expect(comprovantePage.previa).toContainText('P000012 - PICANHA')
            await expect(comprovantePage.previa).toContainText(/Qtd\. total de itens\s*2/)
            // R$ 84,40 x 4,5% = R$ 3,80
            await expect(comprovantePage.previa).toContainText('Tributos Totais Incidentes (Lei Federal 12.741/2012): R$ 3,80 (4,5%)')
            await expect(comprovantePage.previa).not.toContainText('NÃO É DOCUMENTO FISCAL')
            await evidencia('01 - Prévia do DANFE')
        })
    })

    test('Deve registrar na auditoria o antes e o depois da série e do "quando emitir"', async ({ fiscalApi, auditoriaApi }) => {
        const { nfceSerie, nfceModo } = await fiscalApi.configuracao()
        const novaSerie = nfceSerie === 7 ? 8 : 7
        await fiscalApi.alterar({ nfceSerie: novaSerie, nfceModo: nfceModo === 'TODAS' ? 'SOB_DEMANDA' : 'TODAS' })

        const registros = await auditoriaApi.listar({ modulo: 'FISCAL', acao: 'CONFIG_FISCAL' })
        const registro = registros.find(r => r.descricao.includes(`série NFC-e ${nfceSerie} → ${novaSerie}`))
        expect(registro, JSON.stringify(registros.slice(0, 3))).toBeTruthy()
        expect(registro!.descricao).toContain('quando emitir NFC-e')
        expect(registro!.nomeUsuario).toBeTruthy()
    })
})
