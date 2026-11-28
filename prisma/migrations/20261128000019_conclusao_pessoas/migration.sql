-- Snapshot da alocação e conclusão financeira preservados.
CREATE FUNCTION proteger_conclusao_pessoa() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'Alocação histórica'; END IF;
 IF OLD.concluida_em IS NOT NULL OR NEW.concluida_em IS NULL OR
 (to_jsonb(NEW)-'concluida_em') IS DISTINCT FROM (to_jsonb(OLD)-'concluida_em')
 THEN RAISE EXCEPTION 'Snapshot ou conclusão de alocação imutável'; END IF;
 RETURN NEW;END $$;
CREATE TRIGGER conclusao_pessoa_protegida BEFORE UPDATE OR DELETE ON alocacao_pessoa FOR EACH ROW EXECUTE FUNCTION proteger_conclusao_pessoa();
CREATE FUNCTION exigir_custo_conclusao_pessoa() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
 IF NEW.concluida_em IS NOT NULL AND NOT EXISTS(SELECT 1 FROM custo WHERE chave_origem='alocacao:Pessoas:'||NEW.id::text||':conclusao' AND obra_codigo=NEW.obra_codigo AND atividade_id=NEW.atividade_id AND situacao='Realizado')
 THEN RAISE EXCEPTION 'Conclusão exige custo realizado na mesma transação'; END IF;RETURN NULL;END $$;
CREATE CONSTRAINT TRIGGER conclusao_pessoa_custo AFTER UPDATE ON alocacao_pessoa DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION exigir_custo_conclusao_pessoa();
