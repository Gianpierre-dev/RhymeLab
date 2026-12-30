CREATE TABLE "cuenta" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"usuario_id" uuid NOT NULL,
	"cuenta_externa_id" text NOT NULL,
	"proveedor_id" text NOT NULL,
	"token_acceso" text,
	"token_renovacion" text,
	"token_identidad" text,
	"token_acceso_vence_en" timestamp with time zone,
	"token_renovacion_vence_en" timestamp with time zone,
	"alcance" text,
	"contrasena" text,
	"creado_en" timestamp with time zone DEFAULT now() NOT NULL,
	"actualizado_en" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "limite_intentos" (
	"clave" text PRIMARY KEY NOT NULL,
	"cantidad" integer NOT NULL,
	"vence_en" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "sesion" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"usuario_id" uuid NOT NULL,
	"token" text NOT NULL,
	"vence_en" timestamp with time zone NOT NULL,
	"direccion_ip" text,
	"agente" text,
	"creado_en" timestamp with time zone DEFAULT now() NOT NULL,
	"actualizado_en" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "sesion_token_unique" UNIQUE("token")
);
--> statement-breakpoint
CREATE TABLE "usuario" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"nombre" text NOT NULL,
	"email" text NOT NULL,
	"email_verificado" boolean DEFAULT false NOT NULL,
	"imagen" text,
	"creado_en" timestamp with time zone DEFAULT now() NOT NULL,
	"actualizado_en" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "usuario_email_unique" UNIQUE("email")
);
--> statement-breakpoint
CREATE TABLE "verificacion" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"identificador" text NOT NULL,
	"valor" text NOT NULL,
	"vence_en" timestamp with time zone NOT NULL,
	"creado_en" timestamp with time zone DEFAULT now() NOT NULL,
	"actualizado_en" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "acento_forzado" (
	"usuario_id" uuid NOT NULL,
	"letra_id" uuid NOT NULL,
	"orden" integer NOT NULL,
	"inicio" integer NOT NULL,
	"fin" integer NOT NULL,
	"tonica" integer,
	CONSTRAINT "acento_forzado_pk" PRIMARY KEY("usuario_id","letra_id","orden"),
	CONSTRAINT "acento_forzado_valido" CHECK ("acento_forzado"."inicio" >= 0 and "acento_forzado"."inicio" < "acento_forzado"."fin")
);
--> statement-breakpoint
CREATE TABLE "ajuste_usuario" (
	"usuario_id" uuid NOT NULL,
	"id" uuid NOT NULL,
	"perfil" text NOT NULL,
	"tolerancia" text NOT NULL,
	"alcance_versos" integer,
	"version" integer NOT NULL,
	"cambio" bigint NOT NULL,
	"creado_en" timestamp with time zone NOT NULL,
	"actualizado_en" timestamp with time zone NOT NULL,
	"eliminado_en" timestamp with time zone,
	CONSTRAINT "ajuste_usuario_pk" PRIMARY KEY("usuario_id","id"),
	CONSTRAINT "ajuste_usuario_unico" UNIQUE("usuario_id"),
	CONSTRAINT "ajuste_usuario_perfil_valido" CHECK ("ajuste_usuario"."perfil" in ('latino', 'castellano', 'caribeno')),
	CONSTRAINT "ajuste_usuario_tolerancia_valida" CHECK ("ajuste_usuario"."tolerancia" in ('estricta', 'flexible'))
);
--> statement-breakpoint
CREATE TABLE "letra" (
	"usuario_id" uuid NOT NULL,
	"id" uuid NOT NULL,
	"libreta_id" uuid NOT NULL,
	"titulo" text NOT NULL,
	"texto" text NOT NULL,
	"copia_de" uuid,
	"version" integer NOT NULL,
	"cambio" bigint NOT NULL,
	"creado_en" timestamp with time zone NOT NULL,
	"actualizado_en" timestamp with time zone NOT NULL,
	"eliminado_en" timestamp with time zone,
	CONSTRAINT "letra_pk" PRIMARY KEY("usuario_id","id")
);
--> statement-breakpoint
CREATE TABLE "letra_version" (
	"usuario_id" uuid NOT NULL,
	"letra_id" uuid NOT NULL,
	"version" integer NOT NULL,
	"titulo" text NOT NULL,
	"texto" text NOT NULL,
	"creado_en" timestamp with time zone NOT NULL,
	CONSTRAINT "letra_version_pk" PRIMARY KEY("usuario_id","letra_id","version")
);
--> statement-breakpoint
CREATE TABLE "libreta" (
	"usuario_id" uuid NOT NULL,
	"id" uuid NOT NULL,
	"nombre" text NOT NULL,
	"version" integer NOT NULL,
	"cambio" bigint NOT NULL,
	"creado_en" timestamp with time zone NOT NULL,
	"actualizado_en" timestamp with time zone NOT NULL,
	"eliminado_en" timestamp with time zone,
	CONSTRAINT "libreta_pk" PRIMARY KEY("usuario_id","id")
);
--> statement-breakpoint
CREATE TABLE "pronunciacion_silaba" (
	"usuario_id" uuid NOT NULL,
	"libreta_id" uuid NOT NULL,
	"palabra" text NOT NULL,
	"orden" integer NOT NULL,
	"fonemas" text NOT NULL,
	"nucleo" text NOT NULL,
	"tonica" boolean NOT NULL,
	"letras" integer NOT NULL,
	CONSTRAINT "pronunciacion_silaba_pk" PRIMARY KEY("usuario_id","libreta_id","palabra","orden"),
	CONSTRAINT "pronunciacion_silaba_nucleo_valido" CHECK ("pronunciacion_silaba"."nucleo" in ('a', 'e', 'i', 'o', 'u'))
);
--> statement-breakpoint
CREATE TABLE "pronunciacion_usuario" (
	"usuario_id" uuid NOT NULL,
	"libreta_id" uuid NOT NULL,
	"palabra" text NOT NULL,
	"orden" integer NOT NULL,
	CONSTRAINT "pronunciacion_usuario_pk" PRIMARY KEY("usuario_id","libreta_id","palabra")
);
--> statement-breakpoint
CREATE TABLE "rima_manual" (
	"usuario_id" uuid NOT NULL,
	"letra_id" uuid NOT NULL,
	"orden" integer NOT NULL,
	CONSTRAINT "rima_manual_pk" PRIMARY KEY("usuario_id","letra_id","orden")
);
--> statement-breakpoint
CREATE TABLE "rima_manual_rango" (
	"usuario_id" uuid NOT NULL,
	"letra_id" uuid NOT NULL,
	"rima_orden" integer NOT NULL,
	"orden" integer NOT NULL,
	"inicio" integer NOT NULL,
	"fin" integer NOT NULL,
	CONSTRAINT "rima_manual_rango_pk" PRIMARY KEY("usuario_id","letra_id","rima_orden","orden"),
	CONSTRAINT "rima_manual_rango_valido" CHECK ("rima_manual_rango"."inicio" >= 0 and "rima_manual_rango"."inicio" < "rima_manual_rango"."fin")
);
--> statement-breakpoint
CREATE TABLE "enlace_compartido" (
	"usuario_id" uuid NOT NULL,
	"id" uuid NOT NULL,
	"letra_id" uuid NOT NULL,
	"token" text NOT NULL,
	"creado_en" timestamp with time zone NOT NULL,
	"vence_en" timestamp with time zone,
	"revocado_en" timestamp with time zone,
	CONSTRAINT "enlace_compartido_pk" PRIMARY KEY("usuario_id","id"),
	CONSTRAINT "enlace_compartido_token_unique" UNIQUE("token")
);
--> statement-breakpoint
CREATE TABLE "estimulo" (
	"usuario_id" uuid NOT NULL,
	"id" uuid NOT NULL,
	"modo" text NOT NULL,
	"texto" text NOT NULL,
	"version" integer NOT NULL,
	"cambio" bigint NOT NULL,
	"creado_en" timestamp with time zone NOT NULL,
	"actualizado_en" timestamp with time zone NOT NULL,
	"eliminado_en" timestamp with time zone,
	CONSTRAINT "estimulo_pk" PRIMARY KEY("usuario_id","id"),
	CONSTRAINT "estimulo_modo_valido" CHECK ("estimulo"."modo" in ('palabras', 'conceptos', 'terminaciones', 'situaciones'))
);
--> statement-breakpoint
CREATE TABLE "pista" (
	"usuario_id" uuid NOT NULL,
	"id" uuid NOT NULL,
	"clave_archivo" text NOT NULL,
	"nombre" text NOT NULL,
	"tipo_mime" text NOT NULL,
	"tamano_bytes" bigint NOT NULL,
	"duracion_ms" integer NOT NULL,
	"bpm" double precision NOT NULL,
	"compas_pulsos" integer NOT NULL,
	"compas_figura" integer NOT NULL,
	"primer_tiempo_ms" double precision NOT NULL,
	"version" integer NOT NULL,
	"cambio" bigint NOT NULL,
	"creado_en" timestamp with time zone NOT NULL,
	"actualizado_en" timestamp with time zone NOT NULL,
	"eliminado_en" timestamp with time zone,
	CONSTRAINT "pista_pk" PRIMARY KEY("usuario_id","id"),
	CONSTRAINT "pista_clave_archivo_unique" UNIQUE("clave_archivo"),
	CONSTRAINT "pista_bpm_valido" CHECK ("pista"."bpm" > 0),
	CONSTRAINT "pista_tamano_valido" CHECK ("pista"."tamano_bytes" >= 0)
);
--> statement-breakpoint
CREATE TABLE "sesion_entrenamiento" (
	"usuario_id" uuid NOT NULL,
	"id" uuid NOT NULL,
	"modo" text NOT NULL,
	"iniciada_en" timestamp with time zone NOT NULL,
	"duracion_segundos" integer NOT NULL,
	"version" integer NOT NULL,
	"cambio" bigint NOT NULL,
	"creado_en" timestamp with time zone NOT NULL,
	"actualizado_en" timestamp with time zone NOT NULL,
	"eliminado_en" timestamp with time zone,
	CONSTRAINT "sesion_entrenamiento_pk" PRIMARY KEY("usuario_id","id"),
	CONSTRAINT "sesion_entrenamiento_modo_valido" CHECK ("sesion_entrenamiento"."modo" in ('palabras', 'conceptos', 'terminaciones', 'situaciones')),
	CONSTRAINT "sesion_entrenamiento_duracion_valida" CHECK ("sesion_entrenamiento"."duracion_segundos" >= 0)
);
--> statement-breakpoint
CREATE TABLE "toma" (
	"usuario_id" uuid NOT NULL,
	"id" uuid NOT NULL,
	"letra_id" uuid NOT NULL,
	"pista_id" uuid,
	"clave_archivo" text NOT NULL,
	"nombre" text NOT NULL,
	"tipo_mime" text NOT NULL,
	"tamano_bytes" bigint NOT NULL,
	"duracion_ms" integer NOT NULL,
	"version" integer NOT NULL,
	"cambio" bigint NOT NULL,
	"creado_en" timestamp with time zone NOT NULL,
	"actualizado_en" timestamp with time zone NOT NULL,
	"eliminado_en" timestamp with time zone,
	CONSTRAINT "toma_pk" PRIMARY KEY("usuario_id","id"),
	CONSTRAINT "toma_clave_archivo_unique" UNIQUE("clave_archivo"),
	CONSTRAINT "toma_tamano_valido" CHECK ("toma"."tamano_bytes" >= 0)
);
--> statement-breakpoint
CREATE TABLE "cambio_aplicado" (
	"usuario_id" uuid NOT NULL,
	"id" uuid NOT NULL,
	"recurso" text NOT NULL,
	"registro_id" uuid NOT NULL,
	"version" integer NOT NULL,
	"copia_id" uuid,
	"creado_en" timestamp with time zone NOT NULL,
	CONSTRAINT "cambio_aplicado_pk" PRIMARY KEY("usuario_id","id"),
	CONSTRAINT "cambio_aplicado_recurso_valido" CHECK ("cambio_aplicado"."recurso" in ('libretas', 'letras', 'ajustes'))
);
--> statement-breakpoint
CREATE TABLE "secuencia_cambios" (
	"usuario_id" uuid PRIMARY KEY NOT NULL,
	"ultimo" bigint NOT NULL
);
--> statement-breakpoint
ALTER TABLE "cuenta" ADD CONSTRAINT "cuenta_usuario_id_usuario_id_fk" FOREIGN KEY ("usuario_id") REFERENCES "public"."usuario"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sesion" ADD CONSTRAINT "sesion_usuario_id_usuario_id_fk" FOREIGN KEY ("usuario_id") REFERENCES "public"."usuario"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "acento_forzado" ADD CONSTRAINT "acento_forzado_letra_fk" FOREIGN KEY ("usuario_id","letra_id") REFERENCES "public"."letra"("usuario_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ajuste_usuario" ADD CONSTRAINT "ajuste_usuario_usuario_id_usuario_id_fk" FOREIGN KEY ("usuario_id") REFERENCES "public"."usuario"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "letra" ADD CONSTRAINT "letra_libreta_fk" FOREIGN KEY ("usuario_id","libreta_id") REFERENCES "public"."libreta"("usuario_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "letra" ADD CONSTRAINT "letra_copia_de_fk" FOREIGN KEY ("usuario_id","copia_de") REFERENCES "public"."letra"("usuario_id","id") ON DELETE set null ("copia_de") ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "letra_version" ADD CONSTRAINT "letra_version_letra_fk" FOREIGN KEY ("usuario_id","letra_id") REFERENCES "public"."letra"("usuario_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "libreta" ADD CONSTRAINT "libreta_usuario_id_usuario_id_fk" FOREIGN KEY ("usuario_id") REFERENCES "public"."usuario"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pronunciacion_silaba" ADD CONSTRAINT "pronunciacion_silaba_palabra_fk" FOREIGN KEY ("usuario_id","libreta_id","palabra") REFERENCES "public"."pronunciacion_usuario"("usuario_id","libreta_id","palabra") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pronunciacion_usuario" ADD CONSTRAINT "pronunciacion_usuario_libreta_fk" FOREIGN KEY ("usuario_id","libreta_id") REFERENCES "public"."libreta"("usuario_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rima_manual" ADD CONSTRAINT "rima_manual_letra_fk" FOREIGN KEY ("usuario_id","letra_id") REFERENCES "public"."letra"("usuario_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rima_manual_rango" ADD CONSTRAINT "rima_manual_rango_rima_fk" FOREIGN KEY ("usuario_id","letra_id","rima_orden") REFERENCES "public"."rima_manual"("usuario_id","letra_id","orden") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "enlace_compartido" ADD CONSTRAINT "enlace_compartido_usuario_id_usuario_id_fk" FOREIGN KEY ("usuario_id") REFERENCES "public"."usuario"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "enlace_compartido" ADD CONSTRAINT "enlace_compartido_letra_fk" FOREIGN KEY ("usuario_id","letra_id") REFERENCES "public"."letra"("usuario_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "estimulo" ADD CONSTRAINT "estimulo_usuario_id_usuario_id_fk" FOREIGN KEY ("usuario_id") REFERENCES "public"."usuario"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pista" ADD CONSTRAINT "pista_usuario_id_usuario_id_fk" FOREIGN KEY ("usuario_id") REFERENCES "public"."usuario"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sesion_entrenamiento" ADD CONSTRAINT "sesion_entrenamiento_usuario_id_usuario_id_fk" FOREIGN KEY ("usuario_id") REFERENCES "public"."usuario"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "toma" ADD CONSTRAINT "toma_usuario_id_usuario_id_fk" FOREIGN KEY ("usuario_id") REFERENCES "public"."usuario"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "toma" ADD CONSTRAINT "toma_letra_fk" FOREIGN KEY ("usuario_id","letra_id") REFERENCES "public"."letra"("usuario_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "toma" ADD CONSTRAINT "toma_pista_fk" FOREIGN KEY ("usuario_id","pista_id") REFERENCES "public"."pista"("usuario_id","id") ON DELETE set null ("pista_id") ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cambio_aplicado" ADD CONSTRAINT "cambio_aplicado_usuario_id_usuario_id_fk" FOREIGN KEY ("usuario_id") REFERENCES "public"."usuario"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "secuencia_cambios" ADD CONSTRAINT "secuencia_cambios_usuario_id_usuario_id_fk" FOREIGN KEY ("usuario_id") REFERENCES "public"."usuario"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "cuenta_usuario_idx" ON "cuenta" USING btree ("usuario_id");--> statement-breakpoint
CREATE INDEX "limite_intentos_vence_idx" ON "limite_intentos" USING btree ("vence_en");--> statement-breakpoint
CREATE INDEX "sesion_usuario_idx" ON "sesion" USING btree ("usuario_id");--> statement-breakpoint
CREATE INDEX "verificacion_identificador_idx" ON "verificacion" USING btree ("identificador");--> statement-breakpoint
CREATE UNIQUE INDEX "letra_cambio_idx" ON "letra" USING btree ("usuario_id","cambio");--> statement-breakpoint
CREATE UNIQUE INDEX "libreta_cambio_idx" ON "libreta" USING btree ("usuario_id","cambio");--> statement-breakpoint
CREATE INDEX "enlace_compartido_letra_idx" ON "enlace_compartido" USING btree ("usuario_id","letra_id");--> statement-breakpoint
CREATE UNIQUE INDEX "estimulo_cambio_idx" ON "estimulo" USING btree ("usuario_id","cambio");--> statement-breakpoint
CREATE UNIQUE INDEX "pista_cambio_idx" ON "pista" USING btree ("usuario_id","cambio");--> statement-breakpoint
CREATE UNIQUE INDEX "sesion_entrenamiento_cambio_idx" ON "sesion_entrenamiento" USING btree ("usuario_id","cambio");--> statement-breakpoint
CREATE INDEX "sesion_entrenamiento_inicio_idx" ON "sesion_entrenamiento" USING btree ("usuario_id","iniciada_en");--> statement-breakpoint
CREATE UNIQUE INDEX "toma_cambio_idx" ON "toma" USING btree ("usuario_id","cambio");--> statement-breakpoint
CREATE INDEX "toma_letra_idx" ON "toma" USING btree ("usuario_id","letra_id");--> statement-breakpoint
CREATE INDEX "cambio_aplicado_fecha_idx" ON "cambio_aplicado" USING btree ("usuario_id","creado_en");