-- CreateTable
CREATE TABLE "sequencia_obra" (
    "ano" INTEGER NOT NULL,
    "ultimo" INTEGER NOT NULL,

    CONSTRAINT "sequencia_obra_pkey" PRIMARY KEY ("ano")
);
INSERT INTO "sequencia_obra" ("ano", "ultimo")
SELECT CAST(SUBSTRING("codigo" FROM 5 FOR 4) AS INTEGER),
       MAX(CAST(SUBSTRING("codigo" FROM 10) AS INTEGER))
FROM "obra"
WHERE "codigo" ~ '^OBR-[0-9]{4}-[0-9]{3,}$'
GROUP BY 1;
