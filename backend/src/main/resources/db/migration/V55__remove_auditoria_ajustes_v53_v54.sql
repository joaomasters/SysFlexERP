-- Empresa 005: remove da auditoria os registros gerados pelas migrations V53 e V54
-- (ajuste das 5 vendas com total divergente). Os ajustes nas vendas continuam valendo;
-- só some o registro "Ajuste automático" da tela de Auditoria.
--
-- Só apaga linhas do usuário SISTEMA (sem usuario_id) com esses nomes, e só na empresa 005.

DELETE FROM log_auditoria
 WHERE current_schema() = (SELECT t.schema_name FROM public.tenants t WHERE t.codigo = '005')
   AND usuario_id IS NULL
   AND perfil_usuario = 'SISTEMA'
   AND nome_usuario IN ('Ajuste automático (migration V53)', 'Ajuste automático (migration V54)');
