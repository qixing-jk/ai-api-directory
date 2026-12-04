ALTER TABLE "observation_batches" ADD COLUMN "queue_search_fields" jsonb;
--> statement-breakpoint
ALTER TABLE "observation_batches" ADD COLUMN "queue_zero_secret" boolean;
--> statement-breakpoint
ALTER TABLE "observation_batches" ADD COLUMN "queue_display" jsonb;
--> statement-breakpoint
ALTER TABLE "observation_batches" ADD COLUMN "queue_generated_at" timestamp with time zone;
--> statement-breakpoint
CREATE TABLE "observation_queue_search_terms" (
	"batch_id" uuid NOT NULL,
	"term" text NOT NULL,
	CONSTRAINT "observation_queue_search_terms_batch_id_observation_batches_batch_id_fk" FOREIGN KEY ("batch_id") REFERENCES "public"."observation_batches"("batch_id") ON DELETE cascade ON UPDATE no action
);
--> statement-breakpoint
CREATE FUNCTION observation_queue_value_is_sensitive(value jsonb, path text[]) RETURNS boolean AS $$
DECLARE
  child record;
  normalized_key text;
BEGIN
  IF jsonb_typeof(value) = 'string' AND (value #>> '{}') ~* '(^|[^a-z0-9_])(sk-|bearer[[:space:]]|cookie|authorization[[:space:]]*[:=]|api[-_ ]?(key|token)[[:space:]]*[:=]|access[-_ ]?(key|token)[[:space:]]*[:=]|refresh[-_ ]?(key|token)[[:space:]]*[:=]|session[-_ ]?(key|token)[[:space:]]*[:=]|token[[:space:]]*[:=]|password[[:space:]]*[:=]|secret[[:space:]]*[:=]|eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+)' THEN
    RETURN true;
  END IF;
  IF jsonb_typeof(value) = 'object' THEN
    FOR child IN SELECT key, val FROM jsonb_each(value) AS item(key, val) LOOP
      normalized_key := regexp_replace(lower(child.key), '[-_[:space:]]', '', 'g');
      IF cardinality(path) = 3
        AND path[1] = 'observations'
        AND path[3] = 'allApiHub'
        AND child.key = 'defaultAuthType'
        AND child.val #>> '{}' IN ('access_token', 'cookie', 'none') THEN
        CONTINUE;
      END IF;
      IF normalized_key ~ '(apikey|accesskey|accesstoken|refreshtoken|token|secret|password|authorization|cookie|accountname|tokenname|userid|email|exactbalance|exactquota|preciseusage|requestbody|responsebody|prompt|modeloutput|rawlog|rawlogs|rawerror|rawstack|screenshot|sourcecount|serverconfidence)'
        AND jsonb_typeof(child.val) NOT IN ('boolean', 'number', 'null') THEN
        RETURN true;
      END IF;
      IF observation_queue_value_is_sensitive(child.val, path || child.key) THEN RETURN true; END IF;
    END LOOP;
  ELSIF jsonb_typeof(value) = 'array' THEN
    FOR child IN SELECT val, ordinality FROM jsonb_array_elements(value) WITH ORDINALITY AS item(val, ordinality) LOOP
      IF observation_queue_value_is_sensitive(child.val, path || (child.ordinality - 1)::text) THEN RETURN true; END IF;
    END LOOP;
  END IF;
  RETURN false;
END;
$$ LANGUAGE plpgsql IMMUTABLE;
--> statement-breakpoint
WITH queue_entries AS (
  SELECT
    batch.batch_id,
    candidate.ordinal,
    candidate.kind,
    candidate.payload,
    CASE
      WHEN candidate.kind = 'site' THEN candidate.payload->>'origin'
      WHEN candidate.kind = 'endpoint' THEN coalesce(candidate.payload->>'publicUrl', candidate.payload->>'origin')
    END AS origin,
    candidate.payload->>'displayName' AS display_name,
    candidate.payload->>'siteType' AS site_type,
    CASE WHEN candidate.kind = 'endpoint' THEN jsonb_build_object(
      'url', coalesce(candidate.payload->>'publicUrl', candidate.payload->>'origin'),
      'kind', candidate.payload->>'endpointKind'
    ) END AS endpoint
  FROM observation_batches AS batch
  LEFT JOIN observation_candidates AS candidate ON candidate.batch_id = batch.batch_id
),
queue_details AS (
  SELECT
    batch_id,
    coalesce(
      (array_agg(origin ORDER BY ordinal) FILTER (WHERE kind = 'site'))[1],
      (array_agg(origin ORDER BY ordinal) FILTER (WHERE kind = 'endpoint'))[1]
    ) AS origin,
    coalesce(jsonb_agg(display_name ORDER BY ordinal) FILTER (WHERE kind = 'site'), '[]'::jsonb) AS names,
    coalesce(jsonb_agg(site_type ORDER BY ordinal) FILTER (WHERE kind = 'site'), '[]'::jsonb) AS site_types,
    coalesce(jsonb_agg(endpoint ORDER BY ordinal) FILTER (WHERE kind = 'endpoint'), '[]'::jsonb) AS endpoints,
    coalesce(bool_and(NOT CASE
      WHEN kind = 'site' THEN observation_queue_value_is_sensitive(payload, ARRAY['observations', ordinal::text])
      ELSE observation_queue_value_is_sensitive(jsonb_build_object('kind', kind, 'payload', payload), ARRAY[]::text[])
    END) FILTER (WHERE kind IS NOT NULL), true) AS zero_secret
  FROM queue_entries
  GROUP BY batch_id
),
queue_projection AS (
  SELECT
    batch.batch_id,
    batch.metadata->>'generatedAt' AS generated_at,
    CASE WHEN details.origin IS NULL THEN NULL ELSE
      split_part(split_part(regexp_replace(details.origin, '^https?://', '', 'i'), '/', 1), '?', 1)
    END AS domain,
    details.names,
    details.site_types,
    details.endpoints,
    details.zero_secret
  FROM observation_batches AS batch
  JOIN queue_details AS details ON details.batch_id = batch.batch_id
)
UPDATE observation_batches AS batch SET
  queue_generated_at = projection.generated_at::timestamptz,
  queue_search_fields = CASE WHEN projection.domain IS NULL THEN '[]'::jsonb ELSE jsonb_build_array(projection.domain) END || projection.names || coalesce((
    SELECT jsonb_agg(endpoint->>'url') FROM jsonb_array_elements(projection.endpoints) AS endpoint
  ), '[]'::jsonb),
  queue_zero_secret = projection.zero_secret,
  queue_display = jsonb_build_object(
    'domain', projection.domain,
    'names', projection.names,
    'siteTypes', projection.site_types,
    'endpoints', projection.endpoints
  )
FROM queue_projection AS projection
WHERE batch.batch_id = projection.batch_id;
--> statement-breakpoint
INSERT INTO observation_queue_search_terms (batch_id, term)
SELECT DISTINCT batch.batch_id, substr(lower(fields.field), starts.position, gram.length)
FROM observation_batches AS batch
CROSS JOIN LATERAL jsonb_array_elements_text(batch.queue_search_fields) AS fields(field)
CROSS JOIN LATERAL generate_series(1, char_length(fields.field)) AS starts(position)
CROSS JOIN (VALUES (1), (2), (3)) AS gram(length)
WHERE starts.position + gram.length - 1 <= char_length(fields.field);
--> statement-breakpoint
DROP FUNCTION observation_queue_value_is_sensitive(jsonb, text[]);
--> statement-breakpoint
CREATE INDEX "observation_batches_queue_order_idx" ON "observation_batches" USING btree ((coalesce("review"->>'status', 'pending')), ("metadata"->>'source'), "queue_generated_at", "batch_id");
--> statement-breakpoint
CREATE INDEX "observation_batches_queue_status_time_idx" ON "observation_batches" USING btree ((coalesce("review"->>'status', 'pending')), "queue_generated_at", "batch_id");
--> statement-breakpoint
CREATE INDEX "observation_batches_queue_risk_idx" ON "observation_batches" USING btree ((coalesce("review"->>'status', 'pending')), "queue_zero_secret", ((coalesce(("summary"->>'riskReviewItems')::int, 0))));
--> statement-breakpoint
CREATE UNIQUE INDEX "observation_queue_search_terms_term_batch_idx" ON "observation_queue_search_terms" USING btree ("term", "batch_id");
--> statement-breakpoint
CREATE TABLE "observation_queue_stats" (
	"status" text PRIMARY KEY NOT NULL,
	"batches" integer DEFAULT 0 NOT NULL,
	"candidates" integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
INSERT INTO "observation_queue_stats" ("status", "batches", "candidates")
SELECT coalesce("review"->>'status', 'pending'), count(*)::int,
  sum(
    coalesce(("summary"->>'siteCandidates')::int, 0) +
    coalesce(("summary"->>'endpointCandidates')::int, 0) +
    coalesce(("summary"->>'modelCandidates')::int, 0) +
    coalesce(("summary"->>'modelRouteCandidates')::int, 0) +
    coalesce(("summary"->>'priceCandidates')::int, 0) +
    coalesce(("summary"->>'capabilityCandidates')::int, 0) +
    coalesce(("summary"->>'riskReviewItems')::int, 0) +
    coalesce(("summary"->>'verificationProbeEvidence')::int, 0) +
    coalesce(("summary"->>'cliSupportEvidence')::int, 0)
  )::int
FROM "observation_batches"
GROUP BY coalesce("review"->>'status', 'pending');
--> statement-breakpoint
CREATE FUNCTION update_observation_queue_stats() RETURNS trigger AS $$
DECLARE
  old_status text;
  new_status text;
  candidate_total integer;
BEGIN
  candidate_total :=
    coalesce((NEW."summary"->>'siteCandidates')::int, 0) +
    coalesce((NEW."summary"->>'endpointCandidates')::int, 0) +
    coalesce((NEW."summary"->>'modelCandidates')::int, 0) +
    coalesce((NEW."summary"->>'modelRouteCandidates')::int, 0) +
    coalesce((NEW."summary"->>'priceCandidates')::int, 0) +
    coalesce((NEW."summary"->>'capabilityCandidates')::int, 0) +
    coalesce((NEW."summary"->>'riskReviewItems')::int, 0) +
    coalesce((NEW."summary"->>'verificationProbeEvidence')::int, 0) +
    coalesce((NEW."summary"->>'cliSupportEvidence')::int, 0);
  new_status := coalesce(NEW."review"->>'status', 'pending');
  IF TG_OP = 'INSERT' THEN
    INSERT INTO "observation_queue_stats" ("status", "batches", "candidates")
    VALUES (new_status, 1, candidate_total)
    ON CONFLICT ("status") DO UPDATE SET
      "batches" = "observation_queue_stats"."batches" + 1,
      "candidates" = "observation_queue_stats"."candidates" + candidate_total;
    RETURN NEW;
  END IF;
  old_status := coalesce(OLD."review"->>'status', 'pending');
  IF old_status <> new_status THEN
    UPDATE "observation_queue_stats"
    SET "batches" = "batches" - 1, "candidates" = "candidates" - candidate_total
    WHERE "status" = old_status;
    INSERT INTO "observation_queue_stats" ("status", "batches", "candidates")
    VALUES (new_status, 1, candidate_total)
    ON CONFLICT ("status") DO UPDATE SET
      "batches" = "observation_queue_stats"."batches" + 1,
      "candidates" = "observation_queue_stats"."candidates" + candidate_total;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;
--> statement-breakpoint
CREATE TRIGGER "observation_queue_stats_insert" AFTER INSERT ON "observation_batches"
FOR EACH ROW EXECUTE FUNCTION update_observation_queue_stats();
--> statement-breakpoint
CREATE TRIGGER "observation_queue_stats_review" AFTER UPDATE OF "review" ON "observation_batches"
FOR EACH ROW EXECUTE FUNCTION update_observation_queue_stats();
