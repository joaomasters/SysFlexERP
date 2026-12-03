/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** Origem do backend (sem /api). Vazio = mesmo domínio, via rewrite/proxy. Ver shared/api/ambiente.ts */
  readonly VITE_API_URL?: string
  /** Nome do ambiente: production | development. Fora de produção aparece uma faixa de aviso. */
  readonly VITE_AMBIENTE?: string
  /** "true" liga o pinpad SiTef pelo SysFlex Agente TEF. Ver shared/featureFlags.ts */
  readonly VITE_TEF_SITEF?: string
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}
