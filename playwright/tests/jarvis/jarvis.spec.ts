import { test, expect } from '../../fixtures'
import { EmpresasApi } from '../../api/admin/tenants/EmpresasApi'
import { ProdutosApi } from '../../api/estoque/produtos/ProdutosApi'
import { JarvisApi } from '../../api/jarvis/JarvisApi'
import type { LoginPage } from '../../pages/auth/LoginPage'
import { ambiente } from '../../support/ambiente'
import { tokenDaVisualizacaoJarvis } from '../../support/navegador/navegador'
import { MonitorDeRede } from '../../support/navegador/rede'
import { sufixo } from '../../support/dados/texto'
import { codigoTotp } from '../../support/dados/totp'

const jarvis = ambiente.jarvis

const TELAS = [
    '/inicio', '/pdv', '/pdv/sangria', '/estoque/produtos', '/estoque/fornecedores', '/estoque/desossa',
    '/estoque/inventario', '/estoque/perdas', '/estoque/validade', '/estoque/recebimento', '/estoque/fichas-desossa',
    '/fiscal/notas', '/financeiro/clientes', '/financeiro/faturamento', '/financeiro/contas-receber',
    '/financeiro/contas-pagar', '/financeiro/dre', '/financeiro/relatorios', '/financeiro/comissoes', '/balanca',
    '/acesso/usuarios', '/acesso/auditoria', '/acesso/perfis', '/acesso/maquininhas', '/acesso/comprovante',
]

async function entrarNoJarvis(loginPage: LoginPage, senha = jarvis!.senha) {
    await loginPage.abrir()
    await loginPage.entrar({
        empresa: '000', usuario: jarvis!.login, senha, codigoAutenticador: codigoTotp(jarvis!.segredoTotp),
    })
}

test.describe('JARVIS', () => {
    test.skip(!jarvis, 'Defina E2E_JARVIS_LOGIN, E2E_JARVIS_SENHA e E2E_JARVIS_TOTP')
    test.use({ storageState: { cookies: [], origins: [] } })

    test('Não deve entrar com senha errada nem abrir o painel para usuário de empresa', async ({ loginPage, jarvisApi, evidencia }) => {
        await entrarNoJarvis(loginPage, 'senha-errada')
        await expect(loginPage.credenciaisIncorretas).toBeVisible()
        await evidencia('01 - Senha recusada')

        expect((await jarvisApi.listarEmpresas()).status()).toBe(403)
    })

    test('Deve ver a empresa em modo leitura, sem conseguir alterar nada', async ({ page, request, loginPage, menu, jarvisPage, produtosPage, produtosApi, evidencia }) => {
        const produto = await produtosApi.criar({ nome: `Produto da principal ${sufixo(10)}` })

        await test.step('Entrar e abrir a empresa', async () => {
            await entrarNoJarvis(loginPage)
            await expect(jarvisPage.titulo).toBeVisible()
            await jarvisPage.verEmpresa(ambiente.empresa)
            await expect(jarvisPage.faixaSomenteLeitura).toContainText(`somente leitura: ${ambiente.empresa}`)
        })

        await test.step('Ver os dados dela', async () => {
            await menu.ir('Produtos')
            // A lista é paginada: busca o produto pelo nome
            await produtosPage.buscar(produto.nome)
            await expect(produtosPage.linha(produto.nome)).toHaveCount(1)
            await evidencia('01 - Produtos em modo leitura')
        })

        await test.step('O servidor recusa gravar e administrar com esse acesso', async () => {
            const token = await tokenDaVisualizacaoJarvis(page)
            expect((await new ProdutosApi(request, token).tentarCriar({ nome: 'Não pode' })).status()).toBe(403)
            expect((await new EmpresasApi(request, token).listar()).status()).toBe(403)
            expect((await new JarvisApi(request, token).listarEmpresas()).status()).toBe(403)
        })

        await test.step('Voltar ao painel mostra o acesso registrado', async () => {
            await jarvisPage.voltar()
            await expect(jarvisPage.acessosRecentes).toBeVisible()
            await expect(jarvisPage.acesso(jarvis!.login, ambiente.empresa)).toBeVisible()
            await evidencia('02 - Acesso registrado')
        })
    })

    test('Deve abrir todas as telas sem erro, sem o modo leitura contaminar as outras sessões', async ({ page, loginPage, jarvisPage, produtosApi, evidencia }) => {
        test.setTimeout(180_000)
        const rede = new MonitorDeRede(page)

        await test.step('Abrir a empresa pelo JARVIS', async () => {
            await entrarNoJarvis(loginPage)
            await jarvisPage.verEmpresa(ambiente.empresa)
            await expect(jarvisPage.faixaSomenteLeitura).toBeVisible()
        })

        for (const tela of TELAS) {
            await test.step(`Abrir ${tela}`, async () => {
                await page.goto(tela)
                await expect(jarvisPage.faixaSomenteLeitura).toBeVisible()
                // Cada tela busca dados diferentes: só dá para dizer que nenhuma falhou depois que todas responderam
                await expect.poll(() => rede.silencio()).toBeGreaterThan(500)
            })
        }
        expect(rede.errosDoServidor).toEqual([])
        await evidencia('01 - Última tela em modo leitura')

        await test.step('Uma sessão comum continua gravando depois', async () => {
            // Em paralelo, para passar por várias conexões do pool. Sem código informado, a recusa por código
            // repetido é a corrida conhecida de gerarCodigoInterno; o que não pode aparecer é a trava de leitura
            // vazando para quem não é o JARVIS
            let gravados = 0
            for (let lote = 0; lote < 6; lote++) {
                const respostas = await Promise.all(Array.from({ length: 5 }, () =>
                    produtosApi.tentarCriar({ nome: `Pós JARVIS ${sufixo(12)}`, codigoInterno: undefined })))
                for (const resposta of respostas) {
                    expect(await resposta.text()).not.toMatch(/read-only/i)
                    if (resposta.ok()) gravados++
                }
            }
            expect(gravados).toBeGreaterThan(0)
        })
    })
})
