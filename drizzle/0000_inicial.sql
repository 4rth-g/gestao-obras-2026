CREATE TABLE "obra" (
	"codigo" varchar(20) PRIMARY KEY NOT NULL,
	"nome" varchar(120) NOT NULL,
	"tipo" varchar(20) NOT NULL,
	"cidade" varchar(120) NOT NULL,
	"uf" varchar(2) NOT NULL,
	"inicio_previsto" date NOT NULL,
	"termino_previsto" date NOT NULL,
	"descricao" text,
	"criada_em" timestamp with time zone DEFAULT now() NOT NULL
);
