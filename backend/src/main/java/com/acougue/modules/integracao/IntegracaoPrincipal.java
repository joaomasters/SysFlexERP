package com.acougue.modules.integracao;

/** Quem chama a API de integração: uma chave de leitura de uma empresa (nunca um usuário). */
public record IntegracaoPrincipal(Long chaveId, String nome, String tenantSchema) {}
