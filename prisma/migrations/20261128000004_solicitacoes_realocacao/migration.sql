CREATE TABLE solicitacao_realocacao (
 id UUID PRIMARY KEY, obra_codigo VARCHAR(20) NOT NULL, atividade_id UUID NOT NULL,
 ocorrencia_id UUID NOT NULL UNIQUE, chave_origem VARCHAR(160) NOT NULL UNIQUE,
 motivo VARCHAR(2000) NOT NULL, impressao CHAR(64) NOT NULL,
 recebida_em TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
 situacao VARCHAR(20) NOT NULL DEFAULT 'Pendente', atendida_por UUID, atendida_em TIMESTAMPTZ,
 FOREIGN KEY(obra_codigo,atividade_id) REFERENCES atividade(obra_codigo,id) ON DELETE RESTRICT,
 CHECK ((situacao='Pendente' AND atendida_por IS NULL AND atendida_em IS NULL) OR
        (situacao='Atendida' AND atendida_por IS NOT NULL AND atendida_em IS NOT NULL))
);
CREATE INDEX solicitacao_realocacao_obra_codigo_situacao_idx ON solicitacao_realocacao(obra_codigo,situacao);
-- Ocorrência ainda é referência lógica; a FK deve ser ligada ao modelo real de CTL-01.
CREATE FUNCTION proteger_solicitacao_realocacao() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'Solicitação preservada para histórico'; END IF;
 IF (NEW.id,NEW.obra_codigo,NEW.atividade_id,NEW.ocorrencia_id,NEW.chave_origem,NEW.motivo,NEW.impressao,NEW.recebida_em)
 IS DISTINCT FROM
 (OLD.id,OLD.obra_codigo,OLD.atividade_id,OLD.ocorrencia_id,OLD.chave_origem,OLD.motivo,OLD.impressao,OLD.recebida_em)
 THEN RAISE EXCEPTION 'Origem da solicitação é imutável'; END IF;
 IF OLD.situacao<>'Pendente' OR NEW.situacao<>'Atendida' OR NEW.atendida_por IS NULL OR NEW.atendida_em IS NULL
 THEN RAISE EXCEPTION 'Transição de solicitação inválida'; END IF;
 RETURN NEW;
END;
$$;
CREATE TRIGGER solicitacao_realocacao_imutavel BEFORE UPDATE OR DELETE ON solicitacao_realocacao
 FOR EACH ROW EXECUTE FUNCTION proteger_solicitacao_realocacao();
