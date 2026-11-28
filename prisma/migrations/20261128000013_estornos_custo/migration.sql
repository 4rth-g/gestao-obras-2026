ALTER TABLE custo ADD COLUMN autor_id uuid, ADD COLUMN justificativa varchar(2000);
ALTER TABLE custo DROP CONSTRAINT custo_estornado_id_fkey;
CREATE UNIQUE INDEX custo_obra_codigo_id_key ON custo(obra_codigo,id);
ALTER TABLE custo ADD CONSTRAINT custo_estorno_mesma_obra FOREIGN KEY(obra_codigo,estornado_id) REFERENCES custo(obra_codigo,id) ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE custo ADD CONSTRAINT custo_estorno_negativo CHECK(estornado_id IS NULL OR (valor<0 AND autor_id IS NOT NULL AND justificativa IS NOT NULL AND length(trim(justificativa))>0)) NOT VALID;
CREATE FUNCTION verificar_saldo_estorno() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE original custo%ROWTYPE; total_estornado numeric; custo_origem_id uuid;
BEGIN
 custo_origem_id:=COALESCE(NEW.estornado_id,NEW.id);
 SELECT * INTO original FROM custo WHERE id=custo_origem_id FOR UPDATE;
 SELECT COALESCE(-sum(valor),0) INTO total_estornado FROM custo WHERE estornado_id=custo_origem_id;
 IF total_estornado>original.valor THEN RAISE EXCEPTION 'Estorno excede saldo não estornado' USING ERRCODE='23514'; END IF;
 IF NEW.estornado_id IS NOT NULL AND (original.estornado_id IS NOT NULL OR NEW.situacao<>original.situacao OR NEW.categoria<>original.categoria OR NEW.etapa_id IS DISTINCT FROM original.etapa_id OR NEW.atividade_id IS DISTINCT FROM original.atividade_id)
 THEN RAISE EXCEPTION 'Estorno incompatível com custo original' USING ERRCODE='23514'; END IF;
 RETURN NULL;
END $$;
CREATE CONSTRAINT TRIGGER custo_saldo_estorno AFTER INSERT OR UPDATE ON custo DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION verificar_saldo_estorno();
