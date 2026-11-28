CREATE TABLE funcao (
 id UUID PRIMARY KEY, nome VARCHAR(100) NOT NULL, ativo BOOLEAN NOT NULL DEFAULT true,
 versao INTEGER NOT NULL DEFAULT 1 CHECK (versao > 0)
);
CREATE UNIQUE INDEX funcao_nome_unico ON funcao (lower(nome));
CREATE TABLE pessoa (
 id UUID PRIMARY KEY, funcao_id UUID NOT NULL REFERENCES funcao(id) ON DELETE RESTRICT,
 diaria NUMERIC(18,2) NOT NULL CHECK (diaria >= 0 AND diaria <= 90071992547409.91),
 ativo BOOLEAN NOT NULL DEFAULT true, versao INTEGER NOT NULL DEFAULT 1 CHECK (versao > 0)
);
CREATE TABLE pessoa_identidade (
 pessoa_id UUID PRIMARY KEY REFERENCES pessoa(id) ON DELETE RESTRICT,
 nome VARCHAR(150), cpf CHAR(11) UNIQUE, anonimizado_em TIMESTAMPTZ,
 CONSTRAINT identidade_ativa_completa CHECK (
   (anonimizado_em IS NULL AND nome IS NOT NULL AND char_length(trim(nome)) BETWEEN 3 AND 150 AND cpf IS NOT NULL AND cpf ~ '^[0-9]{11}$') OR
   (anonimizado_em IS NOT NULL AND nome IS NULL AND cpf IS NULL)
 )
);
CREATE TABLE qualificacao (
 id UUID PRIMARY KEY, pessoa_id UUID NOT NULL REFERENCES pessoa(id) ON DELETE RESTRICT,
 tipo VARCHAR(100) NOT NULL, validade DATE,
 CONSTRAINT qualificacao_pessoa_id_tipo_key UNIQUE (pessoa_id,tipo)
);
CREATE TABLE equipe (
 id UUID PRIMARY KEY, nome VARCHAR(100) NOT NULL,
 lider_id UUID NOT NULL REFERENCES pessoa(id) ON DELETE RESTRICT,
 ativo BOOLEAN NOT NULL DEFAULT true, versao INTEGER NOT NULL DEFAULT 1 CHECK (versao > 0)
);
CREATE TABLE membro_equipe (
 id UUID PRIMARY KEY, equipe_id UUID NOT NULL REFERENCES equipe(id) ON DELETE RESTRICT,
 pessoa_id UUID NOT NULL REFERENCES pessoa(id) ON DELETE RESTRICT,
 inicio TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP, fim TIMESTAMPTZ,
 CHECK (fim IS NULL OR fim >= inicio)
);
CREATE INDEX membro_equipe_equipe_id_pessoa_id_idx ON membro_equipe(equipe_id,pessoa_id);
CREATE UNIQUE INDEX membro_equipe_aberto_unico ON membro_equipe(equipe_id,pessoa_id) WHERE fim IS NULL;
-- Verificação no fim da transação permite criar Equipe e membros conjuntamente.
CREATE FUNCTION conferir_lider_equipe() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE alvo UUID;
BEGIN
 IF TG_TABLE_NAME = 'equipe' THEN alvo := NEW.id;
 ELSIF TG_OP = 'DELETE' THEN alvo := OLD.equipe_id;
 ELSE alvo := NEW.equipe_id;
 END IF;
 IF EXISTS (SELECT 1 FROM equipe e WHERE e.id=alvo AND NOT EXISTS (
   SELECT 1 FROM membro_equipe m WHERE m.equipe_id=e.id AND m.pessoa_id=e.lider_id AND m.fim IS NULL
 )) THEN RAISE EXCEPTION 'O líder deve ser membro atual da Equipe'; END IF;
 RETURN NULL;
END;
$$;
CREATE CONSTRAINT TRIGGER equipe_lider_membro AFTER INSERT OR UPDATE ON equipe
 DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION conferir_lider_equipe();
CREATE CONSTRAINT TRIGGER membro_preserva_lider AFTER INSERT OR UPDATE OR DELETE ON membro_equipe
 DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION conferir_lider_equipe();
