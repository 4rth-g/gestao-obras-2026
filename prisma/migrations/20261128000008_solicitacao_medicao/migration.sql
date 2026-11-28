-- UC-CTL-02. Nova migration: não modifica a migração de ocorrências já aplicada.
CREATE TABLE sequencia_medicao (ano INTEGER PRIMARY KEY, ultimo INTEGER NOT NULL CHECK(ultimo>0));
CREATE TABLE medicao (
 id UUID PRIMARY KEY, codigo VARCHAR(24) NOT NULL UNIQUE,
 obra_codigo VARCHAR(20) NOT NULL REFERENCES obra(codigo), atividade_id UUID NOT NULL,
 valor NUMERIC(18,2) NOT NULL CHECK(valor>=0 AND valor<=90071992547409.91),
 categoria VARCHAR(20) NOT NULL CHECK(categoria IN ('Mão de obra','Materiais','Equipamentos','Serviços','Outros')),
 pedido_id UUID, situacao VARCHAR(30) NOT NULL DEFAULT 'Aguardando decisão',
 solicitante_id UUID NOT NULL, versao INTEGER NOT NULL DEFAULT 1 CHECK(versao>0),
 chave_comando UUID NOT NULL UNIQUE, impressao CHAR(64) NOT NULL,
 solicitada_em TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
 UNIQUE(obra_codigo,id),
 FOREIGN KEY(obra_codigo,atividade_id) REFERENCES atividade(obra_codigo,id),
 CHECK(situacao IN ('Aguardando decisão','Aprovada','Reprovada','Complementação solicitada'))
);
CREATE INDEX medicao_obra_codigo_solicitada_em_idx ON medicao(obra_codigo,solicitada_em);
-- Não existe Pedido na V2. Referência é recusada sem adaptador oficial de Compras;
-- a FK de pedido_id deverá ser adicionada ao integrar o produtor real.
ALTER TABLE evidencia ADD CONSTRAINT evidencia_medicao_fkey FOREIGN KEY(medicao_id) REFERENCES medicao(id);
CREATE TABLE arquivo_medicao_preparado (
 id UUID PRIMARY KEY, preparacao_id UUID NOT NULL,
 obra_codigo VARCHAR(20) NOT NULL REFERENCES obra(codigo), autor_id UUID NOT NULL,
 chave_comando UUID NOT NULL UNIQUE, repositorio TEXT NOT NULL, chave TEXT NOT NULL,
 tipo VARCHAR(15) NOT NULL CHECK(tipo IN ('Foto','Documento')), mime VARCHAR(60) NOT NULL,
 tamanho BIGINT NOT NULL CHECK(tamanho>0), hash CHAR(64) NOT NULL,
 preparado_em TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
 UNIQUE(repositorio,chave)
);
CREATE INDEX arquivo_medicao_preparado_obra_codigo_preparacao_id_autor_id_idx
 ON arquivo_medicao_preparado(obra_codigo,preparacao_id,autor_id);
CREATE TRIGGER arquivo_medicao_preparado_imutavel BEFORE UPDATE OR DELETE ON arquivo_medicao_preparado
 FOR EACH ROW EXECUTE FUNCTION preservar_registro_controle();
-- Preserva o conteúdo solicitado. A decisão pertence ao futuro UC-CTL-03.
CREATE FUNCTION proteger_medicao() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'Medição não pode ser excluída'; END IF;
 IF (to_jsonb(NEW)-ARRAY['situacao','versao']) IS DISTINCT FROM (to_jsonb(OLD)-ARRAY['situacao','versao'])
 THEN RAISE EXCEPTION 'Dados da solicitação são imutáveis'; END IF;
 IF NEW.versao<>OLD.versao+1 OR NOT (
   (OLD.situacao='Aguardando decisão' AND NEW.situacao IN ('Aprovada','Reprovada','Complementação solicitada')) OR
   (OLD.situacao='Complementação solicitada' AND NEW.situacao='Aguardando decisão'))
 THEN RAISE EXCEPTION 'Transição inválida'; END IF;
 RETURN NEW;
END; $$;
CREATE TRIGGER medicao_protegida BEFORE UPDATE OR DELETE ON medicao FOR EACH ROW EXECUTE FUNCTION proteger_medicao();
-- A confirmação só pode terminar com evidência vinculada. A verificação é diferida
-- para permitir inserir a origem e seus anexos na mesma transação.
CREATE FUNCTION exigir_evidencia_medicao() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF NOT EXISTS(SELECT 1 FROM evidencia WHERE medicao_id=NEW.id)
 THEN RAISE EXCEPTION 'Medição exige evidência'; END IF;
 RETURN NULL;
END; $$;
CREATE CONSTRAINT TRIGGER medicao_exige_evidencia AFTER INSERT ON medicao
 DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION exigir_evidencia_medicao();
