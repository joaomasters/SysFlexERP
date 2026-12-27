import { test, expect } from '../../fixtures'
import { faker } from '@faker-js/faker'
import { ambiente } from '../../support/ambiente'
import { centavos, notaComTroco, num } from '../../support/dados/dinheiro'

/** Aceita todos os cartões. Com ela ativa, a tela sempre abre na maquininha, e não na venda manual. */
const maquininha = () => ({
    nome: `Vale ${faker.string.alphanumeric(5)}`,
    provedor: 'SICREDI',
    modoIntegracao: 'MANUAL',
    aceitaVoucher: true,
})

test.describe('Atalhos do pagamento', () => {
    test('Deve escolher a forma de pagamento pelo F1–F6 e alternar a venda manual com F7', async ({ page, pdvPage, pdvApi, maquininhasApi, evidencia }) => {
        const { pagamento } = pdvPage
        // Uma maquininha integrada qualquer, para o seletor aparecer
        await maquininhasApi.criarTerminal({
            nome: `Caixa ${faker.string.alphanumeric(5)}`,
            provedor: 'MERCADO_PAGO',
            modoIntegracao: 'API_NUVEM',
            identificadorDispositivo: 'PAX_TESTE',
        })
        const { vendaId } = await pdvApi.abrirVendaComItem()

        await test.step('Abrir o pagamento com F10', async () => {
            await pdvPage.abrirComanda(vendaId)
            await expect(pdvPage.btnFinalizar).toBeEnabled()
            await page.keyboard.press('F10')
            await expect(pagamento.titulo).toBeVisible()
            await evidencia('01 - Pagamento aberto')
        })

        await test.step('F2 escolhe débito e F7 alterna a venda manual', async () => {
            await page.keyboard.press('F2')
            await expect(pagamento.formaEscolhida('Débito')).toBeVisible()
            await expect(pagamento.btnVendaManual).toHaveAttribute('aria-pressed', 'false')

            await page.keyboard.press('F7')
            await expect(pagamento.btnVendaManual).toHaveAttribute('aria-pressed', 'true')
            await expect(pagamento.btnRegistrarVendaManual).toBeVisible()
            await evidencia('02 - Débito em venda manual')

            await page.keyboard.press('F7')
            await expect(pagamento.btnEnviarMaquininha).toBeVisible()
        })

        await test.step('F3, F4, F1, F6 e F5 escolhem as outras formas', async () => {
            await page.keyboard.press('F3')
            await expect(pagamento.formaEscolhida('Crédito')).toBeVisible()
            // F4 é PIX aqui dentro, e não "Sair da comanda" do PDV
            await page.keyboard.press('F4')
            await expect(pagamento.formaEscolhida('PIX')).toBeVisible()
            await expect(pagamento.titulo).toBeVisible()
            await page.keyboard.press('F1')
            await expect(pagamento.formaEscolhida('Dinheiro')).toBeVisible()
            await page.keyboard.press('F6')
            await expect(pagamento.formaEscolhida('Fiado')).toBeVisible()
            await page.keyboard.press('F5')
            await expect(pagamento.formaEscolhida('Cheque')).toBeVisible()
            await evidencia('03 - Cheque escolhido pelo teclado')
        })
    })

    test('Deve registrar a venda manual só pelo teclado (F2, F7, F8, F8)', async ({ page, pdvPage, pdvApi, maquininhasApi, evidencia }) => {
        const { pagamento } = pdvPage
        await maquininhasApi.criarTerminal(maquininha())
        const { vendaId } = await pdvApi.abrirVendaComItem()

        await test.step('Escolher débito em venda manual', async () => {
            await pdvPage.abrirComanda(vendaId)
            await expect(pdvPage.btnFinalizar).toBeEnabled()
            await page.keyboard.press('F10')
            await page.keyboard.press('F2')
            await expect(pagamento.btnVendaManual).toHaveAttribute('aria-pressed', 'false')
            await page.keyboard.press('F7')
            await expect(pagamento.btnRegistrarVendaManual).toBeVisible()
            await expect(pagamento.btnRegistrarVendaManual).toContainText('[F8]')
            await evidencia('01 - Débito em venda manual')
        })

        await test.step('Confirmar com o NSU quita a venda', async () => {
            await pagamento.confirmarComNsu('123456')
            // Venda quitada: o pagamento entra na lista e o painel do cartão sai
            await expect(pagamento.comNsu('123456')).toBeVisible()
            await expect(pagamento.btnFinalizarNaoFiscal).toBeEnabled()
            await evidencia('02 - Venda quitada')
        })
    })

    test('Deve cobrar no voucher (vale) com F9 na maquininha que aceita voucher', async ({ page, pdvPage, pdvApi, maquininhasApi, evidencia }) => {
        const { pagamento } = pdvPage
        const terminal = await maquininhasApi.criarTerminal(maquininha())
        expect(terminal.aceitaVoucher).toBe(true)

        const { vendaId, total } = await pdvApi.abrirVendaComItem()
        const caixaId = await pdvApi.caixaAberto()
        const { totalVoucher: voucherAntes } = await pdvApi.fechamentoDoCaixa(caixaId)

        await test.step('F9 escolhe voucher, sem cancelar a venda', async () => {
            await pdvPage.abrirComanda(vendaId)
            await expect(pdvPage.btnFinalizar).toBeEnabled()
            await page.keyboard.press('F10')
            await page.keyboard.press('F9')
            await expect(pagamento.formaEscolhida('Voucher')).toBeVisible()
            // O pagamento continua aberto: F9 aqui é Voucher, não "Cancelar venda"
            await expect(pdvPage.cancelarVenda.titulo).toHaveCount(0)
            await evidencia('01 - Voucher escolhido')
        })

        await test.step('Cobrar na maquininha que aceita voucher', async () => {
            await pagamento.escolherMaquininha(terminal.nome, 'Sicredi')
            await pagamento.confirmarComNsu('777001')
            await expect(pagamento.comNsu('777001')).toBeVisible()
            await expect(pagamento.lancado('VOUCHER')).toBeVisible()
            await evidencia('02 - Voucher lançado')
        })

        await test.step('Finalizar soma o voucher no fechamento do caixa', async () => {
            await page.keyboard.press('F10')
            await expect(pdvPage.vendaFinalizada.perguntaImpressao).toBeVisible()
            // No fechamento do caixa o voucher aparece separado do débito.
            // "Pelo menos": outros testes em paralelo também lançam voucher neste mesmo caixa
            const { totalVoucher } = await pdvApi.fechamentoDoCaixa(caixaId)
            expect(totalVoucher).toBeGreaterThanOrEqual(voucherAntes + total - 0.001)
            await evidencia('03 - Venda finalizada')
        })
    })

    test('Deve dividir o pagamento em débito, crédito, voucher e dinheiro', async ({ page, pdvPage, pdvApi, maquininhasApi, evidencia }) => {
        const { pagamento } = pdvPage
        await maquininhasApi.criarTerminal(maquininha())
        const { vendaId, total } = await pdvApi.abrirVendaComItem()

        // 30% no débito, 20% no crédito, 10% no voucher e o resto em dinheiro, em centavos
        const totalCentavos = centavos(total)
        const debito = Math.floor(totalCentavos * 0.3)
        const credito = Math.floor(totalCentavos * 0.2)
        const voucher = Math.floor(totalCentavos * 0.1)
        const faltaApos = (...pagos: number[]) => (totalCentavos - pagos.reduce((s, p) => s + p, 0)) / 100

        await test.step('Cartão acima do que falta fica bloqueado', async () => {
            await pdvPage.abrirComanda(vendaId)
            await expect(pdvPage.btnFinalizar).toBeEnabled()
            await page.keyboard.press('F10')
            await page.keyboard.press('F2')
            await pagamento.valor.fill(String(totalCentavos + 1000))
            await expect(pagamento.cartaoSemTroco(num(total))).toBeVisible()
            await expect(pagamento.btnCobrarCartao).toBeDisabled()
            await evidencia('01 - Cartão não dá troco')
        })

        await test.step('Débito de 30% reduz o que falta', async () => {
            await pagamento.lancarCartaoManual('Débito', String(debito), '1001')
            await expect(pagamento.registradoManualmente(num(debito / 100), '1001')).toBeVisible()
            await expect(pagamento.falta(num(faltaApos(debito)))).toBeVisible()
            // O próximo pagamento já vem com o que falta
            await expect(pagamento.valor).toHaveValue(num(faltaApos(debito)))
            await evidencia('02 - Débito lançado')
        })

        await test.step('Crédito de 20% e voucher de 10% deixam o resto para o dinheiro', async () => {
            await pagamento.lancarCartaoManual('Crédito', String(credito), '1002')
            await expect(pagamento.falta(num(faltaApos(debito, credito)))).toBeVisible()
            await pagamento.lancarCartaoManual('Voucher', String(voucher), '1003')
            await expect(pagamento.falta(num(faltaApos(debito, credito, voucher)))).toBeVisible()
            await evidencia('03 - Crédito e voucher lançados')
        })

        await test.step('Dinheiro quita a venda e dá troco', async () => {
            const emDinheiro = faltaApos(debito, credito, voucher)
            const nota = notaComTroco(emDinheiro)
            await page.keyboard.press('F1')
            await pagamento.escolherNota(num(nota))
            await page.keyboard.press('F8')
            await expect(pagamento.trocoADevolver(num(nota - emDinheiro))).toBeVisible()
            await expect(pagamento.btnFinalizarNaoFiscal).toBeEnabled()
            for (const forma of ['DEBITO', 'CREDITO', 'VOUCHER', 'DINHEIRO'] as const) {
                await expect(pagamento.lancado(forma)).toBeVisible()
            }
            await evidencia('04 - Venda quitada em quatro formas')
        })

        await test.step('Finalizar com F10', async () => {
            await page.keyboard.press('F10')
            await expect(pdvPage.vendaFinalizada.perguntaImpressao).toBeVisible()
            await evidencia('05 - Venda finalizada')
        })
    })

    test('Deve cancelar a venda com F9 só com a senha do administrador', async ({ page, pdvPage, pdvApi, evidencia }) => {
        const { vendaId } = await pdvApi.abrirVendaComItem()

        await test.step('F9 pede a senha e Esc mantém a venda', async () => {
            await pdvPage.abrirComanda(vendaId)
            await expect(pdvPage.btnFinalizar).toBeEnabled()
            await expect(pdvPage.btnCancelarVenda).toBeVisible()
            await expect(pdvPage.btnCancelarVenda).toContainText('F9')
            await page.keyboard.press('F9')
            await expect(pdvPage.cancelarVenda.titulo).toBeVisible()
            await expect(pdvPage.cancelarVenda.btnConfirmar).toBeDisabled()
            await evidencia('01 - Senha para cancelar')
            await page.keyboard.press('Escape')
            await expect(pdvPage.cancelarVenda.titulo).toHaveCount(0)
        })

        await test.step('A senha do administrador cancela a venda', async () => {
            await page.keyboard.press('F9')
            // O campo já vem com o foco; sem senha, Enter não cancela
            await expect(pdvPage.cancelarVenda.senha).toBeFocused()
            await page.keyboard.press('Enter')
            await expect(pdvPage.cancelarVenda.titulo).toBeVisible()
            await expect(pdvPage.cancelarVenda.btnConfirmar).toBeDisabled()
            await pdvPage.cancelarVenda.autorizar(ambiente.senhaAdministrador)
            await expect(pdvPage.aviso('Venda cancelada')).toBeVisible()
            await expect(pdvPage.cancelarVenda.titulo).toHaveCount(0)
            await evidencia('02 - Venda cancelada')
        })
    })
})

test.describe('Troco e janela de pagamento', () => {
    test('Deve mostrar o troco da nota escolhida e finalizar só pelo teclado (F8, F10)', async ({ page, pdvPage, pdvApi, evidencia }) => {
        const { pagamento } = pdvPage
        const { vendaId, total } = await pdvApi.abrirVendaComItem()
        const nota = notaComTroco(total)
        const troco = num(nota - total)

        await test.step('Escolher uma nota maior que o total mostra o troco', async () => {
            await pdvPage.abrirComanda(vendaId)
            await expect(pdvPage.btnFinalizar).toBeEnabled()
            await page.keyboard.press('F10')
            await page.keyboard.press('F1')
            await pagamento.escolherNota(num(nota))
            await expect(pagamento.trocoParaCliente).toBeVisible()
            await expect(pagamento.trocoParaCliente).toContainText(`R$ ${troco}`)
            await evidencia('01 - Troco para o cliente')
        })

        await test.step('F8 lança o dinheiro e F10 finaliza', async () => {
            await page.keyboard.press('F8')
            await expect(pagamento.trocoADevolver(troco)).toBeVisible()
            await expect(pagamento.btnFinalizarNaoFiscal).toBeEnabled()
            await page.keyboard.press('F10')
            await expect(pdvPage.vendaFinalizada.perguntaImpressao).toBeVisible()
            await evidencia('02 - Venda finalizada')
        })
    })

    test('Deve fechar a janela de pagamento com Esc', async ({ page, pdvPage, pdvApi, evidencia }) => {
        const { vendaId } = await pdvApi.abrirVendaComItem()

        await test.step('Abrir com F10 e fechar com Esc', async () => {
            await pdvPage.abrirComanda(vendaId)
            await expect(pdvPage.btnFinalizar).toBeEnabled()
            await page.keyboard.press('F10')
            await expect(pdvPage.pagamento.titulo).toBeVisible()
            await page.keyboard.press('Escape')
            await expect(pdvPage.pagamento.titulo).toHaveCount(0)
            await evidencia('01 - Pagamento fechado')
        })
    })
})
