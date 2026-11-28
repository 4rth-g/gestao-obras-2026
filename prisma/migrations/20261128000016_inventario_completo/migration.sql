-- Solicitações preservadas; somente decisão aprovada altera estoque.
CREATE TABLE ajuste_inventario (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), obra_codigo varchar(20) NOT NULL REFERENCES obra(codigo),
 deposito_id uuid NOT NULL REFERENCES deposito(id), material_id uuid NOT NULL REFERENCES material(id),
 saldo_anterior numeric(18,4) NOT NULL CHECK(saldo_anterior>=0), saldo_contado numeric(18,4) NOT NULL CHECK(saldo_contado>=0),
 justificativa varchar(500) NOT NULL CHECK(length(trim(justificativa))>=3),
 situacao varchar(20) NOT NULL DEFAULT 'Pendente' CHECK(situacao IN ('Pendente','Aprovado','Reprovado')),
 versao integer NOT NULL DEFAULT 1 CHECK(versao>0), solicitante_id uuid NOT NULL, decisor_id uuid,
 motivo_decisao varchar(500), chave_comando uuid NOT NULL UNIQUE, impressao char(64) NOT NULL,
 solicitado_em timestamptz NOT NULL DEFAULT now(), decidido_em timestamptz,
 FOREIGN KEY(obra_codigo,deposito_id) REFERENCES deposito(obra_codigo,id),
 CHECK((situacao='Pendente' AND decisor_id IS NULL AND motivo_decisao IS NULL AND decidido_em IS NULL AND versao=1)
 OR (situacao<>'Pendente' AND decisor_id IS NOT NULL AND length(trim(motivo_decisao))>=3 AND decidido_em IS NOT NULL AND versao=2))
);
CREATE INDEX ajuste_inventario_obra ON ajuste_inventario(obra_codigo,solicitado_em);
CREATE TABLE comando_saida_material (
 chave uuid PRIMARY KEY, movimentacao_id uuid NOT NULL UNIQUE REFERENCES movimentacao_material(id), impressao char(64) NOT NULL
);
CREATE TABLE entrega_saida_material (
 movimentacao_id uuid PRIMARY KEY REFERENCES movimentacao_material(id),
 obra_codigo varchar(20) NOT NULL REFERENCES obra(codigo), atividade_id uuid NOT NULL,
 material_id uuid NOT NULL REFERENCES material(id), quantidade numeric(18,4) NOT NULL CHECK(quantidade>0),
 situacao varchar(30) NOT NULL DEFAULT 'Pendente de valoração' CHECK(situacao IN ('Pendente de valoração','Apropriada')),
 criada_em timestamptz NOT NULL DEFAULT now(),
 FOREIGN KEY(obra_codigo,atividade_id) REFERENCES atividade(obra_codigo,id)
);
CREATE FUNCTION proteger_ajuste_inventario() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'Solicitação de inventário é histórica'; END IF;
 IF OLD.situacao<>'Pendente' OR NEW.situacao='Pendente' OR NEW.versao<>OLD.versao+1
 OR ROW(NEW.obra_codigo,NEW.deposito_id,NEW.material_id,NEW.saldo_anterior,NEW.saldo_contado,NEW.justificativa,NEW.solicitante_id,NEW.chave_comando,NEW.impressao,NEW.solicitado_em)
 IS DISTINCT FROM ROW(OLD.obra_codigo,OLD.deposito_id,OLD.material_id,OLD.saldo_anterior,OLD.saldo_contado,OLD.justificativa,OLD.solicitante_id,OLD.chave_comando,OLD.impressao,OLD.solicitado_em)
 THEN RAISE EXCEPTION 'Alteração inválida de solicitação de inventário'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER ajuste_historico BEFORE UPDATE OR DELETE ON ajuste_inventario FOR EACH ROW EXECUTE FUNCTION proteger_ajuste_inventario();
