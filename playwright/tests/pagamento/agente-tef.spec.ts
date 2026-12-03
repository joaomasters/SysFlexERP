import { test, expect } from '../../fixtures'
import { faker } from '@faker-js/faker'
import type { APIRequestContext, Page } from '@playwright/test'

// Precisa do SysFlex Agente TEF em modo SIMULADO rodando neste computador (agente-tef/, ver docs/MAQUININHAS.md),
// com a origem do frontend de teste liberada em "origens". Ex.: E2E_AGENTE_TEF=http://127.0.0.1:17581
// O frontend precisa ter sido iniciado com VITE_TEF_SITEF=true (chave da funcionalidade, shared/featureFlags.ts).
const agente = process.env.E2E_AGENTE_TEF
const headers = { Authorization: `Bearer ${process.env.E2E_TOKEN}` }

async function criarPinpad(request: APIRequestContext) {
    const nome = `Pinpad Sicredi ${faker.string.alphanumeric(5)}`
    const resp = await request.post('/api/maquininhas/terminais', {
        headers,
        data: { nome, provedor: 'SICREDI', modoIntegracao: 'AGENTE_LOCAL', agenteUrl: agente,
            aceitaDebito: true, aceitaCredito: true, maxParcelas: 6, ativo: true },
    })
    expect(resp.ok()).toBeTruthy()
    return nome
}

/** Comanda aberta com um item no caixa do usuário de teste. */
async function abrirVenda(request: APIRequestContext) {
    const usuarioId = JSON.parse(Buffer.from(process.env.E2E_TOKEN!.split('.')[1], 'base64url').toString()).usuarioId
    let caixa = await request.get(`/api/pdv/caixa/aberto?operadorId=${usuarioId}`, { headers })
    if (!caixa.ok()) caixa = await request.post('/api/pdv/caixa/abrir?valorAbertura=100', { headers })
    const produtos = await (await request.get('/api/estoque/produtos', { headers })).json()
    const produto = produtos.find((p: { nome: string }) => p.nome.toUpperCase() === 'PICANHA')
    const venda = await (await request.post('/api/pdv/vendas/abrir', { headers, data: { caixaId: (await caixa.json()).id } })).json()
    await request.post(`/api/pdv/vendas/${venda.id}/itens`, {
        headers, data: { produtoId: produto.id, quantidade: 1, tipoEntrada: 'MANUAL' },
    })
    return venda.id as number
}

/** Abre o pagamento da comanda no método pedido, com o pinpad escolhido e o valor digitado. */
async function pagarNoPinpad(page: Page, vendaId: number, nomePinpad: string, tecla: 'F2' | 'F3', centavos: string) {
    await page.goto('/pdv')
    await page.getByRole('button', { name: new RegExp(`Comanda #${vendaId}\\b`) }).click()
    await expect(page.getByRole('button', { name: /FINALIZAR/ })).toBeEnabled()
    await page.keyboard.press('F10')
    await page.keyboard.press(tecla)
    const painel = page.locator('div.space-y-3').filter({ has: page.getByRole('button', { name: /Venda manual/ }) }).last()
    await painel.locator('select').first().selectOption({ label: `${nomePinpad} · Sicredi` })
    await painel.getByPlaceholder('0,00').fill(centavos)
    return painel
}

test.describe('Pinpad SiTef pelo SysFlex Agente TEF', () => {
    test.skip(!agente, 'Defina E2E_AGENTE_TEF com o endereço do agente TEF em modo SIMULADO')
    // Um pinpad atende uma cobrança por vez
    test.describe.configure({ mode: 'serial' })

    test('Deve cobrar crédito parcelado no pinpad, registrar e confirmar no SiTef', async ({ page, request }) => {
        const nome = await criarPinpad(request)
        const painel = await pagarNoPinpad(page, await abrirVenda(request), nome, 'F3', '1500')
        await painel.locator('select').nth(1).selectOption('2')

        const criada = page.waitForResponse(r => r.url().endsWith('/api/pagamento/transacoes') && r.request().method() === 'POST')
        await painel.getByRole('button', { name: /Enviar para maquininha/ }).click()
        const transacaoId = (await (await criada).json()).id

        // Mensagens do SiTef aparecem no painel enquanto o cliente usa o pinpad
        await expect(page.getByTestId('interacao-tef')).toBeVisible()
        await expect(page.getByText(/R\$\s*15,00 aprovado em 2x · MASTERCARD · NSU \d+/)).toBeVisible({ timeout: 20_000 })
        await expect(page.getByRole('button', { name: 'Imprimir comprovante' })).toBeVisible()

        // Registrada no SysFlex com os dados do SiTef e confirmada no agente
        const t = await (await request.get(`/api/pagamento/transacoes/${transacaoId}`, { headers })).json()
        expect(t).toMatchObject({ status: 'APROVADA', bandeira: 'MASTERCARD', parcelas: 2 })
        const noAgente = await (await request.get(`${agente}/transacoes/SYSFLEX-TT-${transacaoId}`)).json()
        expect(noAgente).toMatchObject({ estado: 'APROVADA', confirmacao: 'CONFIRMADA' })
        expect(noAgente.resultado.nsu).toBe(t.nsu)
    })

    test('Deve levar a pergunta do SiTef ao caixa e seguir com a resposta', async ({ page, request }) => {
        const nome = await criarPinpad(request)
        // No simulador, valor final ,07 faz o SiTef perguntar se confirma (cartão do exterior)
        const painel = await pagarNoPinpad(page, await abrirVenda(request), nome, 'F2', '1007')
        await painel.getByRole('button', { name: /Enviar para maquininha/ }).click()

        await expect(page.getByText('Cartao emitido no exterior. Confirma a transacao?')).toBeVisible({ timeout: 15_000 })
        await page.keyboard.press('s')
        await expect(page.getByText(/R\$\s*10,07 aprovado · VISA ELECTRON/)).toBeVisible({ timeout: 20_000 })
    })

    test('Deve mostrar a recusa do autorizador e permitir tentar de novo', async ({ page, request }) => {
        const nome = await criarPinpad(request)
        // No simulador, valor final ,05 é negado por saldo insuficiente
        const painel = await pagarNoPinpad(page, await abrirVenda(request), nome, 'F2', '1005')
        await painel.getByRole('button', { name: /Enviar para maquininha/ }).click()

        await expect(page.getByText('Não aprovado')).toBeVisible({ timeout: 20_000 })
        await expect(page.getByText(/saldo insuficiente/)).toBeVisible()
        await expect(page.getByRole('button', { name: /Tentar novamente/ })).toBeVisible()
    })

    test('Deve cancelar no pinpad pela pergunta em aberto', async ({ page, request }) => {
        const nome = await criarPinpad(request)
        const painel = await pagarNoPinpad(page, await abrirVenda(request), nome, 'F2', '1007')
        await painel.getByRole('button', { name: /Enviar para maquininha/ }).click()
        await expect(page.getByText('Cartao emitido no exterior. Confirma a transacao?')).toBeVisible({ timeout: 15_000 })

        await page.getByRole('button', { name: 'Cancelar operação no pinpad' }).click()
        await expect(page.getByText('Não aprovado')).toBeVisible({ timeout: 15_000 })
        await expect(page.getByText(/Operação cancelada/)).toBeVisible()
    })

    test('Deve abrir o menu administrativo do SiTef na tela de maquininhas', async ({ page, request }) => {
        const nome = await criarPinpad(request)
        await page.goto('/acesso/maquininhas')
        await page.getByRole('row').filter({ hasText: nome }).getByTitle(/Funções TEF/).click()

        await expect(page.getByText('Agente conectado')).toBeVisible()
        await expect(page.getByText('Simulado (não cobra)')).toBeVisible()
        await page.getByRole('button', { name: 'Abrir menu administrativo' }).click()
        await page.getByRole('button', { name: /Reimpressao do ultimo comprovante/ }).click()
        await expect(page.getByText('Operação concluída no SiTef')).toBeVisible({ timeout: 15_000 })
        await expect(page.getByRole('button', { name: 'Imprimir comprovante' })).toBeVisible()
    })
})
