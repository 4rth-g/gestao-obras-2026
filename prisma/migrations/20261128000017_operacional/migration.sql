CREATE TABLE historico_decisao_medicao (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),obra_codigo varchar(20) NOT NULL,medicao_id uuid NOT NULL,
 versao integer NOT NULL CHECK(versao>1),situacao varchar(30) NOT NULL CHECK(situacao IN ('Aprovada','Reprovada','Complementação solicitada','Aguardando decisão')),
 justificativa varchar(2000) NOT NULL,autor_id uuid NOT NULL,chave_comando uuid UNIQUE NOT NULL,impressao char(64) NOT NULL,
 ocorrencia_id uuid,instante timestamptz NOT NULL DEFAULT now(),
 FOREIGN KEY(obra_codigo,ocorrencia_id) REFERENCES ocorrencia(obra_codigo,id),
 UNIQUE(medicao_id,versao),FOREIGN KEY(obra_codigo,medicao_id) REFERENCES medicao(obra_codigo,id),
 CHECK(situacao='Aprovada' OR length(trim(justificativa))>0),CHECK((situacao='Reprovada')=(ocorrencia_id IS NOT NULL))
);
CREATE TRIGGER decisao_historica BEFORE UPDATE OR DELETE ON historico_decisao_medicao FOR EACH ROW EXECUTE FUNCTION preservar_registro_controle();
CREATE TABLE sequencia_residuo(ano integer PRIMARY KEY,ultimo integer NOT NULL CHECK(ultimo>0));
CREATE TABLE residuo (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),codigo varchar(24) UNIQUE NOT NULL,obra_codigo varchar(20) NOT NULL REFERENCES obra(codigo),
 atividade_id uuid,etapa_id uuid,classe varchar(20) NOT NULL CHECK(classe IN ('Classe I','Classe II A','Classe II B')),
 quantidade numeric(18,4) NOT NULL CHECK(quantidade>=0),unidade varchar(20) NOT NULL CHECK(length(trim(unidade))>0),
 destinacao varchar(30) NOT NULL CHECK(destinacao IN ('Reciclagem','Aterro','Coprocessamento','Reutilização','Doação')),
 transporte_externo boolean NOT NULL,transportador_id uuid REFERENCES fornecedor(id),
 situacao varchar(30) NOT NULL DEFAULT 'Aguardando coleta' CHECK(situacao IN ('Aguardando coleta','Em transporte','Destinado')),
 versao integer NOT NULL DEFAULT 1 CHECK(versao>0),autor_id uuid NOT NULL,chave_comando uuid UNIQUE NOT NULL,impressao char(64) NOT NULL,registrado_em timestamptz NOT NULL DEFAULT now(),
 UNIQUE(obra_codigo,id),CHECK((atividade_id IS NOT NULL)<>(etapa_id IS NOT NULL)),CHECK(transporte_externo=(transportador_id IS NOT NULL)),
 FOREIGN KEY(obra_codigo,atividade_id) REFERENCES atividade(obra_codigo,id),FOREIGN KEY(obra_codigo,etapa_id) REFERENCES etapa(obra_codigo,id)
);
ALTER TABLE evidencia ADD CONSTRAINT evidencia_residuo_fkey FOREIGN KEY(residuo_id) REFERENCES residuo(id);
CREATE TABLE historico_residuo(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),residuo_id uuid NOT NULL REFERENCES residuo(id),versao integer NOT NULL,situacao varchar(30) NOT NULL,autor_id uuid NOT NULL,instante timestamptz NOT NULL DEFAULT now(),UNIQUE(residuo_id,versao));
CREATE TRIGGER residuo_historico_imutavel BEFORE UPDATE OR DELETE ON historico_residuo FOR EACH ROW EXECUTE FUNCTION preservar_registro_controle();
CREATE FUNCTION proteger_residuo() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'Resíduo histórico'; END IF;
 IF (to_jsonb(NEW)-ARRAY['situacao','versao']) IS DISTINCT FROM (to_jsonb(OLD)-ARRAY['situacao','versao']) OR NEW.versao<>OLD.versao+1 OR NOT ((OLD.situacao='Aguardando coleta' AND NEW.situacao='Em transporte') OR (OLD.situacao='Em transporte' AND NEW.situacao='Destinado')) THEN RAISE EXCEPTION 'Transição inválida de resíduo'; END IF;
 RETURN NEW;END $$;
CREATE TRIGGER residuo_protegido BEFORE UPDATE OR DELETE ON residuo FOR EACH ROW EXECUTE FUNCTION proteger_residuo();
CREATE FUNCTION exigir_mtr_residuo() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
 IF NEW.transporte_externo AND NOT EXISTS(SELECT 1 FROM evidencia WHERE residuo_id=NEW.id AND tipo='Documento' AND mime='application/pdf') THEN RAISE EXCEPTION 'Transportador exige MTR PDF'; END IF;RETURN NULL;END $$;
CREATE CONSTRAINT TRIGGER residuo_exige_mtr AFTER INSERT OR UPDATE ON residuo DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION exigir_mtr_residuo();
