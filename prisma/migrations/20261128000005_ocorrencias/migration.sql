ALTER TABLE impedimento_controle ALTER COLUMN atividade_id DROP NOT NULL;
ALTER TABLE impedimento_controle ADD COLUMN etapa_id UUID;
ALTER TABLE impedimento_controle ADD CONSTRAINT impedimento_controle_etapa_fkey FOREIGN KEY(obra_codigo,etapa_id) REFERENCES etapa(obra_codigo,id);
ALTER TABLE impedimento_controle ADD CONSTRAINT impedimento_controle_alvo_check CHECK (num_nonnulls(etapa_id,atividade_id)<=1 AND (tipo<>'MedicaoReprovada' OR atividade_id IS NOT NULL));
ALTER TABLE impedimento_controle ADD CONSTRAINT impedimento_controle_obra_fkey FOREIGN KEY(obra_codigo) REFERENCES obra(codigo);
CREATE TABLE sequencia_ocorrencia (ano INTEGER PRIMARY KEY,ultimo INTEGER NOT NULL CHECK(ultimo>0));
CREATE TABLE ocorrencia (
 id UUID PRIMARY KEY,codigo VARCHAR(24) NOT NULL UNIQUE,obra_codigo VARCHAR(20) NOT NULL REFERENCES obra(codigo),
 etapa_id UUID,atividade_id UUID,corrige_id UUID,
 categoria VARCHAR(40) NOT NULL,gravidade VARCHAR(10) NOT NULL,descricao VARCHAR(2000) NOT NULL CHECK(char_length(trim(descricao))>0),
 impacto_dias INTEGER NOT NULL CHECK(impacto_dias>=0),impacto_custo NUMERIC(18,2) NOT NULL CHECK(impacto_custo>=0),
 indisponibilidade_pessoal BOOLEAN NOT NULL,situacao VARCHAR(20) NOT NULL DEFAULT 'Aberta',versao INTEGER NOT NULL DEFAULT 1,
 autor_id UUID NOT NULL,chave_comando UUID NOT NULL UNIQUE,impressao CHAR(64) NOT NULL,
 registrada_em TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,data_referencia DATE NOT NULL,
 UNIQUE(obra_codigo,id),UNIQUE(obra_codigo,atividade_id,id),
 FOREIGN KEY(obra_codigo,etapa_id) REFERENCES etapa(obra_codigo,id),
 FOREIGN KEY(obra_codigo,atividade_id) REFERENCES atividade(obra_codigo,id),
 FOREIGN KEY(obra_codigo,corrige_id) REFERENCES ocorrencia(obra_codigo,id),
 CHECK(num_nonnulls(etapa_id,atividade_id)<=1),CHECK(NOT indisponibilidade_pessoal OR atividade_id IS NOT NULL),
 CHECK(situacao IN ('Aberta','Em análise','Resolvida','Fechada')),CHECK(versao>0)
);
CREATE INDEX ocorrencia_obra_codigo_registrada_em_idx ON ocorrencia(obra_codigo,registrada_em);
CREATE TABLE historico_ocorrencia (
 id UUID PRIMARY KEY,ocorrencia_id UUID NOT NULL REFERENCES ocorrencia(id),versao INTEGER NOT NULL,
 situacao VARCHAR(20) NOT NULL,autor_id UUID NOT NULL,instante TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
 UNIQUE(ocorrencia_id,versao)
);
CREATE TABLE evidencia (
 id UUID PRIMARY KEY,ocorrencia_id UUID REFERENCES ocorrencia(id),medicao_id UUID,residuo_id UUID,
 repositorio TEXT NOT NULL,chave TEXT NOT NULL,tipo VARCHAR(15) NOT NULL,mime VARCHAR(60) NOT NULL,
 tamanho BIGINT NOT NULL CHECK(tamanho>0),hash CHAR(64) NOT NULL,autor_id UUID NOT NULL,
 chave_comando UUID NOT NULL UNIQUE,registrada_em TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
 UNIQUE(repositorio,chave),CHECK(num_nonnulls(ocorrencia_id,medicao_id,residuo_id)=1),CHECK(tipo IN ('Foto','Documento'))
);
-- O consumidor já contém eventos sintéticos dos testes anteriores. Não os apagamos.
-- NOT VALID preserva o legado, mas já exige origem real em todas as novas inserções.
ALTER TABLE solicitacao_realocacao ADD CONSTRAINT solicitacao_realocacao_origem_fkey
 FOREIGN KEY(obra_codigo,atividade_id,ocorrencia_id) REFERENCES ocorrencia(obra_codigo,atividade_id,id) NOT VALID;
-- Instalação limpa já fica validada; upgrades com referências legadas exigem reconciliação.
DO $$ BEGIN
 IF NOT EXISTS (SELECT 1 FROM solicitacao_realocacao s LEFT JOIN ocorrencia o
   ON o.obra_codigo=s.obra_codigo AND o.atividade_id=s.atividade_id AND o.id=s.ocorrencia_id
   WHERE o.id IS NULL)
 THEN ALTER TABLE solicitacao_realocacao VALIDATE CONSTRAINT solicitacao_realocacao_origem_fkey;
 END IF;
END; $$;
CREATE FUNCTION proteger_ocorrencia() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'Ocorrência não pode ser excluída'; END IF;
 IF (to_jsonb(NEW)-ARRAY['situacao','versao']) IS DISTINCT FROM (to_jsonb(OLD)-ARRAY['situacao','versao'])
 THEN RAISE EXCEPTION 'Correção exige nova ocorrência'; END IF;
 IF NEW.versao<>OLD.versao+1 OR NOT ((OLD.situacao='Aberta' AND NEW.situacao='Em análise') OR
 (OLD.situacao='Em análise' AND NEW.situacao='Resolvida') OR (OLD.situacao='Resolvida' AND NEW.situacao='Fechada'))
 THEN RAISE EXCEPTION 'Transição inválida'; END IF;
 RETURN NEW;
END; $$;
CREATE TRIGGER ocorrencia_protegida BEFORE UPDATE OR DELETE ON ocorrencia FOR EACH ROW EXECUTE FUNCTION proteger_ocorrencia();
CREATE FUNCTION preservar_registro_controle() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN RAISE EXCEPTION 'Registro confirmado é imutável'; END; $$;
CREATE TRIGGER historico_ocorrencia_imutavel BEFORE UPDATE OR DELETE ON historico_ocorrencia FOR EACH ROW EXECUTE FUNCTION preservar_registro_controle();
CREATE TRIGGER evidencia_imutavel BEFORE UPDATE OR DELETE ON evidencia FOR EACH ROW EXECUTE FUNCTION preservar_registro_controle();

-- Outbox da ocorrência: confirmação e tentativa pertencem à transação do produtor.
CREATE TABLE entrega_ocorrencia (
 id UUID PRIMARY KEY,ocorrencia_id UUID NOT NULL,obra_codigo VARCHAR(20) NOT NULL,
 destino VARCHAR(20) NOT NULL CHECK(destino IN ('Planejamento','Pessoas','Orçamento')),
 usuario JSONB NOT NULL,evento JSONB NOT NULL,entregue BOOLEAN NOT NULL DEFAULT false,
 tentativas INTEGER NOT NULL DEFAULT 0 CHECK(tentativas>=0),
 proxima_tentativa TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
 FOREIGN KEY(obra_codigo,ocorrencia_id) REFERENCES ocorrencia(obra_codigo,id),UNIQUE(ocorrencia_id,destino)
);
CREATE INDEX entrega_ocorrencia_entregue_proxima_tentativa_idx ON entrega_ocorrencia(entregue,proxima_tentativa);
CREATE FUNCTION proteger_entrega_ocorrencia() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'Entrega confirmada não pode ser apagada'; END IF;
 IF (to_jsonb(NEW)-ARRAY['entregue','tentativas','proxima_tentativa']) IS DISTINCT FROM
    (to_jsonb(OLD)-ARRAY['entregue','tentativas','proxima_tentativa'])
 THEN RAISE EXCEPTION 'Dados do evento são imutáveis'; END IF;
 IF OLD.entregue OR NEW.tentativas<>OLD.tentativas+1
 THEN RAISE EXCEPTION 'Tentativa ou confirmação inválida'; END IF;
 RETURN NEW;
END; $$;
CREATE TRIGGER entrega_ocorrencia_protegida BEFORE UPDATE OR DELETE ON entrega_ocorrencia
 FOR EACH ROW EXECUTE FUNCTION proteger_entrega_ocorrencia();
