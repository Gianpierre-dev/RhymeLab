CREATE TABLE "palabra_rima" (
	"palabra" text NOT NULL,
	"idioma" text NOT NULL,
	"silabas" smallint NOT NULL,
	"clave_consonante" text NOT NULL,
	"clave_asonante" text NOT NULL,
	"frecuencia" integer NOT NULL,
	CONSTRAINT "palabra_rima_pk" PRIMARY KEY("palabra","idioma"),
	CONSTRAINT "palabra_rima_idioma_valido" CHECK ("palabra_rima"."idioma" in ('espanol', 'ingles')),
	CONSTRAINT "palabra_rima_silabas_validas" CHECK ("palabra_rima"."silabas" > 0)
);
--> statement-breakpoint
CREATE INDEX "palabra_rima_consonante_idx" ON "palabra_rima" USING btree ("clave_consonante","frecuencia" DESC NULLS LAST,"palabra","idioma","silabas");--> statement-breakpoint
CREATE INDEX "palabra_rima_asonante_idx" ON "palabra_rima" USING btree ("clave_asonante","frecuencia" DESC NULLS LAST,"palabra","idioma","silabas");