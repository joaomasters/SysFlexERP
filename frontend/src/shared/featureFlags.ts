/**
 * Funcionalidades ligadas por variável de ambiente do build (Vercel → Environment Variables).
 * As variáveis VITE_* entram no build: mudou no Vercel, precisa de um novo deploy.
 */

const ligada = (valor: string | undefined) => (valor ?? '').trim().toLowerCase() === 'true'

/**
 * Pinpad SiTef pelo SysFlex Agente TEF (docs/MAQUININHAS.md, seção 5b). Desligada (padrão), as maquininhas
 * "Agente local" seguem exatamente como antes: só o contrato simples do agente, sem as funções TEF.
 * Para ligar: VITE_TEF_SITEF=true.
 */
export const TEF_SITEF_ATIVO = ligada(import.meta.env.VITE_TEF_SITEF)
