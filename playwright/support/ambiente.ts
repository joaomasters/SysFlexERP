function obrigatoria(nome: string): string {
    const valor = process.env[nome]
    if (!valor) throw new Error(`Defina ${nome} no playwright/.env`)
    return valor
}

/** Variáveis do ambiente de teste. Falha com uma mensagem clara se faltar alguma obrigatória. */
export const ambiente = {
    get empresa() { return obrigatoria('E2E_TENANT') },
    /** O usuário de teste é administrador: a senha dele autoriza excluir item, cancelar e estornar. */
    get senhaAdministrador() { return obrigatoria('E2E_PASSWORD') },
    /** Gravado pelo globalSetup (auth.setup.ts). */
    get token() { return obrigatoria('E2E_TOKEN') },

    // Opcionais: sem elas, os testes que precisam do serviço são pulados com o motivo
    /** Endereço do support/gemini-falso.mjs. */
    get geminiFalso() { return process.env.E2E_GEMINI_FALSO },
    /** Endereço do support/veloce-falso.mjs. */
    get veloceFalso() { return process.env.E2E_VELOCE_FALSO },
    /** Endereço do SysFlex Agente TEF em modo SIMULADO. */
    get agenteTef() { return process.env.E2E_AGENTE_TEF },
    get jarvis() {
        const { E2E_JARVIS_LOGIN: login, E2E_JARVIS_SENHA: senha, E2E_JARVIS_TOTP: segredoTotp } = process.env
        return login && senha && segredoTotp ? { login, senha, segredoTotp } : undefined
    },
    /** Libera o teste que recarrega todos os navegadores da empresa. */
    get podeLimparCache() { return Boolean(process.env.E2E_LIMPAR_CACHE) },
}
