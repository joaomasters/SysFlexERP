import { test, expect } from '../../fixtures'
import { CREDENCIAL_VELOCE, type DadosTerminalApi, type MaquininhasApi } from '../../api/maquininhas/MaquininhasApi'
import { ambiente } from '../../support/ambiente'
import { sufixo } from '../../support/dados/texto'

// Precisa do backend com PAGAMENTO_VELOCE_URL apontando para support/veloce-falso.mjs
const veloce = ambiente.veloceFalso

// O simulador aprova ou nega 1,5 s depois da cobrança
const RESPOSTA_DA_VELOCE = { timeout: 15_000 }

const criarMaquininha = async (maquininhasApi: MaquininhasApi, dados: Partial<DadosTerminalApi> = {}) =>
    (await maquininhasApi.criarTerminal({
        nome: `Smart Sicredi ${sufixo()}`, provedor: 'VELOCE', modoIntegracao: 'API_NUVEM', identificadorDispositivo: 'EOIVM', ...dados,
    })).id

test.describe('Maquininha Veloce Smart TEF', () => {
    test.skip(!veloce, 'Defina E2E_VELOCE_FALSO com o endereço do support/veloce-falso.mjs')
    // Um de cada vez: a credencial é uma por empresa, e o simulador só guarda a última cobrança. Nenhum depende do anterior
    test.describe.configure({ mode: 'default' })

    test.beforeEach(async ({ maquininhasApi }) => {
        test.skip(await maquininhasApi.veloceAtiva(), 'A empresa já usa a Veloce, e trocar a credencial não tem volta')
    })

    test('Deve recusar senha errada no teste de conexão e aceitar a certa', async ({ maquininhasPage, maquininhasApi, toast, evidencia }) => {
        await maquininhasApi.restaurarVeloceDepois()
        const cartao = maquininhasPage.adquirente('Veloce Smart TEF')
        await maquininhasPage.abrir()

        for (const [passo, senha, resultado] of [
            ['01 - Senha recusada', 'errada', /Senha incorreta/],
            ['02 - Conexão aceita', CREDENCIAL_VELOCE.senha, /CNPJ 28803350000105 liberado/],
        ] as const) {
            await test.step(passo, async () => {
                await maquininhasPage.configurar('Veloce Smart TEF')
                await maquininhasPage.configuracaoVeloce.salvar({ ...CREDENCIAL_VELOCE, senha })
                await expect(maquininhasPage.configuracaoVeloce.senha).toBeHidden()
                await expect(toast.comMensagem('Veloce Smart TEF atualizado.')).not.toHaveCount(0)
                await maquininhasPage.testarConexao('Veloce Smart TEF')
                await expect(cartao).toContainText(resultado)
                await evidencia(passo)
            })
        }
    })

    test('Deve mandar a cobrança para a maquininha e aprovar pelo aviso da Veloce', async ({ maquininhasApi, pdvApi, transacoesApi, simuladoresApi }) => {
        await maquininhasApi.ativarVeloce()
        const terminalId = await criarMaquininha(maquininhasApi)
        const { vendaId } = await pdvApi.abrirVendaComItem()

        const transacao = await transacoesApi.cobrar({ terminalId, vendaId, tipo: 'CREDITO', parcelas: 2, valor: 10 })
        expect(transacao.status).toBe('PENDENTE')

        await test.step('A Veloce recebe a cobrança com o endereço do aviso', async () => {
            const { pagamento } = await simuladoresApi.ultimoDaVeloce(veloce!)
            expect(pagamento).toMatchObject({
                token: 'EOIVM', cnpj: CREDENCIAL_VELOCE.cnpj, tipo: 1, parcelas: '2', indice: 0, pedido: vendaId,
            })
            expect(pagamento.url_retorno).toMatch(new RegExp(`/api/pagamento/webhook/veloce\\?tenant=${ambiente.empresa}$`))
        })

        await test.step('O aviso aprova a transação sem esperar a consulta do PDV', async () => {
            await expect.poll(async () => (await simuladoresApi.ultimoDaVeloce(veloce!)).aviso?.status, RESPOSTA_DA_VELOCE).toBe(200)
            await expect.poll(() => transacoesApi.buscar(transacao.id), RESPOSTA_DA_VELOCE)
                .toMatchObject({ status: 'APROVADA', nsu: '882342', autorizacao: '076442', bandeira: 'MASTERCARD' })
        })
    })

    test('Deve cobrar PIX na maquininha só quando ela aceita PIX', async ({ maquininhasApi, pdvApi, transacoesApi, simuladoresApi }) => {
        await maquininhasApi.ativarVeloce()
        const { vendaId } = await pdvApi.abrirVendaComItem()
        const pix = { vendaId, tipo: 'PIX', parcelas: 1, valor: 10 } as const

        await test.step('Recusar na maquininha que não aceita PIX', async () => {
            const recusa = await transacoesApi.tentarCobrar({ ...pix, terminalId: await criarMaquininha(maquininhasApi) })
            expect(recusa.status()).toBe(422)
        })

        await test.step('Aprovar na que aceita', async () => {
            const transacao = await transacoesApi.cobrar({ ...pix, terminalId: await criarMaquininha(maquininhasApi, { aceitaPix: true }) })
            expect(transacao.status).toBe('PENDENTE')
            const { pagamento } = await simuladoresApi.ultimoDaVeloce(veloce!)
            expect(pagamento).toMatchObject({ tipo: 3, parcelas: '1', token: 'EOIVM' })
            await expect.poll(() => transacoesApi.buscar(transacao.id), RESPOSTA_DA_VELOCE)
                .toMatchObject({ status: 'APROVADA', tipo: 'PIX' })
        })
    })

    test('Deve mostrar a recusa do cartão', async ({ maquininhasApi, pdvApi, transacoesApi }) => {
        await maquininhasApi.ativarVeloce()
        const terminalId = await criarMaquininha(maquininhasApi)
        const { vendaId } = await pdvApi.abrirVendaComItem()

        // No simulador, valor final ,13 é negado
        const transacao = await transacoesApi.cobrar({ terminalId, vendaId, tipo: 'DEBITO', parcelas: 1, valor: 10.13 })
        await expect.poll(() => transacoesApi.buscar(transacao.id), RESPOSTA_DA_VELOCE)
            .toMatchObject({ status: 'NEGADA', mensagem: expect.stringContaining('Saldo insuficiente') })
    })

    test('Deve cancelar a cobrança que ainda espera o cartão', async ({ maquininhasApi, pdvApi, transacoesApi }) => {
        await maquininhasApi.ativarVeloce()
        const terminalId = await criarMaquininha(maquininhasApi)
        const { vendaId } = await pdvApi.abrirVendaComItem()

        // No simulador, 9,99 fica esperando o cartão
        const transacao = await transacoesApi.cobrar({ terminalId, vendaId, tipo: 'CREDITO', parcelas: 2, valor: 9.99 })
        expect((await transacoesApi.cancelar(transacao.id)).status).toBe('CANCELADA')
    })

    test('Deve explicar quando o token da maquininha não existe na Veloce', async ({ maquininhasApi, pdvApi, transacoesApi }) => {
        await maquininhasApi.ativarVeloce()
        const terminalId = await criarMaquininha(maquininhasApi, { identificadorDispositivo: 'ERRADO' })
        const { vendaId } = await pdvApi.abrirVendaComItem()

        const transacao = await transacoesApi.cobrar({ terminalId, vendaId, tipo: 'CREDITO', parcelas: 2, valor: 10 })
        expect(transacao.status).toBe('ERRO')
        expect(transacao.mensagem).toContain('Dispositivos')
    })
})
