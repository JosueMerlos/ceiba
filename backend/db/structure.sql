SET statement_timeout = 0;
SET lock_timeout = 0;
SET idle_in_transaction_session_timeout = 0;
SET transaction_timeout = 0;
SET client_encoding = 'UTF8';
SET standard_conforming_strings = on;
SELECT pg_catalog.set_config('search_path', '', false);
SET check_function_bodies = false;
SET xmloption = content;
SET client_min_messages = warning;
SET row_security = off;

--
-- Name: btree_gist; Type: EXTENSION; Schema: -; Owner: -
--

CREATE EXTENSION IF NOT EXISTS btree_gist WITH SCHEMA public;


--
-- Name: EXTENSION btree_gist; Type: COMMENT; Schema: -; Owner: -
--

COMMENT ON EXTENSION btree_gist IS 'support for indexing common datatypes in GiST';


--
-- Name: citext; Type: EXTENSION; Schema: -; Owner: -
--

CREATE EXTENSION IF NOT EXISTS citext WITH SCHEMA public;


--
-- Name: EXTENSION citext; Type: COMMENT; Schema: -; Owner: -
--

COMMENT ON EXTENSION citext IS 'data type for case-insensitive character strings';


--
-- Name: cross_tenant_active_api_key(text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.cross_tenant_active_api_key(p_token_digest text) RETURNS TABLE(id uuid, organization_id uuid, scopes text[], last_used_at timestamp without time zone, expires_at timestamp without time zone, revoked_at timestamp without time zone)
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$ SELECT k.id, k.organization_id, k.scopes, k.last_used_at, k.expires_at, k.revoked_at
FROM public.api_keys k WHERE k.token_digest = p_token_digest AND k.revoked_at IS NULL
LIMIT 1
 $$;


--
-- Name: cross_tenant_branch_counts(uuid[]); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.cross_tenant_branch_counts(p_organization_ids uuid[]) RETURNS TABLE(organization_id uuid, branches_count bigint)
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$ SELECT b.organization_id, count(*) FROM public.branches b
WHERE b.organization_id = ANY (p_organization_ids) GROUP BY b.organization_id
 $$;


SET default_tablespace = '';

SET default_table_access_method = heap;

--
-- Name: companies; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.companies (
    id uuid DEFAULT uuidv7() NOT NULL,
    organization_id uuid NOT NULL,
    name character varying NOT NULL,
    slug character varying NOT NULL,
    business_type character varying NOT NULL,
    currency character varying(3) NOT NULL,
    locale character varying DEFAULT 'es-NI'::character varying NOT NULL,
    status character varying DEFAULT 'active'::character varying NOT NULL,
    created_at timestamp(6) without time zone NOT NULL,
    updated_at timestamp(6) without time zone NOT NULL,
    brand_name character varying(80),
    tagline character varying(140),
    primary_color character varying(7),
    secondary_color character varying(7),
    accent_color character varying(7),
    font_choice character varying,
    CONSTRAINT chk_companies_accent_color_format CHECK (((accent_color IS NULL) OR ((accent_color)::text ~ '^#[0-9A-F]{6}$'::text))),
    CONSTRAINT chk_companies_currency CHECK ((((currency)::text = 'NIO'::text) OR ((currency)::text = 'USD'::text))),
    CONSTRAINT chk_companies_font_choice CHECK (((font_choice IS NULL) OR ((font_choice)::text = 'figtree'::text) OR ((font_choice)::text = 'lora'::text) OR ((font_choice)::text = 'nunito'::text))),
    CONSTRAINT chk_companies_primary_color_format CHECK (((primary_color IS NULL) OR ((primary_color)::text ~ '^#[0-9A-F]{6}$'::text))),
    CONSTRAINT chk_companies_secondary_color_format CHECK (((secondary_color IS NULL) OR ((secondary_color)::text ~ '^#[0-9A-F]{6}$'::text))),
    CONSTRAINT chk_companies_slug_format CHECK (((slug)::text ~ '^[a-z0-9-]{3,40}$'::text)),
    CONSTRAINT chk_companies_status CHECK ((((status)::text = 'active'::text) OR ((status)::text = 'inactive'::text)))
);


--
-- Name: cross_tenant_company_by_slug(text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.cross_tenant_company_by_slug(p_slug text) RETURNS SETOF public.companies
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$ SELECT c.* FROM public.companies c WHERE c.slug = p_slug LIMIT 1
 $$;


--
-- Name: cross_tenant_company_slugs(uuid[]); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.cross_tenant_company_slugs(p_organization_ids uuid[]) RETURNS TABLE(organization_id uuid, slug character varying, created_at timestamp without time zone)
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$ SELECT c.organization_id, c.slug, c.created_at FROM public.companies c WHERE c.organization_id = ANY (p_organization_ids)
 $$;


--
-- Name: cross_tenant_organization_ids_awaiting_owner(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.cross_tenant_organization_ids_awaiting_owner() RETURNS SETOF uuid
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$ SELECT i.organization_id FROM public.invitations i JOIN public.roles r ON r.id = i.role_id
WHERE r.key = 'org_owner' AND i.accepted_at IS NULL AND i.revoked_at IS NULL
 $$;


--
-- Name: cross_tenant_organization_ids_by_slug(text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.cross_tenant_organization_ids_by_slug(p_pattern text) RETURNS SETOF uuid
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$ SELECT c.organization_id FROM public.companies c WHERE c.slug ILIKE p_pattern
 $$;


--
-- Name: cross_tenant_organization_ids_owned_by(uuid[]); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.cross_tenant_organization_ids_owned_by(p_user_ids uuid[]) RETURNS SETOF uuid
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$ SELECT DISTINCT m.organization_id
FROM public.memberships m JOIN public.roles r ON r.id = m.role_id
WHERE r.key = 'org_owner' AND m.user_id = ANY (p_user_ids)
 $$;


--
-- Name: cross_tenant_organization_owners(uuid[]); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.cross_tenant_organization_owners(p_organization_ids uuid[]) RETURNS TABLE(organization_id uuid, user_id uuid, created_at timestamp without time zone)
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$ SELECT m.organization_id, m.user_id, m.created_at
FROM public.memberships m JOIN public.roles r ON r.id = m.role_id
WHERE r.key = 'org_owner' AND m.organization_id = ANY (p_organization_ids)
 $$;


--
-- Name: cross_tenant_outbox_claim(integer); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.cross_tenant_outbox_claim(p_limit integer) RETURNS TABLE(id uuid, organization_id uuid, name character varying, published_at timestamp without time zone)
    LANGUAGE sql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
  SELECT e.id, e.organization_id, e.name, e.published_at FROM public.outbox_events e
  WHERE e.published_at IS NULL
  ORDER BY e.id
  LIMIT LEAST(p_limit, 1000)
  FOR UPDATE SKIP LOCKED
$$;


--
-- Name: cross_tenant_outbox_lag(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.cross_tenant_outbox_lag() RETURNS TABLE(pending bigint, oldest_occurred_at timestamp without time zone)
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
  SELECT (SELECT count(*) FROM public.outbox_events e WHERE e.published_at IS NULL),
         (SELECT e.occurred_at FROM public.outbox_events e WHERE e.published_at IS NULL ORDER BY e.id LIMIT 1)
$$;


--
-- Name: cross_tenant_owner_invitations(uuid[]); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.cross_tenant_owner_invitations(p_organization_ids uuid[]) RETURNS TABLE(id uuid, organization_id uuid, role_id uuid, email character varying, full_name character varying, expires_at timestamp without time zone, accepted_at timestamp without time zone, revoked_at timestamp without time zone)
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$ SELECT i.id, i.organization_id, i.role_id, i.email, i.full_name, i.expires_at, i.accepted_at, i.revoked_at
FROM public.invitations i JOIN public.roles r ON r.id = i.role_id
WHERE r.key = 'org_owner' AND i.organization_id = ANY (p_organization_ids)
  AND i.accepted_at IS NULL AND i.revoked_at IS NULL
 $$;


--
-- Name: cross_tenant_taken_slugs(text[]); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.cross_tenant_taken_slugs(p_slugs text[]) RETURNS SETOF character varying
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$ SELECT c.slug FROM public.companies c WHERE c.slug = ANY (p_slugs)
 $$;


--
-- Name: cross_tenant_user_holds_role(uuid, text[]); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.cross_tenant_user_holds_role(p_user_id uuid, p_role_keys text[]) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$ SELECT EXISTS (
  SELECT 1 FROM public.memberships m JOIN public.roles r ON r.id = m.role_id
  WHERE m.user_id = p_user_id AND r.key = ANY (p_role_keys)
)
 $$;


--
-- Name: cross_tenant_user_organization_ids(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.cross_tenant_user_organization_ids(p_user_id uuid) RETURNS SETOF uuid
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$ SELECT DISTINCT m.organization_id FROM public.memberships m WHERE m.user_id = p_user_id
 $$;


--
-- Name: enforce_single_org_owner(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.enforce_single_org_owner() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE
  previous_setting text;
  owners integer;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM roles WHERE id = NEW.role_id AND key = 'org_owner') THEN
    RETURN NULL;
  END IF;

  previous_setting := current_setting('app.organization_id', true);
  PERFORM set_config('app.organization_id', NEW.organization_id::text, true);
  PERFORM 1 FROM organizations WHERE id = NEW.organization_id FOR NO KEY UPDATE;
  SELECT count(*) INTO owners FROM memberships m JOIN roles r ON r.id = m.role_id
    WHERE m.organization_id = NEW.organization_id AND r.key = 'org_owner';
  PERFORM set_config('app.organization_id', coalesce(previous_setting, ''), true);

  IF owners > 1 THEN
    RAISE EXCEPTION 'la organización % ya tiene dueño', NEW.organization_id
      USING ERRCODE = '23505', CONSTRAINT = 'single_org_owner';
  END IF;
  RETURN NULL;
END
$$;


--
-- Name: reject_audit_mutation(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.reject_audit_mutation() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  RAISE EXCEPTION '% es append-only: % no está permitido', TG_TABLE_NAME, TG_OP USING ERRCODE = 'restrict_violation';
END
$$;


--
-- Name: reject_row_update(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.reject_row_update() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  RAISE EXCEPTION '% es inmutable: % no está permitido', TG_TABLE_NAME, TG_OP USING ERRCODE = 'restrict_violation';
END
$$;


--
-- Name: active_storage_attachments; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.active_storage_attachments (
    id uuid DEFAULT uuidv7() NOT NULL,
    name character varying NOT NULL,
    record_type character varying NOT NULL,
    record_id uuid NOT NULL,
    blob_id uuid NOT NULL,
    created_at timestamp(6) without time zone NOT NULL
);


--
-- Name: active_storage_blobs; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.active_storage_blobs (
    id uuid DEFAULT uuidv7() NOT NULL,
    key character varying NOT NULL,
    filename character varying NOT NULL,
    content_type character varying,
    metadata text,
    service_name character varying NOT NULL,
    byte_size bigint NOT NULL,
    checksum character varying,
    created_at timestamp(6) without time zone NOT NULL
);


--
-- Name: active_storage_variant_records; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.active_storage_variant_records (
    id uuid DEFAULT uuidv7() NOT NULL,
    blob_id uuid NOT NULL,
    variation_digest character varying NOT NULL
);


--
-- Name: api_keys; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.api_keys (
    id uuid DEFAULT uuidv7() NOT NULL,
    organization_id uuid NOT NULL,
    name character varying NOT NULL,
    token_digest character varying NOT NULL,
    prefix character varying NOT NULL,
    scopes text[] NOT NULL,
    last_used_at timestamp(6) without time zone,
    expires_at timestamp(6) without time zone,
    revoked_at timestamp(6) without time zone,
    created_by_user_id uuid NOT NULL,
    created_at timestamp(6) without time zone NOT NULL,
    updated_at timestamp(6) without time zone NOT NULL,
    CONSTRAINT chk_api_keys_scopes CHECK ((cardinality(scopes) > 0))
);


--
-- Name: appointment_services; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.appointment_services (
    id uuid DEFAULT uuidv7() NOT NULL,
    organization_id uuid NOT NULL,
    company_id uuid NOT NULL,
    appointment_id uuid NOT NULL,
    service_id uuid NOT NULL,
    "position" integer NOT NULL,
    duration_minutes integer NOT NULL,
    buffer_before_minutes integer NOT NULL,
    buffer_after_minutes integer NOT NULL,
    price_minor bigint NOT NULL,
    currency character varying(3) NOT NULL,
    created_at timestamp(6) without time zone NOT NULL,
    CONSTRAINT chk_appointment_services_buffers CHECK (((buffer_before_minutes >= 0) AND (buffer_after_minutes >= 0))),
    CONSTRAINT chk_appointment_services_currency CHECK (((currency)::text ~ '^[A-Z]{3}$'::text)),
    CONSTRAINT chk_appointment_services_duration CHECK ((duration_minutes > 0)),
    CONSTRAINT chk_appointment_services_position CHECK (("position" >= 0)),
    CONSTRAINT chk_appointment_services_price CHECK ((price_minor >= 0))
);


--
-- Name: appointments; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.appointments (
    id uuid DEFAULT uuidv7() NOT NULL,
    organization_id uuid NOT NULL,
    company_id uuid NOT NULL,
    branch_id uuid NOT NULL,
    professional_id uuid NOT NULL,
    resource_id uuid,
    starts_at timestamp(6) without time zone NOT NULL,
    ends_at timestamp(6) without time zone NOT NULL,
    blocks_from timestamp(6) without time zone NOT NULL,
    blocks_to timestamp(6) without time zone NOT NULL,
    status character varying DEFAULT 'scheduled'::character varying NOT NULL,
    created_at timestamp(6) without time zone NOT NULL,
    updated_at timestamp(6) without time zone NOT NULL,
    customer_id uuid NOT NULL,
    source character varying NOT NULL,
    notes text,
    lock_version integer DEFAULT 0 NOT NULL,
    created_by_type character varying NOT NULL,
    created_by_id uuid,
    rescheduled_from_id uuid,
    cancelled_by character varying,
    cancellation_reason character varying,
    CONSTRAINT chk_appointments_cancellation CHECK (((((status)::text <> 'cancelled'::text) AND (cancelled_by IS NULL) AND (cancellation_reason IS NULL)) OR (((status)::text = 'cancelled'::text) AND (cancelled_by IS NOT NULL) AND (cancellation_reason IS NOT NULL)))),
    CONSTRAINT chk_appointments_cancellation_reason CHECK (((cancellation_reason IS NULL) OR ((cancellation_reason)::text = 'customer_request'::text) OR ((cancellation_reason)::text = 'professional_unavailable'::text) OR ((cancellation_reason)::text = 'business_decision'::text) OR ((cancellation_reason)::text = 'other'::text))),
    CONSTRAINT chk_appointments_cancelled_by CHECK (((cancelled_by IS NULL) OR ((cancelled_by)::text = 'staff'::text) OR ((cancelled_by)::text = 'customer'::text) OR ((cancelled_by)::text = 'system'::text))),
    CONSTRAINT chk_appointments_created_by_type CHECK ((((created_by_type)::text = 'user'::text) OR ((created_by_type)::text = 'api_key'::text) OR ((created_by_type)::text = 'system'::text) OR ((created_by_type)::text = 'public_token'::text) OR ((created_by_type)::text = 'platform_staff'::text))),
    CONSTRAINT chk_appointments_created_by_user_id CHECK ((((created_by_type)::text <> 'user'::text) OR (created_by_id IS NOT NULL))),
    CONSTRAINT chk_appointments_source CHECK ((((source)::text = 'panel'::text) OR ((source)::text = 'public_booking'::text))),
    CONSTRAINT chk_appointments_status CHECK ((((status)::text = 'scheduled'::text) OR ((status)::text = 'confirmed'::text) OR ((status)::text = 'checked_in'::text) OR ((status)::text = 'completed'::text) OR ((status)::text = 'cancelled'::text) OR ((status)::text = 'rescheduled'::text) OR ((status)::text = 'no_show'::text))),
    CONSTRAINT chk_appointments_valid_interval CHECK (((starts_at < ends_at) AND (blocks_from <= starts_at) AND (blocks_to >= ends_at)))
);


--
-- Name: ar_internal_metadata; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.ar_internal_metadata (
    key character varying NOT NULL,
    value character varying,
    created_at timestamp(6) without time zone NOT NULL,
    updated_at timestamp(6) without time zone NOT NULL
);


--
-- Name: audit_events; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.audit_events (
    id uuid DEFAULT uuidv7() NOT NULL,
    organization_id uuid NOT NULL,
    actor_type character varying NOT NULL,
    actor_id uuid,
    request_id character varying,
    ip inet,
    user_agent character varying,
    action character varying NOT NULL,
    auditable_type character varying NOT NULL,
    auditable_id uuid NOT NULL,
    before jsonb,
    after jsonb,
    metadata jsonb DEFAULT '{}'::jsonb NOT NULL,
    created_at timestamp(6) without time zone NOT NULL
);


--
-- Name: auth_audit_events; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.auth_audit_events (
    id uuid DEFAULT uuidv7() NOT NULL,
    action character varying NOT NULL,
    user_id uuid,
    request_id character varying,
    ip inet,
    user_agent character varying,
    metadata jsonb DEFAULT '{}'::jsonb NOT NULL,
    created_at timestamp(6) without time zone NOT NULL
);


--
-- Name: branch_module_settings; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.branch_module_settings (
    id uuid DEFAULT uuidv7() NOT NULL,
    organization_id uuid NOT NULL,
    company_id uuid NOT NULL,
    branch_id uuid NOT NULL,
    module_key character varying NOT NULL,
    settings jsonb DEFAULT '{}'::jsonb NOT NULL,
    created_at timestamp(6) without time zone NOT NULL,
    updated_at timestamp(6) without time zone NOT NULL,
    CONSTRAINT chk_branch_module_settings_settings_object CHECK ((jsonb_typeof(settings) = 'object'::text)),
    CONSTRAINT chk_branch_module_settings_settings_size CHECK ((pg_column_size(settings) < 16384))
);


--
-- Name: branch_service_overrides; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.branch_service_overrides (
    id uuid DEFAULT uuidv7() NOT NULL,
    organization_id uuid NOT NULL,
    company_id uuid NOT NULL,
    branch_id uuid NOT NULL,
    service_id uuid NOT NULL,
    duration_minutes integer,
    price_minor bigint,
    created_at timestamp(6) without time zone NOT NULL,
    updated_at timestamp(6) without time zone NOT NULL,
    CONSTRAINT chk_bso_duration_positive CHECK ((duration_minutes > 0)),
    CONSTRAINT chk_bso_overrides_something CHECK (((duration_minutes IS NOT NULL) OR (price_minor IS NOT NULL))),
    CONSTRAINT chk_bso_price_non_negative CHECK ((price_minor >= 0))
);


--
-- Name: branches; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.branches (
    id uuid DEFAULT uuidv7() NOT NULL,
    organization_id uuid NOT NULL,
    company_id uuid NOT NULL,
    name character varying NOT NULL,
    time_zone character varying DEFAULT 'America/Managua'::character varying NOT NULL,
    address character varying,
    phone_e164 character varying,
    status character varying DEFAULT 'active'::character varying NOT NULL,
    created_at timestamp(6) without time zone NOT NULL,
    updated_at timestamp(6) without time zone NOT NULL,
    CONSTRAINT chk_branches_phone_e164 CHECK (((phone_e164 IS NULL) OR ((phone_e164)::text ~ '^\+[1-9][0-9]{6,14}$'::text))),
    CONSTRAINT chk_branches_status CHECK ((((status)::text = 'active'::text) OR ((status)::text = 'inactive'::text)))
);


--
-- Name: company_modules; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.company_modules (
    id uuid DEFAULT uuidv7() NOT NULL,
    organization_id uuid NOT NULL,
    company_id uuid NOT NULL,
    module_key character varying NOT NULL,
    enabled_at timestamp(6) without time zone NOT NULL,
    disabled_at timestamp(6) without time zone,
    settings jsonb DEFAULT '{}'::jsonb NOT NULL,
    created_at timestamp(6) without time zone NOT NULL,
    updated_at timestamp(6) without time zone NOT NULL,
    CONSTRAINT chk_company_modules_module_key CHECK (((module_key)::text ~ '^[a-z][a-z0-9_]*$'::text)),
    CONSTRAINT chk_company_modules_settings_object CHECK ((jsonb_typeof(settings) = 'object'::text)),
    CONSTRAINT chk_company_modules_settings_size CHECK ((pg_column_size(settings) < 16384))
);


--
-- Name: consents; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.consents (
    id uuid DEFAULT uuidv7() NOT NULL,
    organization_id uuid NOT NULL,
    company_id uuid NOT NULL,
    customer_id uuid NOT NULL,
    purpose character varying NOT NULL,
    channel character varying NOT NULL,
    source character varying NOT NULL,
    notice_version character varying NOT NULL,
    evidence jsonb DEFAULT '{}'::jsonb NOT NULL,
    granted_at timestamp(6) without time zone NOT NULL,
    revoked_at timestamp(6) without time zone,
    revoke_source character varying,
    revoke_evidence jsonb,
    created_at timestamp(6) without time zone NOT NULL,
    updated_at timestamp(6) without time zone NOT NULL,
    CONSTRAINT chk_consents_channel CHECK ((((channel)::text = 'email'::text) OR ((channel)::text = 'whatsapp'::text))),
    CONSTRAINT chk_consents_notice_version_present CHECK ((length(btrim((notice_version)::text)) > 0)),
    CONSTRAINT chk_consents_purpose CHECK (((purpose)::text = 'appointment_reminders'::text)),
    CONSTRAINT chk_consents_revoke_source CHECK (((revoke_source IS NULL) OR ((revoke_source)::text = 'public_booking'::text) OR ((revoke_source)::text = 'staff_entry'::text) OR ((revoke_source)::text = 'import'::text) OR ((revoke_source)::text = 'whatsapp_reply'::text) OR ((revoke_source)::text = 'self_service'::text) OR ((revoke_source)::text = 'archive'::text))),
    CONSTRAINT chk_consents_revoked_after_granted CHECK (((revoked_at IS NULL) OR (revoked_at >= granted_at))),
    CONSTRAINT chk_consents_revoked_with_source CHECK (((revoked_at IS NULL) = (revoke_source IS NULL))),
    CONSTRAINT chk_consents_source CHECK ((((source)::text = 'public_booking'::text) OR ((source)::text = 'staff_entry'::text) OR ((source)::text = 'import'::text) OR ((source)::text = 'whatsapp_reply'::text) OR ((source)::text = 'self_service'::text)))
);


--
-- Name: customers; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.customers (
    id uuid DEFAULT uuidv7() NOT NULL,
    organization_id uuid NOT NULL,
    company_id uuid NOT NULL,
    full_name character varying NOT NULL,
    phone_e164 character varying NOT NULL,
    email character varying,
    notes text,
    archived_at timestamp(6) without time zone,
    created_at timestamp(6) without time zone NOT NULL,
    updated_at timestamp(6) without time zone NOT NULL,
    restored_at timestamp(6) without time zone,
    CONSTRAINT chk_customers_full_name_present CHECK ((length(btrim((full_name)::text)) > 0))
);


--
-- Name: deliveries; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.deliveries (
    id uuid DEFAULT uuidv7() NOT NULL,
    organization_id uuid NOT NULL,
    company_id uuid NOT NULL,
    customer_id uuid NOT NULL,
    template_key character varying NOT NULL,
    channel character varying NOT NULL,
    purpose character varying NOT NULL,
    status character varying NOT NULL,
    provider character varying,
    provider_message_id character varying,
    error_code character varying,
    idempotency_key character varying NOT NULL,
    payload text,
    sent_at timestamp(6) without time zone,
    created_at timestamp(6) without time zone NOT NULL,
    updated_at timestamp(6) without time zone NOT NULL,
    delivered_at timestamp(6) without time zone,
    read_at timestamp(6) without time zone,
    CONSTRAINT chk_deliveries_channel CHECK ((((channel)::text = 'email'::text) OR ((channel)::text = 'whatsapp'::text))),
    CONSTRAINT chk_deliveries_idempotency_key_length CHECK (((length((idempotency_key)::text) >= 1) AND (length((idempotency_key)::text) <= 200))),
    CONSTRAINT chk_deliveries_payload_only_pending CHECK ((((status)::text = 'pending'::text) OR (payload IS NULL))),
    CONSTRAINT chk_deliveries_purpose CHECK ((((purpose)::text = 'appointment_reminders'::text) OR ((purpose)::text = 'appointment_confirmation'::text))),
    CONSTRAINT chk_deliveries_status CHECK ((((status)::text = 'pending'::text) OR ((status)::text = 'sent'::text) OR ((status)::text = 'failed'::text) OR ((status)::text = 'skipped_no_consent'::text) OR ((status)::text = 'skipped_no_address'::text) OR ((status)::text = 'skipped_obsolete'::text)))
);


--
-- Name: flipper_features; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.flipper_features (
    id uuid DEFAULT uuidv7() NOT NULL,
    key character varying NOT NULL,
    created_at timestamp(6) without time zone NOT NULL,
    updated_at timestamp(6) without time zone NOT NULL
);


--
-- Name: flipper_gates; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.flipper_gates (
    id uuid DEFAULT uuidv7() NOT NULL,
    feature_key character varying NOT NULL,
    key character varying NOT NULL,
    value text,
    created_at timestamp(6) without time zone NOT NULL,
    updated_at timestamp(6) without time zone NOT NULL
);


--
-- Name: idempotency_keys; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.idempotency_keys (
    id uuid DEFAULT uuidv7() NOT NULL,
    organization_id uuid NOT NULL,
    principal_key character varying NOT NULL,
    key character varying NOT NULL,
    request_fingerprint character varying NOT NULL,
    response_status integer,
    response_body text,
    response_headers jsonb DEFAULT '{}'::jsonb NOT NULL,
    content_type character varying,
    expires_at timestamp(6) without time zone NOT NULL,
    created_at timestamp(6) without time zone NOT NULL,
    updated_at timestamp(6) without time zone NOT NULL
);


--
-- Name: import_batches; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.import_batches (
    id uuid DEFAULT uuidv7() NOT NULL,
    organization_id uuid NOT NULL,
    company_id uuid NOT NULL,
    branch_id uuid NOT NULL,
    kind character varying NOT NULL,
    status character varying DEFAULT 'previewed'::character varying NOT NULL,
    duplicate_mode character varying,
    created_by_id uuid NOT NULL,
    confirmed_by_id uuid,
    warnings jsonb DEFAULT '[]'::jsonb NOT NULL,
    total_count integer DEFAULT 0 NOT NULL,
    ready_count integer DEFAULT 0 NOT NULL,
    rejected_count integer DEFAULT 0 NOT NULL,
    created_count integer DEFAULT 0 NOT NULL,
    updated_count integer DEFAULT 0 NOT NULL,
    restored_count integer DEFAULT 0 NOT NULL,
    skipped_count integer DEFAULT 0 NOT NULL,
    failed_count integer DEFAULT 0 NOT NULL,
    expires_at timestamp(6) without time zone NOT NULL,
    confirmed_at timestamp(6) without time zone,
    finished_at timestamp(6) without time zone,
    created_at timestamp(6) without time zone NOT NULL,
    updated_at timestamp(6) without time zone NOT NULL,
    consent_declared_at timestamp(6) without time zone,
    CONSTRAINT chk_import_batches_confirmed_by CHECK (((confirmed_at IS NULL) = (confirmed_by_id IS NULL))),
    CONSTRAINT chk_import_batches_duplicate_mode CHECK (((duplicate_mode IS NULL) OR ((duplicate_mode)::text = 'skip'::text) OR ((duplicate_mode)::text = 'update'::text))),
    CONSTRAINT chk_import_batches_kind CHECK ((((kind)::text = 'customers'::text) OR ((kind)::text = 'services'::text) OR ((kind)::text = 'professionals'::text))),
    CONSTRAINT chk_import_batches_status CHECK ((((status)::text = 'previewed'::text) OR ((status)::text = 'queued'::text) OR ((status)::text = 'processing'::text) OR ((status)::text = 'completed'::text) OR ((status)::text = 'failed'::text) OR ((status)::text = 'expired'::text)))
);


--
-- Name: import_rows; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.import_rows (
    id uuid DEFAULT uuidv7() NOT NULL,
    organization_id uuid NOT NULL,
    import_batch_id uuid NOT NULL,
    row_number integer NOT NULL,
    status character varying NOT NULL,
    payload text,
    error_codes jsonb DEFAULT '{}'::jsonb NOT NULL,
    created_at timestamp(6) without time zone NOT NULL,
    updated_at timestamp(6) without time zone NOT NULL,
    CONSTRAINT chk_import_rows_row_number_positive CHECK ((row_number > 0)),
    CONSTRAINT chk_import_rows_status CHECK ((((status)::text = 'ready'::text) OR ((status)::text = 'rejected'::text) OR ((status)::text = 'created'::text) OR ((status)::text = 'updated'::text) OR ((status)::text = 'restored'::text) OR ((status)::text = 'skipped'::text) OR ((status)::text = 'failed'::text)))
);


--
-- Name: invitations; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.invitations (
    id uuid DEFAULT uuidv7() NOT NULL,
    organization_id uuid NOT NULL,
    email character varying NOT NULL,
    full_name character varying NOT NULL,
    role_id uuid NOT NULL,
    scope_level character varying NOT NULL,
    company_id uuid,
    branch_id uuid,
    invited_by_type character varying NOT NULL,
    invited_by_id uuid NOT NULL,
    token_digest character varying NOT NULL,
    expires_at timestamp(6) without time zone NOT NULL,
    accepted_at timestamp(6) without time zone,
    accepted_user_id uuid,
    revoked_at timestamp(6) without time zone,
    privacy_notice_version character varying,
    privacy_accepted_at timestamp(6) without time zone,
    created_at timestamp(6) without time zone NOT NULL,
    updated_at timestamp(6) without time zone NOT NULL,
    CONSTRAINT chk_invitations_invited_by CHECK ((((invited_by_type)::text = 'user'::text) OR ((invited_by_type)::text = 'platform_staff'::text))),
    CONSTRAINT chk_invitations_scope CHECK (((((scope_level)::text = 'organization'::text) AND (company_id IS NULL) AND (branch_id IS NULL)) OR (((scope_level)::text = 'company'::text) AND (company_id IS NOT NULL) AND (branch_id IS NULL)) OR (((scope_level)::text = 'branch'::text) AND (company_id IS NOT NULL) AND (branch_id IS NOT NULL)))),
    CONSTRAINT chk_invitations_single_outcome CHECK (((accepted_at IS NULL) OR (revoked_at IS NULL)))
);


--
-- Name: memberships; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.memberships (
    id uuid DEFAULT uuidv7() NOT NULL,
    organization_id uuid NOT NULL,
    user_id uuid NOT NULL,
    role_id uuid NOT NULL,
    scope_level character varying NOT NULL,
    company_id uuid,
    branch_id uuid,
    created_at timestamp(6) without time zone NOT NULL,
    updated_at timestamp(6) without time zone NOT NULL,
    CONSTRAINT chk_memberships_scope CHECK (((((scope_level)::text = 'organization'::text) AND (company_id IS NULL) AND (branch_id IS NULL)) OR (((scope_level)::text = 'company'::text) AND (company_id IS NOT NULL) AND (branch_id IS NULL)) OR (((scope_level)::text = 'branch'::text) AND (company_id IS NOT NULL) AND (branch_id IS NOT NULL))))
);


--
-- Name: notification_templates; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.notification_templates (
    id uuid DEFAULT uuidv7() NOT NULL,
    organization_id uuid NOT NULL,
    company_id uuid NOT NULL,
    key character varying NOT NULL,
    channel character varying NOT NULL,
    content jsonb DEFAULT '{}'::jsonb NOT NULL,
    created_at timestamp(6) without time zone NOT NULL,
    updated_at timestamp(6) without time zone NOT NULL,
    CONSTRAINT chk_notification_templates_channel CHECK ((((channel)::text = 'email'::text) OR ((channel)::text = 'whatsapp'::text))),
    CONSTRAINT chk_notification_templates_key_present CHECK ((length(btrim((key)::text)) > 0))
);


--
-- Name: organizations; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.organizations (
    id uuid DEFAULT uuidv7() NOT NULL,
    name character varying NOT NULL,
    legal_name character varying,
    country_code character varying(2) DEFAULT 'NI'::character varying NOT NULL,
    status character varying DEFAULT 'active'::character varying NOT NULL,
    created_at timestamp(6) without time zone NOT NULL,
    updated_at timestamp(6) without time zone NOT NULL,
    baseline_no_show_percent smallint,
    CONSTRAINT chk_organizations_baseline_no_show_percent CHECK (((baseline_no_show_percent IS NULL) OR ((baseline_no_show_percent >= 0) AND (baseline_no_show_percent <= 100)))),
    CONSTRAINT chk_organizations_country_code CHECK (((country_code)::text ~ '^[A-Z]{2}$'::text)),
    CONSTRAINT chk_organizations_status CHECK ((((status)::text = 'active'::text) OR ((status)::text = 'suspended'::text)))
);


--
-- Name: outbox_events; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.outbox_events (
    id uuid DEFAULT uuidv7() NOT NULL,
    organization_id uuid NOT NULL,
    name character varying NOT NULL,
    payload jsonb DEFAULT '{}'::jsonb NOT NULL,
    metadata jsonb DEFAULT '{}'::jsonb NOT NULL,
    occurred_at timestamp(6) without time zone NOT NULL,
    published_at timestamp(6) without time zone,
    attempts integer DEFAULT 0 NOT NULL,
    last_error text,
    created_at timestamp(6) without time zone NOT NULL,
    updated_at timestamp(6) without time zone NOT NULL,
    CONSTRAINT chk_outbox_events_name_format CHECK (((name)::text ~ '^[a-z][a-z0-9_]*\.[a-z][a-z0-9_]*\.v[0-9]+$'::text))
);


--
-- Name: password_resets; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.password_resets (
    id uuid DEFAULT uuidv7() NOT NULL,
    user_id uuid NOT NULL,
    token_digest character varying NOT NULL,
    expires_at timestamp(6) without time zone NOT NULL,
    used_at timestamp(6) without time zone,
    created_at timestamp(6) without time zone NOT NULL,
    updated_at timestamp(6) without time zone NOT NULL
);


--
-- Name: pending_sign_ins; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.pending_sign_ins (
    id uuid DEFAULT uuidv7() NOT NULL,
    user_id uuid NOT NULL,
    token_digest character varying NOT NULL,
    ip inet,
    user_agent character varying,
    expires_at timestamp(6) without time zone NOT NULL,
    consumed_at timestamp(6) without time zone,
    created_at timestamp(6) without time zone NOT NULL,
    updated_at timestamp(6) without time zone NOT NULL
);


--
-- Name: permissions; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.permissions (
    key character varying NOT NULL,
    module_key character varying NOT NULL,
    description character varying NOT NULL,
    created_at timestamp(6) without time zone NOT NULL,
    updated_at timestamp(6) without time zone NOT NULL,
    CONSTRAINT chk_permissions_key_format CHECK (((key)::text ~ '^[a-z][a-z0-9_]*\.[a-z][a-z0-9_]*\.[a-z][a-z0-9_]*$'::text)),
    CONSTRAINT chk_permissions_module_prefix CHECK ((split_part((key)::text, '.'::text, 1) = (module_key)::text))
);


--
-- Name: platform_access_grants; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.platform_access_grants (
    id uuid DEFAULT uuidv7() NOT NULL,
    staff_id uuid NOT NULL,
    organization_id uuid NOT NULL,
    reason character varying NOT NULL,
    expires_at timestamp(6) without time zone NOT NULL,
    revoked_at timestamp(6) without time zone,
    created_at timestamp(6) without time zone NOT NULL,
    CONSTRAINT chk_platform_access_grants_reason CHECK ((char_length(btrim((reason)::text)) >= 20))
);


--
-- Name: platform_audit_events; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.platform_audit_events (
    id uuid DEFAULT uuidv7() NOT NULL,
    staff_id uuid,
    organization_id uuid,
    grant_id uuid,
    action character varying NOT NULL,
    metadata jsonb DEFAULT '{}'::jsonb NOT NULL,
    ip inet,
    user_agent character varying,
    request_id character varying,
    created_at timestamp(6) without time zone NOT NULL
);


--
-- Name: platform_backup_codes; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.platform_backup_codes (
    id uuid DEFAULT uuidv7() NOT NULL,
    staff_id uuid NOT NULL,
    code_digest character varying NOT NULL,
    used_at timestamp(6) without time zone,
    created_at timestamp(6) without time zone NOT NULL,
    updated_at timestamp(6) without time zone NOT NULL
);


--
-- Name: platform_sessions; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.platform_sessions (
    id uuid DEFAULT uuidv7() NOT NULL,
    staff_id uuid NOT NULL,
    token_digest character varying NOT NULL,
    mfa_verified_at timestamp(6) without time zone,
    ip inet,
    user_agent character varying,
    last_seen_at timestamp(6) without time zone NOT NULL,
    expires_at timestamp(6) without time zone NOT NULL,
    revoked_at timestamp(6) without time zone,
    created_at timestamp(6) without time zone NOT NULL,
    updated_at timestamp(6) without time zone NOT NULL
);


--
-- Name: platform_staff; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.platform_staff (
    id uuid DEFAULT uuidv7() NOT NULL,
    email public.citext NOT NULL,
    full_name character varying NOT NULL,
    password_digest character varying NOT NULL,
    totp_secret text,
    totp_enabled_at timestamp(6) without time zone,
    totp_last_step bigint,
    active boolean DEFAULT true NOT NULL,
    created_at timestamp(6) without time zone NOT NULL,
    updated_at timestamp(6) without time zone NOT NULL
);


--
-- Name: platform_support_sessions; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.platform_support_sessions (
    id uuid DEFAULT uuidv7() NOT NULL,
    grant_id uuid NOT NULL,
    platform_session_id uuid NOT NULL,
    code_digest character varying NOT NULL,
    code_expires_at timestamp(6) without time zone NOT NULL,
    redeemed_at timestamp(6) without time zone,
    token_digest character varying,
    revoked_at timestamp(6) without time zone,
    created_at timestamp(6) without time zone NOT NULL,
    CONSTRAINT chk_platform_support_sessions_redeemed CHECK (((redeemed_at IS NULL) = (token_digest IS NULL)))
);


--
-- Name: processed_events; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.processed_events (
    id uuid DEFAULT uuidv7() NOT NULL,
    organization_id uuid NOT NULL,
    event_id uuid NOT NULL,
    subscriber character varying NOT NULL,
    processed_at timestamp(6) without time zone DEFAULT now() NOT NULL,
    created_at timestamp(6) without time zone NOT NULL,
    updated_at timestamp(6) without time zone NOT NULL
);


--
-- Name: professional_branch_assignments; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.professional_branch_assignments (
    id uuid DEFAULT uuidv7() NOT NULL,
    organization_id uuid NOT NULL,
    company_id uuid NOT NULL,
    professional_id uuid NOT NULL,
    branch_id uuid NOT NULL,
    created_at timestamp(6) without time zone NOT NULL,
    updated_at timestamp(6) without time zone NOT NULL
);


--
-- Name: professional_services; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.professional_services (
    id uuid DEFAULT uuidv7() NOT NULL,
    organization_id uuid NOT NULL,
    company_id uuid NOT NULL,
    professional_id uuid NOT NULL,
    service_id uuid NOT NULL,
    created_at timestamp(6) without time zone NOT NULL,
    updated_at timestamp(6) without time zone NOT NULL
);


--
-- Name: professionals; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.professionals (
    id uuid DEFAULT uuidv7() NOT NULL,
    organization_id uuid NOT NULL,
    company_id uuid NOT NULL,
    user_id uuid,
    display_name character varying NOT NULL,
    active boolean DEFAULT true NOT NULL,
    archived_at timestamp(6) without time zone,
    created_at timestamp(6) without time zone NOT NULL,
    updated_at timestamp(6) without time zone NOT NULL,
    phone_e164 character varying,
    email character varying,
    CONSTRAINT chk_professionals_name_present CHECK ((length(btrim((display_name)::text)) > 0))
);


--
-- Name: public_tokens; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.public_tokens (
    id uuid DEFAULT uuidv7() NOT NULL,
    organization_id uuid NOT NULL,
    company_id uuid NOT NULL,
    appointment_id uuid NOT NULL,
    token_digest character varying NOT NULL,
    purpose character varying NOT NULL,
    origin character varying NOT NULL,
    expires_at timestamp(6) without time zone NOT NULL,
    used_at timestamp(6) without time zone,
    revoked_at timestamp(6) without time zone,
    created_at timestamp(6) without time zone NOT NULL,
    updated_at timestamp(6) without time zone NOT NULL,
    CONSTRAINT chk_public_tokens_origin CHECK ((((origin)::text = 'message'::text) OR ((origin)::text = 'booking'::text))),
    CONSTRAINT chk_public_tokens_purpose CHECK (((purpose)::text = 'manage_appointment'::text)),
    CONSTRAINT chk_public_tokens_token_digest_length CHECK ((length((token_digest)::text) = 64))
);


--
-- Name: reminder_dispatches; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.reminder_dispatches (
    id uuid DEFAULT uuidv7() NOT NULL,
    organization_id uuid NOT NULL,
    company_id uuid NOT NULL,
    appointment_id uuid NOT NULL,
    kind character varying NOT NULL,
    idempotency_key character varying NOT NULL,
    email_given boolean DEFAULT false NOT NULL,
    created_at timestamp(6) without time zone NOT NULL,
    updated_at timestamp(6) without time zone NOT NULL,
    CONSTRAINT chk_reminder_dispatches_idempotency_key_length CHECK (((length((idempotency_key)::text) >= 1) AND (length((idempotency_key)::text) <= 200))),
    CONSTRAINT chk_reminder_dispatches_kind_length CHECK (((length((kind)::text) >= 1) AND (length((kind)::text) <= 40)))
);


--
-- Name: resources; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.resources (
    id uuid DEFAULT uuidv7() NOT NULL,
    organization_id uuid NOT NULL,
    company_id uuid NOT NULL,
    branch_id uuid NOT NULL,
    name character varying NOT NULL,
    kind character varying NOT NULL,
    active boolean DEFAULT true NOT NULL,
    archived_at timestamp(6) without time zone,
    created_at timestamp(6) without time zone NOT NULL,
    updated_at timestamp(6) without time zone NOT NULL,
    CONSTRAINT chk_resources_kind CHECK ((((kind)::text = 'chair'::text) OR ((kind)::text = 'room'::text) OR ((kind)::text = 'equipment'::text))),
    CONSTRAINT chk_resources_name_present CHECK ((length(btrim((name)::text)) > 0))
);


--
-- Name: role_permissions; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.role_permissions (
    role_id uuid NOT NULL,
    permission_key character varying NOT NULL,
    created_at timestamp(6) without time zone NOT NULL,
    updated_at timestamp(6) without time zone NOT NULL
);


--
-- Name: roles; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.roles (
    id uuid DEFAULT uuidv7() NOT NULL,
    key character varying NOT NULL,
    scope_level character varying NOT NULL,
    system boolean DEFAULT true NOT NULL,
    created_at timestamp(6) without time zone NOT NULL,
    updated_at timestamp(6) without time zone NOT NULL,
    CONSTRAINT chk_roles_scope_level CHECK ((((scope_level)::text = 'organization'::text) OR ((scope_level)::text = 'company'::text) OR ((scope_level)::text = 'branch'::text)))
);


--
-- Name: schema_migrations; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.schema_migrations (
    version character varying NOT NULL
);


--
-- Name: service_resource_requirements; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.service_resource_requirements (
    id uuid DEFAULT uuidv7() NOT NULL,
    organization_id uuid NOT NULL,
    company_id uuid NOT NULL,
    service_id uuid NOT NULL,
    kind character varying NOT NULL,
    created_at timestamp(6) without time zone NOT NULL,
    updated_at timestamp(6) without time zone NOT NULL,
    CONSTRAINT chk_srr_kind CHECK ((((kind)::text = 'chair'::text) OR ((kind)::text = 'room'::text) OR ((kind)::text = 'equipment'::text)))
);


--
-- Name: services; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.services (
    id uuid DEFAULT uuidv7() NOT NULL,
    organization_id uuid NOT NULL,
    company_id uuid NOT NULL,
    name character varying NOT NULL,
    duration_minutes integer NOT NULL,
    buffer_before_minutes integer DEFAULT 0 NOT NULL,
    buffer_after_minutes integer DEFAULT 0 NOT NULL,
    price_minor bigint NOT NULL,
    currency character varying NOT NULL,
    active boolean DEFAULT true NOT NULL,
    "position" integer DEFAULT 0 NOT NULL,
    archived_at timestamp(6) without time zone,
    created_at timestamp(6) without time zone NOT NULL,
    updated_at timestamp(6) without time zone NOT NULL,
    category character varying(60),
    CONSTRAINT chk_services_buffer_after CHECK ((buffer_after_minutes >= 0)),
    CONSTRAINT chk_services_buffer_before CHECK ((buffer_before_minutes >= 0)),
    CONSTRAINT chk_services_category_present CHECK (((category IS NULL) OR (length(btrim((category)::text)) > 0))),
    CONSTRAINT chk_services_currency CHECK ((((currency)::text = 'NIO'::text) OR ((currency)::text = 'USD'::text))),
    CONSTRAINT chk_services_duration_positive CHECK ((duration_minutes > 0)),
    CONSTRAINT chk_services_name_present CHECK ((length(btrim((name)::text)) > 0)),
    CONSTRAINT chk_services_price_non_negative CHECK ((price_minor >= 0))
);


--
-- Name: sessions; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.sessions (
    id uuid DEFAULT uuidv7() NOT NULL,
    user_id uuid NOT NULL,
    token_digest character varying NOT NULL,
    ip inet,
    user_agent character varying,
    last_seen_at timestamp(6) without time zone NOT NULL,
    expires_at timestamp(6) without time zone NOT NULL,
    revoked_at timestamp(6) without time zone,
    created_at timestamp(6) without time zone NOT NULL,
    updated_at timestamp(6) without time zone NOT NULL
);


--
-- Name: sign_in_lockouts; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.sign_in_lockouts (
    email_digest character varying NOT NULL,
    failures integer DEFAULT 0 NOT NULL,
    locked_until timestamp(6) without time zone,
    last_failure_at timestamp(6) without time zone,
    grace_until timestamp(6) without time zone,
    created_at timestamp(6) without time zone NOT NULL,
    updated_at timestamp(6) without time zone NOT NULL
);


--
-- Name: team_activity_days; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.team_activity_days (
    id uuid DEFAULT uuidv7() NOT NULL,
    organization_id uuid NOT NULL,
    day date NOT NULL,
    people_count integer,
    CONSTRAINT chk_team_activity_days_people_count CHECK ((people_count >= 0))
);


--
-- Name: team_activity_marks; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.team_activity_marks (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    organization_id uuid NOT NULL,
    user_id uuid NOT NULL,
    day date NOT NULL
);


--
-- Name: time_offs; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.time_offs (
    id uuid DEFAULT uuidv7() NOT NULL,
    organization_id uuid NOT NULL,
    company_id uuid NOT NULL,
    owner_type character varying NOT NULL,
    professional_id uuid,
    resource_id uuid,
    starts_at timestamp(6) without time zone NOT NULL,
    ends_at timestamp(6) without time zone NOT NULL,
    reason character varying,
    created_at timestamp(6) without time zone NOT NULL,
    updated_at timestamp(6) without time zone NOT NULL,
    CONSTRAINT chk_time_offs_owner CHECK (((((owner_type)::text = 'professional'::text) AND (professional_id IS NOT NULL) AND (resource_id IS NULL)) OR (((owner_type)::text = 'resource'::text) AND (professional_id IS NULL) AND (resource_id IS NOT NULL)))),
    CONSTRAINT chk_time_offs_range CHECK ((starts_at < ends_at)),
    CONSTRAINT chk_time_offs_reason CHECK (((reason IS NULL) OR (char_length((reason)::text) <= 200)))
);


--
-- Name: user_backup_codes; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.user_backup_codes (
    id uuid DEFAULT uuidv7() NOT NULL,
    user_id uuid NOT NULL,
    code_digest character varying NOT NULL,
    used_at timestamp(6) without time zone,
    created_at timestamp(6) without time zone NOT NULL,
    updated_at timestamp(6) without time zone NOT NULL
);


--
-- Name: user_totp_credentials; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.user_totp_credentials (
    user_id uuid NOT NULL,
    secret character varying NOT NULL,
    enabled_at timestamp(6) without time zone,
    last_step bigint,
    created_at timestamp(6) without time zone NOT NULL,
    updated_at timestamp(6) without time zone NOT NULL
);


--
-- Name: users; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.users (
    id uuid DEFAULT uuidv7() NOT NULL,
    email public.citext NOT NULL,
    password_digest character varying NOT NULL,
    full_name character varying NOT NULL,
    created_at timestamp(6) without time zone NOT NULL,
    updated_at timestamp(6) without time zone NOT NULL
);


--
-- Name: weekly_schedules; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.weekly_schedules (
    id uuid DEFAULT uuidv7() NOT NULL,
    organization_id uuid NOT NULL,
    company_id uuid NOT NULL,
    branch_id uuid NOT NULL,
    owner_type character varying NOT NULL,
    professional_id uuid,
    resource_id uuid,
    weekday smallint NOT NULL,
    starts_at_local time without time zone NOT NULL,
    ends_at_local time without time zone NOT NULL,
    created_at timestamp(6) without time zone NOT NULL,
    updated_at timestamp(6) without time zone NOT NULL,
    CONSTRAINT chk_ws_minute_precision CHECK (((date_trunc('minute'::text, (starts_at_local)::interval) = (starts_at_local)::interval) AND (date_trunc('minute'::text, (ends_at_local)::interval) = (ends_at_local)::interval))),
    CONSTRAINT chk_ws_owner CHECK (((((owner_type)::text = 'branch'::text) AND (professional_id IS NULL) AND (resource_id IS NULL)) OR (((owner_type)::text = 'professional'::text) AND (professional_id IS NOT NULL) AND (resource_id IS NULL)) OR (((owner_type)::text = 'resource'::text) AND (professional_id IS NULL) AND (resource_id IS NOT NULL)))),
    CONSTRAINT chk_ws_owner_type CHECK ((((owner_type)::text = 'branch'::text) OR ((owner_type)::text = 'professional'::text) OR ((owner_type)::text = 'resource'::text))),
    CONSTRAINT chk_ws_range CHECK ((starts_at_local < ends_at_local)),
    CONSTRAINT chk_ws_weekday CHECK (((weekday >= 0) AND (weekday <= 6)))
);


--
-- Name: whatsapp_inbound_events; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.whatsapp_inbound_events (
    id uuid DEFAULT uuidv7() NOT NULL,
    event_key character varying NOT NULL,
    kind character varying NOT NULL,
    payload text,
    received_at timestamp(6) without time zone NOT NULL,
    processed_at timestamp(6) without time zone,
    CONSTRAINT chk_whatsapp_inbound_events_event_key CHECK (((length((event_key)::text) >= 1) AND (length((event_key)::text) <= 300))),
    CONSTRAINT chk_whatsapp_inbound_events_kind CHECK ((((kind)::text = 'message'::text) OR ((kind)::text = 'status'::text)))
);


--
-- Name: whatsapp_message_routes; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.whatsapp_message_routes (
    id uuid DEFAULT uuidv7() NOT NULL,
    provider_message_id character varying NOT NULL,
    organization_id uuid NOT NULL,
    company_id uuid NOT NULL,
    delivery_id uuid NOT NULL,
    recipient_digest character varying NOT NULL,
    sent_at timestamp(6) without time zone NOT NULL,
    CONSTRAINT chk_whatsapp_message_routes_provider_message_id CHECK (((length((provider_message_id)::text) >= 1) AND (length((provider_message_id)::text) <= 255))),
    CONSTRAINT chk_whatsapp_message_routes_recipient_digest CHECK ((length((recipient_digest)::text) = 64))
);


--
-- Name: active_storage_attachments active_storage_attachments_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.active_storage_attachments
    ADD CONSTRAINT active_storage_attachments_pkey PRIMARY KEY (id);


--
-- Name: active_storage_blobs active_storage_blobs_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.active_storage_blobs
    ADD CONSTRAINT active_storage_blobs_pkey PRIMARY KEY (id);


--
-- Name: active_storage_variant_records active_storage_variant_records_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.active_storage_variant_records
    ADD CONSTRAINT active_storage_variant_records_pkey PRIMARY KEY (id);


--
-- Name: api_keys api_keys_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.api_keys
    ADD CONSTRAINT api_keys_pkey PRIMARY KEY (id);


--
-- Name: appointment_services appointment_services_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.appointment_services
    ADD CONSTRAINT appointment_services_pkey PRIMARY KEY (id);


--
-- Name: appointments appointments_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.appointments
    ADD CONSTRAINT appointments_pkey PRIMARY KEY (id);


--
-- Name: ar_internal_metadata ar_internal_metadata_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ar_internal_metadata
    ADD CONSTRAINT ar_internal_metadata_pkey PRIMARY KEY (key);


--
-- Name: audit_events audit_events_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.audit_events
    ADD CONSTRAINT audit_events_pkey PRIMARY KEY (id);


--
-- Name: auth_audit_events auth_audit_events_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.auth_audit_events
    ADD CONSTRAINT auth_audit_events_pkey PRIMARY KEY (id);


--
-- Name: branch_module_settings branch_module_settings_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.branch_module_settings
    ADD CONSTRAINT branch_module_settings_pkey PRIMARY KEY (id);


--
-- Name: branch_service_overrides branch_service_overrides_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.branch_service_overrides
    ADD CONSTRAINT branch_service_overrides_pkey PRIMARY KEY (id);


--
-- Name: branches branches_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.branches
    ADD CONSTRAINT branches_pkey PRIMARY KEY (id);


--
-- Name: companies companies_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.companies
    ADD CONSTRAINT companies_pkey PRIMARY KEY (id);


--
-- Name: company_modules company_modules_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.company_modules
    ADD CONSTRAINT company_modules_pkey PRIMARY KEY (id);


--
-- Name: consents consents_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.consents
    ADD CONSTRAINT consents_pkey PRIMARY KEY (id);


--
-- Name: customers customers_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.customers
    ADD CONSTRAINT customers_pkey PRIMARY KEY (id);


--
-- Name: deliveries deliveries_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.deliveries
    ADD CONSTRAINT deliveries_pkey PRIMARY KEY (id);


--
-- Name: weekly_schedules ex_ws_branch; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.weekly_schedules
    ADD CONSTRAINT ex_ws_branch EXCLUDE USING gist (branch_id WITH =, weekday WITH =, int4range((((EXTRACT(hour FROM starts_at_local) * (60)::numeric) + EXTRACT(minute FROM starts_at_local)))::integer, (((EXTRACT(hour FROM ends_at_local) * (60)::numeric) + EXTRACT(minute FROM ends_at_local)))::integer, '[)'::text) WITH &&) WHERE (((owner_type)::text = 'branch'::text));


--
-- Name: weekly_schedules ex_ws_professional; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.weekly_schedules
    ADD CONSTRAINT ex_ws_professional EXCLUDE USING gist (professional_id WITH =, weekday WITH =, int4range((((EXTRACT(hour FROM starts_at_local) * (60)::numeric) + EXTRACT(minute FROM starts_at_local)))::integer, (((EXTRACT(hour FROM ends_at_local) * (60)::numeric) + EXTRACT(minute FROM ends_at_local)))::integer, '[)'::text) WITH &&) WHERE ((professional_id IS NOT NULL));


--
-- Name: weekly_schedules ex_ws_resource; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.weekly_schedules
    ADD CONSTRAINT ex_ws_resource EXCLUDE USING gist (resource_id WITH =, weekday WITH =, int4range((((EXTRACT(hour FROM starts_at_local) * (60)::numeric) + EXTRACT(minute FROM starts_at_local)))::integer, (((EXTRACT(hour FROM ends_at_local) * (60)::numeric) + EXTRACT(minute FROM ends_at_local)))::integer, '[)'::text) WITH &&) WHERE ((resource_id IS NOT NULL));


--
-- Name: flipper_features flipper_features_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.flipper_features
    ADD CONSTRAINT flipper_features_pkey PRIMARY KEY (id);


--
-- Name: flipper_gates flipper_gates_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.flipper_gates
    ADD CONSTRAINT flipper_gates_pkey PRIMARY KEY (id);


--
-- Name: idempotency_keys idempotency_keys_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.idempotency_keys
    ADD CONSTRAINT idempotency_keys_pkey PRIMARY KEY (id);


--
-- Name: import_batches import_batches_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.import_batches
    ADD CONSTRAINT import_batches_pkey PRIMARY KEY (id);


--
-- Name: import_rows import_rows_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.import_rows
    ADD CONSTRAINT import_rows_pkey PRIMARY KEY (id);


--
-- Name: invitations invitations_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.invitations
    ADD CONSTRAINT invitations_pkey PRIMARY KEY (id);


--
-- Name: memberships memberships_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.memberships
    ADD CONSTRAINT memberships_pkey PRIMARY KEY (id);


--
-- Name: appointments no_overlap_professional; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.appointments
    ADD CONSTRAINT no_overlap_professional EXCLUDE USING gist (professional_id WITH =, tsrange(blocks_from, blocks_to, '[)'::text) WITH &&) WHERE ((((status)::text <> 'cancelled'::text) AND ((status)::text <> 'rescheduled'::text)));


--
-- Name: appointments no_overlap_resource; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.appointments
    ADD CONSTRAINT no_overlap_resource EXCLUDE USING gist (resource_id WITH =, tsrange(blocks_from, blocks_to, '[)'::text) WITH &&) WHERE (((resource_id IS NOT NULL) AND ((status)::text <> 'cancelled'::text) AND ((status)::text <> 'rescheduled'::text)));


--
-- Name: notification_templates notification_templates_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.notification_templates
    ADD CONSTRAINT notification_templates_pkey PRIMARY KEY (id);


--
-- Name: organizations organizations_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.organizations
    ADD CONSTRAINT organizations_pkey PRIMARY KEY (id);


--
-- Name: outbox_events outbox_events_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.outbox_events
    ADD CONSTRAINT outbox_events_pkey PRIMARY KEY (id);


--
-- Name: password_resets password_resets_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.password_resets
    ADD CONSTRAINT password_resets_pkey PRIMARY KEY (id);


--
-- Name: pending_sign_ins pending_sign_ins_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.pending_sign_ins
    ADD CONSTRAINT pending_sign_ins_pkey PRIMARY KEY (id);


--
-- Name: permissions permissions_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.permissions
    ADD CONSTRAINT permissions_pkey PRIMARY KEY (key);


--
-- Name: platform_access_grants platform_access_grants_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.platform_access_grants
    ADD CONSTRAINT platform_access_grants_pkey PRIMARY KEY (id);


--
-- Name: platform_audit_events platform_audit_events_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.platform_audit_events
    ADD CONSTRAINT platform_audit_events_pkey PRIMARY KEY (id);


--
-- Name: platform_backup_codes platform_backup_codes_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.platform_backup_codes
    ADD CONSTRAINT platform_backup_codes_pkey PRIMARY KEY (id);


--
-- Name: platform_sessions platform_sessions_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.platform_sessions
    ADD CONSTRAINT platform_sessions_pkey PRIMARY KEY (id);


--
-- Name: platform_staff platform_staff_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.platform_staff
    ADD CONSTRAINT platform_staff_pkey PRIMARY KEY (id);


--
-- Name: platform_support_sessions platform_support_sessions_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.platform_support_sessions
    ADD CONSTRAINT platform_support_sessions_pkey PRIMARY KEY (id);


--
-- Name: processed_events processed_events_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.processed_events
    ADD CONSTRAINT processed_events_pkey PRIMARY KEY (id);


--
-- Name: professional_branch_assignments professional_branch_assignments_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.professional_branch_assignments
    ADD CONSTRAINT professional_branch_assignments_pkey PRIMARY KEY (id);


--
-- Name: professional_services professional_services_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.professional_services
    ADD CONSTRAINT professional_services_pkey PRIMARY KEY (id);


--
-- Name: professionals professionals_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.professionals
    ADD CONSTRAINT professionals_pkey PRIMARY KEY (id);


--
-- Name: public_tokens public_tokens_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.public_tokens
    ADD CONSTRAINT public_tokens_pkey PRIMARY KEY (id);


--
-- Name: reminder_dispatches reminder_dispatches_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.reminder_dispatches
    ADD CONSTRAINT reminder_dispatches_pkey PRIMARY KEY (id);


--
-- Name: resources resources_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.resources
    ADD CONSTRAINT resources_pkey PRIMARY KEY (id);


--
-- Name: role_permissions role_permissions_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.role_permissions
    ADD CONSTRAINT role_permissions_pkey PRIMARY KEY (role_id, permission_key);


--
-- Name: roles roles_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.roles
    ADD CONSTRAINT roles_pkey PRIMARY KEY (id);


--
-- Name: schema_migrations schema_migrations_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.schema_migrations
    ADD CONSTRAINT schema_migrations_pkey PRIMARY KEY (version);


--
-- Name: service_resource_requirements service_resource_requirements_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.service_resource_requirements
    ADD CONSTRAINT service_resource_requirements_pkey PRIMARY KEY (id);


--
-- Name: services services_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.services
    ADD CONSTRAINT services_pkey PRIMARY KEY (id);


--
-- Name: sessions sessions_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.sessions
    ADD CONSTRAINT sessions_pkey PRIMARY KEY (id);


--
-- Name: sign_in_lockouts sign_in_lockouts_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.sign_in_lockouts
    ADD CONSTRAINT sign_in_lockouts_pkey PRIMARY KEY (email_digest);


--
-- Name: team_activity_days team_activity_days_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.team_activity_days
    ADD CONSTRAINT team_activity_days_pkey PRIMARY KEY (id);


--
-- Name: team_activity_marks team_activity_marks_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.team_activity_marks
    ADD CONSTRAINT team_activity_marks_pkey PRIMARY KEY (id);


--
-- Name: time_offs time_offs_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.time_offs
    ADD CONSTRAINT time_offs_pkey PRIMARY KEY (id);


--
-- Name: api_keys uq_api_keys_organization_id_id; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.api_keys
    ADD CONSTRAINT uq_api_keys_organization_id_id UNIQUE (organization_id, id);


--
-- Name: appointment_services uq_appointment_services_organization_id_id; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.appointment_services
    ADD CONSTRAINT uq_appointment_services_organization_id_id UNIQUE (organization_id, id);


--
-- Name: appointments uq_appointments_org_company_id; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.appointments
    ADD CONSTRAINT uq_appointments_org_company_id UNIQUE (organization_id, company_id, id);


--
-- Name: appointments uq_appointments_organization_id_id; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.appointments
    ADD CONSTRAINT uq_appointments_organization_id_id UNIQUE (organization_id, id);


--
-- Name: audit_events uq_audit_events_organization_id_id; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.audit_events
    ADD CONSTRAINT uq_audit_events_organization_id_id UNIQUE (organization_id, id);


--
-- Name: branch_module_settings uq_branch_module_settings_branch_module; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.branch_module_settings
    ADD CONSTRAINT uq_branch_module_settings_branch_module UNIQUE (organization_id, branch_id, module_key);


--
-- Name: branch_module_settings uq_branch_module_settings_organization_id_id; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.branch_module_settings
    ADD CONSTRAINT uq_branch_module_settings_organization_id_id UNIQUE (organization_id, id);


--
-- Name: branch_service_overrides uq_branch_service_overrides_organization_id_id; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.branch_service_overrides
    ADD CONSTRAINT uq_branch_service_overrides_organization_id_id UNIQUE (organization_id, id);


--
-- Name: branches uq_branches_organization_id_id; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.branches
    ADD CONSTRAINT uq_branches_organization_id_id UNIQUE (organization_id, id);


--
-- Name: companies uq_companies_organization_id_id; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.companies
    ADD CONSTRAINT uq_companies_organization_id_id UNIQUE (organization_id, id);


--
-- Name: company_modules uq_company_modules_company_module; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.company_modules
    ADD CONSTRAINT uq_company_modules_company_module UNIQUE (organization_id, company_id, module_key);


--
-- Name: company_modules uq_company_modules_organization_id_id; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.company_modules
    ADD CONSTRAINT uq_company_modules_organization_id_id UNIQUE (organization_id, id);


--
-- Name: consents uq_consents_organization_id_id; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.consents
    ADD CONSTRAINT uq_consents_organization_id_id UNIQUE (organization_id, id);


--
-- Name: customers uq_customers_organization_id_id; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.customers
    ADD CONSTRAINT uq_customers_organization_id_id UNIQUE (organization_id, id);


--
-- Name: deliveries uq_deliveries_organization_id_id; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.deliveries
    ADD CONSTRAINT uq_deliveries_organization_id_id UNIQUE (organization_id, id);


--
-- Name: idempotency_keys uq_idempotency_keys_organization_id_id; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.idempotency_keys
    ADD CONSTRAINT uq_idempotency_keys_organization_id_id UNIQUE (organization_id, id);


--
-- Name: import_batches uq_import_batches_organization_id_id; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.import_batches
    ADD CONSTRAINT uq_import_batches_organization_id_id UNIQUE (organization_id, id);


--
-- Name: import_rows uq_import_rows_organization_id_id; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.import_rows
    ADD CONSTRAINT uq_import_rows_organization_id_id UNIQUE (organization_id, id);


--
-- Name: invitations uq_invitations_organization_id_id; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.invitations
    ADD CONSTRAINT uq_invitations_organization_id_id UNIQUE (organization_id, id);


--
-- Name: memberships uq_memberships_organization_id_id; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.memberships
    ADD CONSTRAINT uq_memberships_organization_id_id UNIQUE (organization_id, id);


--
-- Name: notification_templates uq_notification_templates_organization_id_id; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.notification_templates
    ADD CONSTRAINT uq_notification_templates_organization_id_id UNIQUE (organization_id, id);


--
-- Name: outbox_events uq_outbox_events_organization_id_id; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.outbox_events
    ADD CONSTRAINT uq_outbox_events_organization_id_id UNIQUE (organization_id, id);


--
-- Name: processed_events uq_processed_events_organization_id_id; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.processed_events
    ADD CONSTRAINT uq_processed_events_organization_id_id UNIQUE (organization_id, id);


--
-- Name: professional_branch_assignments uq_professional_branch_assignments_organization_id_id; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.professional_branch_assignments
    ADD CONSTRAINT uq_professional_branch_assignments_organization_id_id UNIQUE (organization_id, id);


--
-- Name: professional_services uq_professional_services_organization_id_id; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.professional_services
    ADD CONSTRAINT uq_professional_services_organization_id_id UNIQUE (organization_id, id);


--
-- Name: professionals uq_professionals_organization_id_id; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.professionals
    ADD CONSTRAINT uq_professionals_organization_id_id UNIQUE (organization_id, id);


--
-- Name: public_tokens uq_public_tokens_organization_id_id; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.public_tokens
    ADD CONSTRAINT uq_public_tokens_organization_id_id UNIQUE (organization_id, id);


--
-- Name: reminder_dispatches uq_reminder_dispatches_organization_id_id; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.reminder_dispatches
    ADD CONSTRAINT uq_reminder_dispatches_organization_id_id UNIQUE (organization_id, id);


--
-- Name: resources uq_resources_organization_id_id; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.resources
    ADD CONSTRAINT uq_resources_organization_id_id UNIQUE (organization_id, id);


--
-- Name: service_resource_requirements uq_service_resource_requirements_organization_id_id; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.service_resource_requirements
    ADD CONSTRAINT uq_service_resource_requirements_organization_id_id UNIQUE (organization_id, id);


--
-- Name: services uq_services_organization_id_id; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.services
    ADD CONSTRAINT uq_services_organization_id_id UNIQUE (organization_id, id);


--
-- Name: team_activity_days uq_team_activity_days_organization_id_id; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.team_activity_days
    ADD CONSTRAINT uq_team_activity_days_organization_id_id UNIQUE (organization_id, id);


--
-- Name: team_activity_marks uq_team_activity_marks_organization_id_id; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.team_activity_marks
    ADD CONSTRAINT uq_team_activity_marks_organization_id_id UNIQUE (organization_id, id);


--
-- Name: time_offs uq_time_offs_organization_id_id; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.time_offs
    ADD CONSTRAINT uq_time_offs_organization_id_id UNIQUE (organization_id, id);


--
-- Name: weekly_schedules uq_weekly_schedules_organization_id_id; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.weekly_schedules
    ADD CONSTRAINT uq_weekly_schedules_organization_id_id UNIQUE (organization_id, id);


--
-- Name: user_backup_codes user_backup_codes_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.user_backup_codes
    ADD CONSTRAINT user_backup_codes_pkey PRIMARY KEY (id);


--
-- Name: user_totp_credentials user_totp_credentials_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.user_totp_credentials
    ADD CONSTRAINT user_totp_credentials_pkey PRIMARY KEY (user_id);


--
-- Name: users users_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.users
    ADD CONSTRAINT users_pkey PRIMARY KEY (id);


--
-- Name: weekly_schedules weekly_schedules_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.weekly_schedules
    ADD CONSTRAINT weekly_schedules_pkey PRIMARY KEY (id);


--
-- Name: whatsapp_inbound_events whatsapp_inbound_events_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.whatsapp_inbound_events
    ADD CONSTRAINT whatsapp_inbound_events_pkey PRIMARY KEY (id);


--
-- Name: whatsapp_message_routes whatsapp_message_routes_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.whatsapp_message_routes
    ADD CONSTRAINT whatsapp_message_routes_pkey PRIMARY KEY (id);


--
-- Name: idx_appointment_services_service; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_appointment_services_service ON public.appointment_services USING btree (organization_id, company_id, service_id);


--
-- Name: idx_appointments_branch; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_appointments_branch ON public.appointments USING btree (organization_id, company_id, branch_id);


--
-- Name: idx_appointments_branch_starts; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_appointments_branch_starts ON public.appointments USING btree (organization_id, branch_id, starts_at);


--
-- Name: idx_appointments_customer; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_appointments_customer ON public.appointments USING btree (organization_id, company_id, customer_id);


--
-- Name: idx_appointments_professional; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_appointments_professional ON public.appointments USING btree (organization_id, company_id, professional_id);


--
-- Name: idx_appointments_professional_blocks; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_appointments_professional_blocks ON public.appointments USING btree (organization_id, professional_id, blocks_to) WHERE (((status)::text <> 'cancelled'::text) AND ((status)::text <> 'rescheduled'::text));


--
-- Name: idx_appointments_professional_starts; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_appointments_professional_starts ON public.appointments USING btree (organization_id, professional_id, starts_at);


--
-- Name: idx_appointments_rescheduled_from; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_appointments_rescheduled_from ON public.appointments USING btree (organization_id, company_id, rescheduled_from_id) WHERE (rescheduled_from_id IS NOT NULL);


--
-- Name: idx_appointments_resource; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_appointments_resource ON public.appointments USING btree (organization_id, branch_id, resource_id) WHERE (resource_id IS NOT NULL);


--
-- Name: idx_appointments_resource_blocks; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_appointments_resource_blocks ON public.appointments USING btree (organization_id, resource_id, blocks_to) WHERE ((resource_id IS NOT NULL) AND ((status)::text <> 'cancelled'::text) AND ((status)::text <> 'rescheduled'::text));


--
-- Name: idx_audit_events_created_at; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_audit_events_created_at ON public.audit_events USING btree (organization_id, created_at);


--
-- Name: idx_audit_events_subject; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_audit_events_subject ON public.audit_events USING btree (organization_id, auditable_type, auditable_id);


--
-- Name: idx_auth_audit_events_created_at; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_auth_audit_events_created_at ON public.auth_audit_events USING btree (created_at);


--
-- Name: idx_auth_audit_events_user; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_auth_audit_events_user ON public.auth_audit_events USING btree (user_id, created_at);


--
-- Name: idx_bso_service; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_bso_service ON public.branch_service_overrides USING btree (organization_id, company_id, service_id);


--
-- Name: idx_company_modules_active; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_company_modules_active ON public.company_modules USING btree (organization_id, module_key, company_id) WHERE (disabled_at IS NULL);


--
-- Name: idx_consents_customer_history; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_consents_customer_history ON public.consents USING btree (organization_id, company_id, customer_id, granted_at);


--
-- Name: idx_customers_company_active_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_customers_company_active_id ON public.customers USING btree (organization_id, company_id, id) WHERE (archived_at IS NULL);


--
-- Name: idx_customers_company_name_prefix; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_customers_company_name_prefix ON public.customers USING btree (organization_id, company_id, lower((full_name)::text) text_pattern_ops);


--
-- Name: idx_deliveries_customer; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_deliveries_customer ON public.deliveries USING btree (organization_id, company_id, customer_id, created_at);


--
-- Name: idx_idempotency_keys_expires_at; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_idempotency_keys_expires_at ON public.idempotency_keys USING btree (expires_at);


--
-- Name: idx_import_batches_company_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_import_batches_company_id ON public.import_batches USING btree (organization_id, company_id, id);


--
-- Name: idx_import_batches_status_expires; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_import_batches_status_expires ON public.import_batches USING btree (status, expires_at);


--
-- Name: idx_outbox_events_pending; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_outbox_events_pending ON public.outbox_events USING btree (id) WHERE (published_at IS NULL);


--
-- Name: idx_outbox_events_published_at; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_outbox_events_published_at ON public.outbox_events USING btree (published_at) WHERE (published_at IS NOT NULL);


--
-- Name: idx_pba_branch; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_pba_branch ON public.professional_branch_assignments USING btree (organization_id, company_id, branch_id);


--
-- Name: idx_platform_access_grants_organization; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_platform_access_grants_organization ON public.platform_access_grants USING btree (organization_id, created_at);


--
-- Name: idx_platform_access_grants_staff; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_platform_access_grants_staff ON public.platform_access_grants USING btree (staff_id, organization_id, expires_at);


--
-- Name: idx_platform_audit_events_created_at; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_platform_audit_events_created_at ON public.platform_audit_events USING btree (created_at);


--
-- Name: idx_platform_audit_events_grant; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_platform_audit_events_grant ON public.platform_audit_events USING btree (grant_id, created_at);


--
-- Name: idx_platform_audit_events_organization; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_platform_audit_events_organization ON public.platform_audit_events USING btree (organization_id, created_at);


--
-- Name: idx_platform_audit_events_staff; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_platform_audit_events_staff ON public.platform_audit_events USING btree (staff_id, created_at);


--
-- Name: idx_platform_backup_codes_staff_digest; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX idx_platform_backup_codes_staff_digest ON public.platform_backup_codes USING btree (staff_id, code_digest);


--
-- Name: idx_platform_sessions_staff; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_platform_sessions_staff ON public.platform_sessions USING btree (staff_id);


--
-- Name: idx_platform_sessions_token_digest; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX idx_platform_sessions_token_digest ON public.platform_sessions USING btree (token_digest);


--
-- Name: idx_platform_staff_email; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX idx_platform_staff_email ON public.platform_staff USING btree (email);


--
-- Name: idx_platform_support_sessions_code; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX idx_platform_support_sessions_code ON public.platform_support_sessions USING btree (code_digest);


--
-- Name: idx_platform_support_sessions_grant; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_platform_support_sessions_grant ON public.platform_support_sessions USING btree (grant_id);


--
-- Name: idx_platform_support_sessions_session; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_platform_support_sessions_session ON public.platform_support_sessions USING btree (platform_session_id);


--
-- Name: idx_platform_support_sessions_token; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX idx_platform_support_sessions_token ON public.platform_support_sessions USING btree (token_digest);


--
-- Name: idx_processed_events_processed_at; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_processed_events_processed_at ON public.processed_events USING btree (processed_at);


--
-- Name: idx_professionals_company_unarchived_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_professionals_company_unarchived_id ON public.professionals USING btree (organization_id, company_id, id) WHERE (archived_at IS NULL);


--
-- Name: idx_professionals_user; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_professionals_user ON public.professionals USING btree (user_id) WHERE (user_id IS NOT NULL);


--
-- Name: idx_ps_service; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_ps_service ON public.professional_services USING btree (organization_id, company_id, service_id);


--
-- Name: idx_public_tokens_appointment; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_public_tokens_appointment ON public.public_tokens USING btree (organization_id, company_id, appointment_id);


--
-- Name: idx_resources_branch_unarchived_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_resources_branch_unarchived_id ON public.resources USING btree (organization_id, branch_id, id) WHERE (archived_at IS NULL);


--
-- Name: idx_services_company_unarchived_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_services_company_unarchived_id ON public.services USING btree (organization_id, company_id, id) WHERE (archived_at IS NULL);


--
-- Name: idx_srr_service; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_srr_service ON public.service_resource_requirements USING btree (organization_id, company_id, service_id);


--
-- Name: idx_time_offs_professional_ends; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_time_offs_professional_ends ON public.time_offs USING btree (organization_id, professional_id, ends_at) WHERE (professional_id IS NOT NULL);


--
-- Name: idx_time_offs_resource_ends; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_time_offs_resource_ends ON public.time_offs USING btree (organization_id, resource_id, ends_at) WHERE (resource_id IS NOT NULL);


--
-- Name: idx_whatsapp_inbound_events_received_at; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_whatsapp_inbound_events_received_at ON public.whatsapp_inbound_events USING btree (received_at);


--
-- Name: idx_whatsapp_message_routes_recipient; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_whatsapp_message_routes_recipient ON public.whatsapp_message_routes USING btree (recipient_digest, sent_at);


--
-- Name: idx_whatsapp_message_routes_sent_at; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_whatsapp_message_routes_sent_at ON public.whatsapp_message_routes USING btree (sent_at);


--
-- Name: idx_ws_branch_weekday; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_ws_branch_weekday ON public.weekly_schedules USING btree (organization_id, branch_id, weekday);


--
-- Name: idx_ws_professional_branch; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_ws_professional_branch ON public.weekly_schedules USING btree (professional_id, branch_id) WHERE (professional_id IS NOT NULL);


--
-- Name: idx_ws_resource_branch; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_ws_resource_branch ON public.weekly_schedules USING btree (resource_id, branch_id) WHERE (resource_id IS NOT NULL);


--
-- Name: index_active_storage_attachments_on_blob_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX index_active_storage_attachments_on_blob_id ON public.active_storage_attachments USING btree (blob_id);


--
-- Name: index_active_storage_attachments_uniqueness; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX index_active_storage_attachments_uniqueness ON public.active_storage_attachments USING btree (record_type, record_id, name, blob_id);


--
-- Name: index_active_storage_blobs_on_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX index_active_storage_blobs_on_key ON public.active_storage_blobs USING btree (key);


--
-- Name: index_active_storage_variant_records_uniqueness; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX index_active_storage_variant_records_uniqueness ON public.active_storage_variant_records USING btree (blob_id, variation_digest);


--
-- Name: index_api_keys_on_token_digest; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX index_api_keys_on_token_digest ON public.api_keys USING btree (token_digest);


--
-- Name: index_branch_module_settings_on_organization_id_and_company_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX index_branch_module_settings_on_organization_id_and_company_id ON public.branch_module_settings USING btree (organization_id, company_id);


--
-- Name: index_branches_on_organization_id_and_company_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX index_branches_on_organization_id_and_company_id ON public.branches USING btree (organization_id, company_id);


--
-- Name: index_company_modules_on_organization_id_and_company_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX index_company_modules_on_organization_id_and_company_id ON public.company_modules USING btree (organization_id, company_id);


--
-- Name: index_flipper_features_on_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX index_flipper_features_on_key ON public.flipper_features USING btree (key);


--
-- Name: index_flipper_gates_on_feature_key_and_key_and_value; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX index_flipper_gates_on_feature_key_and_key_and_value ON public.flipper_gates USING btree (feature_key, key, value);


--
-- Name: index_invitations_on_organization_id_and_company_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX index_invitations_on_organization_id_and_company_id ON public.invitations USING btree (organization_id, company_id);


--
-- Name: index_invitations_on_token_digest; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX index_invitations_on_token_digest ON public.invitations USING btree (token_digest);


--
-- Name: index_memberships_on_organization_id_and_branch_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX index_memberships_on_organization_id_and_branch_id ON public.memberships USING btree (organization_id, branch_id);


--
-- Name: index_memberships_on_organization_id_and_company_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX index_memberships_on_organization_id_and_company_id ON public.memberships USING btree (organization_id, company_id);


--
-- Name: index_memberships_on_user_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX index_memberships_on_user_id ON public.memberships USING btree (user_id);


--
-- Name: index_password_resets_on_token_digest; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX index_password_resets_on_token_digest ON public.password_resets USING btree (token_digest);


--
-- Name: index_password_resets_on_user_id_and_created_at; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX index_password_resets_on_user_id_and_created_at ON public.password_resets USING btree (user_id, created_at);


--
-- Name: index_pending_sign_ins_on_token_digest; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX index_pending_sign_ins_on_token_digest ON public.pending_sign_ins USING btree (token_digest);


--
-- Name: index_pending_sign_ins_on_user_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX index_pending_sign_ins_on_user_id ON public.pending_sign_ins USING btree (user_id);


--
-- Name: index_permissions_on_module_key; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX index_permissions_on_module_key ON public.permissions USING btree (module_key);


--
-- Name: index_role_permissions_on_permission_key; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX index_role_permissions_on_permission_key ON public.role_permissions USING btree (permission_key);


--
-- Name: index_sessions_on_token_digest; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX index_sessions_on_token_digest ON public.sessions USING btree (token_digest);


--
-- Name: index_sessions_on_user_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX index_sessions_on_user_id ON public.sessions USING btree (user_id);


--
-- Name: index_user_backup_codes_on_user_id_and_code_digest; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX index_user_backup_codes_on_user_id_and_code_digest ON public.user_backup_codes USING btree (user_id, code_digest);


--
-- Name: index_users_on_email; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX index_users_on_email ON public.users USING btree (email);


--
-- Name: uq_appointment_services_position; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX uq_appointment_services_position ON public.appointment_services USING btree (organization_id, company_id, appointment_id, "position");


--
-- Name: uq_branches_organization_id_company_id_id; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX uq_branches_organization_id_company_id_id ON public.branches USING btree (organization_id, company_id, id);


--
-- Name: uq_bso_branch_service; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX uq_bso_branch_service ON public.branch_service_overrides USING btree (branch_id, service_id);


--
-- Name: uq_companies_slug; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX uq_companies_slug ON public.companies USING btree (slug);


--
-- Name: uq_consents_current; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX uq_consents_current ON public.consents USING btree (organization_id, customer_id, purpose, channel) WHERE (revoked_at IS NULL);


--
-- Name: uq_customers_company_phone; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX uq_customers_company_phone ON public.customers USING btree (company_id, phone_e164);


--
-- Name: uq_customers_org_company_id; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX uq_customers_org_company_id ON public.customers USING btree (organization_id, company_id, id);


--
-- Name: uq_deliveries_idempotency; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX uq_deliveries_idempotency ON public.deliveries USING btree (organization_id, company_id, idempotency_key, channel);


--
-- Name: uq_idempotency_keys_scope; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX uq_idempotency_keys_scope ON public.idempotency_keys USING btree (organization_id, principal_key, key);


--
-- Name: uq_import_batches_running; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX uq_import_batches_running ON public.import_batches USING btree (organization_id, company_id, kind) WHERE (((status)::text = 'queued'::text) OR ((status)::text = 'processing'::text));


--
-- Name: uq_import_rows_batch_row; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX uq_import_rows_batch_row ON public.import_rows USING btree (organization_id, import_batch_id, row_number);


--
-- Name: uq_invitations_pending_email; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX uq_invitations_pending_email ON public.invitations USING btree (organization_id, email) WHERE ((accepted_at IS NULL) AND (revoked_at IS NULL));


--
-- Name: uq_memberships_user_role_scope; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX uq_memberships_user_role_scope ON public.memberships USING btree (organization_id, user_id, role_id, company_id, branch_id) NULLS NOT DISTINCT;


--
-- Name: uq_notification_templates_company_key_channel; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX uq_notification_templates_company_key_channel ON public.notification_templates USING btree (organization_id, company_id, key, channel);


--
-- Name: uq_pba_org_company_professional_branch; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX uq_pba_org_company_professional_branch ON public.professional_branch_assignments USING btree (organization_id, company_id, professional_id, branch_id);


--
-- Name: uq_pba_professional_branch; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX uq_pba_professional_branch ON public.professional_branch_assignments USING btree (professional_id, branch_id);


--
-- Name: uq_processed_events_event_subscriber; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX uq_processed_events_event_subscriber ON public.processed_events USING btree (event_id, subscriber);


--
-- Name: uq_professionals_company_user; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX uq_professionals_company_user ON public.professionals USING btree (company_id, user_id) WHERE ((user_id IS NOT NULL) AND (archived_at IS NULL));


--
-- Name: uq_professionals_org_company_id; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX uq_professionals_org_company_id ON public.professionals USING btree (organization_id, company_id, id);


--
-- Name: uq_ps_professional_service; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX uq_ps_professional_service ON public.professional_services USING btree (professional_id, service_id);


--
-- Name: uq_public_tokens_token_digest; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX uq_public_tokens_token_digest ON public.public_tokens USING btree (token_digest);


--
-- Name: uq_reminder_dispatches_appointment_kind; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX uq_reminder_dispatches_appointment_kind ON public.reminder_dispatches USING btree (organization_id, company_id, appointment_id, kind);


--
-- Name: uq_reminder_dispatches_idempotency_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX uq_reminder_dispatches_idempotency_key ON public.reminder_dispatches USING btree (organization_id, company_id, idempotency_key);


--
-- Name: uq_resources_org_branch_id; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX uq_resources_org_branch_id ON public.resources USING btree (organization_id, branch_id, id);


--
-- Name: uq_resources_org_company_branch_id; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX uq_resources_org_company_branch_id ON public.resources USING btree (organization_id, company_id, branch_id, id);


--
-- Name: uq_resources_org_company_id; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX uq_resources_org_company_id ON public.resources USING btree (organization_id, company_id, id);


--
-- Name: uq_roles_id_scope_level; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX uq_roles_id_scope_level ON public.roles USING btree (id, scope_level);


--
-- Name: uq_roles_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX uq_roles_key ON public.roles USING btree (key);


--
-- Name: uq_services_organization_id_company_id_id; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX uq_services_organization_id_company_id_id ON public.services USING btree (organization_id, company_id, id);


--
-- Name: uq_srr_service_kind; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX uq_srr_service_kind ON public.service_resource_requirements USING btree (service_id, kind);


--
-- Name: uq_team_activity_days_day; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX uq_team_activity_days_day ON public.team_activity_days USING btree (organization_id, day);


--
-- Name: uq_team_activity_marks_user_day; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX uq_team_activity_marks_user_day ON public.team_activity_marks USING btree (organization_id, user_id, day);


--
-- Name: uq_whatsapp_inbound_events_event_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX uq_whatsapp_inbound_events_event_key ON public.whatsapp_inbound_events USING btree (event_key);


--
-- Name: uq_whatsapp_message_routes_provider_message_id; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX uq_whatsapp_message_routes_provider_message_id ON public.whatsapp_message_routes USING btree (provider_message_id);


--
-- Name: appointment_services appointment_services_reject_update; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER appointment_services_reject_update BEFORE UPDATE ON public.appointment_services FOR EACH STATEMENT EXECUTE FUNCTION public.reject_row_update();


--
-- Name: audit_events audit_events_append_only; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER audit_events_append_only BEFORE DELETE OR UPDATE OR TRUNCATE ON public.audit_events FOR EACH STATEMENT EXECUTE FUNCTION public.reject_audit_mutation();


--
-- Name: auth_audit_events auth_audit_events_append_only; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER auth_audit_events_append_only BEFORE DELETE OR UPDATE OR TRUNCATE ON public.auth_audit_events FOR EACH STATEMENT EXECUTE FUNCTION public.reject_audit_mutation();


--
-- Name: memberships enforce_single_org_owner; Type: TRIGGER; Schema: public; Owner: -
--

CREATE CONSTRAINT TRIGGER enforce_single_org_owner AFTER INSERT OR UPDATE OF role_id, organization_id ON public.memberships DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION public.enforce_single_org_owner();


--
-- Name: platform_audit_events platform_audit_events_append_only; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER platform_audit_events_append_only BEFORE DELETE OR UPDATE OR TRUNCATE ON public.platform_audit_events FOR EACH STATEMENT EXECUTE FUNCTION public.reject_audit_mutation();


--
-- Name: team_activity_days team_activity_days_reject_update; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER team_activity_days_reject_update BEFORE UPDATE ON public.team_activity_days FOR EACH STATEMENT EXECUTE FUNCTION public.reject_row_update();


--
-- Name: team_activity_marks team_activity_marks_reject_update; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER team_activity_marks_reject_update BEFORE UPDATE ON public.team_activity_marks FOR EACH STATEMENT EXECUTE FUNCTION public.reject_row_update();


--
-- Name: api_keys fk_api_keys_created_by_user; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.api_keys
    ADD CONSTRAINT fk_api_keys_created_by_user FOREIGN KEY (created_by_user_id) REFERENCES public.users(id);


--
-- Name: api_keys fk_api_keys_organization; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.api_keys
    ADD CONSTRAINT fk_api_keys_organization FOREIGN KEY (organization_id) REFERENCES public.organizations(id) ON DELETE RESTRICT;


--
-- Name: appointment_services fk_appointment_services_appointment; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.appointment_services
    ADD CONSTRAINT fk_appointment_services_appointment FOREIGN KEY (organization_id, company_id, appointment_id) REFERENCES public.appointments(organization_id, company_id, id) ON DELETE CASCADE;


--
-- Name: appointment_services fk_appointment_services_company; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.appointment_services
    ADD CONSTRAINT fk_appointment_services_company FOREIGN KEY (organization_id, company_id) REFERENCES public.companies(organization_id, id) ON DELETE RESTRICT;


--
-- Name: appointment_services fk_appointment_services_organization; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.appointment_services
    ADD CONSTRAINT fk_appointment_services_organization FOREIGN KEY (organization_id) REFERENCES public.organizations(id) ON DELETE RESTRICT;


--
-- Name: appointment_services fk_appointment_services_service; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.appointment_services
    ADD CONSTRAINT fk_appointment_services_service FOREIGN KEY (organization_id, company_id, service_id) REFERENCES public.services(organization_id, company_id, id);


--
-- Name: appointments fk_appointments_branch; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.appointments
    ADD CONSTRAINT fk_appointments_branch FOREIGN KEY (organization_id, company_id, branch_id) REFERENCES public.branches(organization_id, company_id, id);


--
-- Name: appointments fk_appointments_company; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.appointments
    ADD CONSTRAINT fk_appointments_company FOREIGN KEY (organization_id, company_id) REFERENCES public.companies(organization_id, id) ON DELETE RESTRICT;


--
-- Name: appointments fk_appointments_customer; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.appointments
    ADD CONSTRAINT fk_appointments_customer FOREIGN KEY (organization_id, company_id, customer_id) REFERENCES public.customers(organization_id, company_id, id);


--
-- Name: appointments fk_appointments_organization; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.appointments
    ADD CONSTRAINT fk_appointments_organization FOREIGN KEY (organization_id) REFERENCES public.organizations(id) ON DELETE RESTRICT;


--
-- Name: appointments fk_appointments_professional; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.appointments
    ADD CONSTRAINT fk_appointments_professional FOREIGN KEY (organization_id, company_id, professional_id) REFERENCES public.professionals(organization_id, company_id, id);


--
-- Name: appointments fk_appointments_rescheduled_from; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.appointments
    ADD CONSTRAINT fk_appointments_rescheduled_from FOREIGN KEY (organization_id, company_id, rescheduled_from_id) REFERENCES public.appointments(organization_id, company_id, id);


--
-- Name: appointments fk_appointments_resource; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.appointments
    ADD CONSTRAINT fk_appointments_resource FOREIGN KEY (organization_id, branch_id, resource_id) REFERENCES public.resources(organization_id, branch_id, id);


--
-- Name: audit_events fk_audit_events_organization; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.audit_events
    ADD CONSTRAINT fk_audit_events_organization FOREIGN KEY (organization_id) REFERENCES public.organizations(id) ON DELETE RESTRICT;


--
-- Name: branch_module_settings fk_branch_module_settings_branch; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.branch_module_settings
    ADD CONSTRAINT fk_branch_module_settings_branch FOREIGN KEY (organization_id, company_id, branch_id) REFERENCES public.branches(organization_id, company_id, id);


--
-- Name: branch_module_settings fk_branch_module_settings_company; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.branch_module_settings
    ADD CONSTRAINT fk_branch_module_settings_company FOREIGN KEY (organization_id, company_id) REFERENCES public.companies(organization_id, id) ON DELETE RESTRICT;


--
-- Name: branch_module_settings fk_branch_module_settings_company_module; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.branch_module_settings
    ADD CONSTRAINT fk_branch_module_settings_company_module FOREIGN KEY (organization_id, company_id, module_key) REFERENCES public.company_modules(organization_id, company_id, module_key);


--
-- Name: branch_module_settings fk_branch_module_settings_organization; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.branch_module_settings
    ADD CONSTRAINT fk_branch_module_settings_organization FOREIGN KEY (organization_id) REFERENCES public.organizations(id) ON DELETE RESTRICT;


--
-- Name: branch_service_overrides fk_branch_service_overrides_company; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.branch_service_overrides
    ADD CONSTRAINT fk_branch_service_overrides_company FOREIGN KEY (organization_id, company_id) REFERENCES public.companies(organization_id, id) ON DELETE RESTRICT;


--
-- Name: branch_service_overrides fk_branch_service_overrides_organization; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.branch_service_overrides
    ADD CONSTRAINT fk_branch_service_overrides_organization FOREIGN KEY (organization_id) REFERENCES public.organizations(id) ON DELETE RESTRICT;


--
-- Name: branches fk_branches_company; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.branches
    ADD CONSTRAINT fk_branches_company FOREIGN KEY (organization_id, company_id) REFERENCES public.companies(organization_id, id) ON DELETE RESTRICT;


--
-- Name: branches fk_branches_organization; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.branches
    ADD CONSTRAINT fk_branches_organization FOREIGN KEY (organization_id) REFERENCES public.organizations(id) ON DELETE RESTRICT;


--
-- Name: branch_service_overrides fk_bso_branch; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.branch_service_overrides
    ADD CONSTRAINT fk_bso_branch FOREIGN KEY (organization_id, company_id, branch_id) REFERENCES public.branches(organization_id, company_id, id);


--
-- Name: branch_service_overrides fk_bso_service; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.branch_service_overrides
    ADD CONSTRAINT fk_bso_service FOREIGN KEY (organization_id, company_id, service_id) REFERENCES public.services(organization_id, company_id, id);


--
-- Name: companies fk_companies_organization; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.companies
    ADD CONSTRAINT fk_companies_organization FOREIGN KEY (organization_id) REFERENCES public.organizations(id) ON DELETE RESTRICT;


--
-- Name: company_modules fk_company_modules_company; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.company_modules
    ADD CONSTRAINT fk_company_modules_company FOREIGN KEY (organization_id, company_id) REFERENCES public.companies(organization_id, id) ON DELETE RESTRICT;


--
-- Name: company_modules fk_company_modules_organization; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.company_modules
    ADD CONSTRAINT fk_company_modules_organization FOREIGN KEY (organization_id) REFERENCES public.organizations(id) ON DELETE RESTRICT;


--
-- Name: consents fk_consents_company; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.consents
    ADD CONSTRAINT fk_consents_company FOREIGN KEY (organization_id, company_id) REFERENCES public.companies(organization_id, id) ON DELETE RESTRICT;


--
-- Name: consents fk_consents_customer; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.consents
    ADD CONSTRAINT fk_consents_customer FOREIGN KEY (organization_id, company_id, customer_id) REFERENCES public.customers(organization_id, company_id, id);


--
-- Name: consents fk_consents_organization; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.consents
    ADD CONSTRAINT fk_consents_organization FOREIGN KEY (organization_id) REFERENCES public.organizations(id) ON DELETE RESTRICT;


--
-- Name: customers fk_customers_company; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.customers
    ADD CONSTRAINT fk_customers_company FOREIGN KEY (organization_id, company_id) REFERENCES public.companies(organization_id, id) ON DELETE RESTRICT;


--
-- Name: customers fk_customers_organization; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.customers
    ADD CONSTRAINT fk_customers_organization FOREIGN KEY (organization_id) REFERENCES public.organizations(id) ON DELETE RESTRICT;


--
-- Name: deliveries fk_deliveries_company; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.deliveries
    ADD CONSTRAINT fk_deliveries_company FOREIGN KEY (organization_id, company_id) REFERENCES public.companies(organization_id, id) ON DELETE RESTRICT;


--
-- Name: deliveries fk_deliveries_customer; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.deliveries
    ADD CONSTRAINT fk_deliveries_customer FOREIGN KEY (organization_id, company_id, customer_id) REFERENCES public.customers(organization_id, company_id, id);


--
-- Name: deliveries fk_deliveries_organization; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.deliveries
    ADD CONSTRAINT fk_deliveries_organization FOREIGN KEY (organization_id) REFERENCES public.organizations(id) ON DELETE RESTRICT;


--
-- Name: idempotency_keys fk_idempotency_keys_organization; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.idempotency_keys
    ADD CONSTRAINT fk_idempotency_keys_organization FOREIGN KEY (organization_id) REFERENCES public.organizations(id) ON DELETE RESTRICT;


--
-- Name: import_batches fk_import_batches_branch; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.import_batches
    ADD CONSTRAINT fk_import_batches_branch FOREIGN KEY (organization_id, branch_id) REFERENCES public.branches(organization_id, id) ON DELETE RESTRICT;


--
-- Name: import_batches fk_import_batches_company; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.import_batches
    ADD CONSTRAINT fk_import_batches_company FOREIGN KEY (organization_id, company_id) REFERENCES public.companies(organization_id, id) ON DELETE RESTRICT;


--
-- Name: import_batches fk_import_batches_organization; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.import_batches
    ADD CONSTRAINT fk_import_batches_organization FOREIGN KEY (organization_id) REFERENCES public.organizations(id) ON DELETE RESTRICT;


--
-- Name: import_rows fk_import_rows_import_batch; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.import_rows
    ADD CONSTRAINT fk_import_rows_import_batch FOREIGN KEY (organization_id, import_batch_id) REFERENCES public.import_batches(organization_id, id) ON DELETE RESTRICT;


--
-- Name: import_rows fk_import_rows_organization; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.import_rows
    ADD CONSTRAINT fk_import_rows_organization FOREIGN KEY (organization_id) REFERENCES public.organizations(id) ON DELETE RESTRICT;


--
-- Name: invitations fk_invitations_accepted_user; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.invitations
    ADD CONSTRAINT fk_invitations_accepted_user FOREIGN KEY (accepted_user_id) REFERENCES public.users(id);


--
-- Name: invitations fk_invitations_branch; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.invitations
    ADD CONSTRAINT fk_invitations_branch FOREIGN KEY (organization_id, company_id, branch_id) REFERENCES public.branches(organization_id, company_id, id);


--
-- Name: invitations fk_invitations_company; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.invitations
    ADD CONSTRAINT fk_invitations_company FOREIGN KEY (organization_id, company_id) REFERENCES public.companies(organization_id, id) ON DELETE RESTRICT;


--
-- Name: invitations fk_invitations_organization; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.invitations
    ADD CONSTRAINT fk_invitations_organization FOREIGN KEY (organization_id) REFERENCES public.organizations(id) ON DELETE RESTRICT;


--
-- Name: invitations fk_invitations_role_scope; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.invitations
    ADD CONSTRAINT fk_invitations_role_scope FOREIGN KEY (role_id, scope_level) REFERENCES public.roles(id, scope_level);


--
-- Name: memberships fk_memberships_branch; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.memberships
    ADD CONSTRAINT fk_memberships_branch FOREIGN KEY (organization_id, company_id, branch_id) REFERENCES public.branches(organization_id, company_id, id);


--
-- Name: memberships fk_memberships_company; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.memberships
    ADD CONSTRAINT fk_memberships_company FOREIGN KEY (organization_id, company_id) REFERENCES public.companies(organization_id, id) ON DELETE RESTRICT;


--
-- Name: memberships fk_memberships_organization; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.memberships
    ADD CONSTRAINT fk_memberships_organization FOREIGN KEY (organization_id) REFERENCES public.organizations(id) ON DELETE RESTRICT;


--
-- Name: memberships fk_memberships_role_scope; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.memberships
    ADD CONSTRAINT fk_memberships_role_scope FOREIGN KEY (role_id, scope_level) REFERENCES public.roles(id, scope_level);


--
-- Name: memberships fk_memberships_user; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.memberships
    ADD CONSTRAINT fk_memberships_user FOREIGN KEY (user_id) REFERENCES public.users(id);


--
-- Name: notification_templates fk_notification_templates_company; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.notification_templates
    ADD CONSTRAINT fk_notification_templates_company FOREIGN KEY (organization_id, company_id) REFERENCES public.companies(organization_id, id) ON DELETE RESTRICT;


--
-- Name: notification_templates fk_notification_templates_organization; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.notification_templates
    ADD CONSTRAINT fk_notification_templates_organization FOREIGN KEY (organization_id) REFERENCES public.organizations(id) ON DELETE RESTRICT;


--
-- Name: outbox_events fk_outbox_events_organization; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.outbox_events
    ADD CONSTRAINT fk_outbox_events_organization FOREIGN KEY (organization_id) REFERENCES public.organizations(id) ON DELETE RESTRICT;


--
-- Name: password_resets fk_password_resets_user; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.password_resets
    ADD CONSTRAINT fk_password_resets_user FOREIGN KEY (user_id) REFERENCES public.users(id);


--
-- Name: professional_branch_assignments fk_pba_branch; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.professional_branch_assignments
    ADD CONSTRAINT fk_pba_branch FOREIGN KEY (organization_id, company_id, branch_id) REFERENCES public.branches(organization_id, company_id, id);


--
-- Name: professional_branch_assignments fk_pba_professional; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.professional_branch_assignments
    ADD CONSTRAINT fk_pba_professional FOREIGN KEY (organization_id, company_id, professional_id) REFERENCES public.professionals(organization_id, company_id, id);


--
-- Name: pending_sign_ins fk_pending_sign_ins_user; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.pending_sign_ins
    ADD CONSTRAINT fk_pending_sign_ins_user FOREIGN KEY (user_id) REFERENCES public.users(id);


--
-- Name: processed_events fk_processed_events_organization; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.processed_events
    ADD CONSTRAINT fk_processed_events_organization FOREIGN KEY (organization_id) REFERENCES public.organizations(id) ON DELETE RESTRICT;


--
-- Name: professional_branch_assignments fk_professional_branch_assignments_company; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.professional_branch_assignments
    ADD CONSTRAINT fk_professional_branch_assignments_company FOREIGN KEY (organization_id, company_id) REFERENCES public.companies(organization_id, id) ON DELETE RESTRICT;


--
-- Name: professional_branch_assignments fk_professional_branch_assignments_organization; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.professional_branch_assignments
    ADD CONSTRAINT fk_professional_branch_assignments_organization FOREIGN KEY (organization_id) REFERENCES public.organizations(id) ON DELETE RESTRICT;


--
-- Name: professional_services fk_professional_services_company; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.professional_services
    ADD CONSTRAINT fk_professional_services_company FOREIGN KEY (organization_id, company_id) REFERENCES public.companies(organization_id, id) ON DELETE RESTRICT;


--
-- Name: professional_services fk_professional_services_organization; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.professional_services
    ADD CONSTRAINT fk_professional_services_organization FOREIGN KEY (organization_id) REFERENCES public.organizations(id) ON DELETE RESTRICT;


--
-- Name: professionals fk_professionals_company; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.professionals
    ADD CONSTRAINT fk_professionals_company FOREIGN KEY (organization_id, company_id) REFERENCES public.companies(organization_id, id) ON DELETE RESTRICT;


--
-- Name: professionals fk_professionals_organization; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.professionals
    ADD CONSTRAINT fk_professionals_organization FOREIGN KEY (organization_id) REFERENCES public.organizations(id) ON DELETE RESTRICT;


--
-- Name: professionals fk_professionals_user; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.professionals
    ADD CONSTRAINT fk_professionals_user FOREIGN KEY (user_id) REFERENCES public.users(id);


--
-- Name: professional_services fk_ps_professional; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.professional_services
    ADD CONSTRAINT fk_ps_professional FOREIGN KEY (organization_id, company_id, professional_id) REFERENCES public.professionals(organization_id, company_id, id);


--
-- Name: professional_services fk_ps_service; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.professional_services
    ADD CONSTRAINT fk_ps_service FOREIGN KEY (organization_id, company_id, service_id) REFERENCES public.services(organization_id, company_id, id);


--
-- Name: public_tokens fk_public_tokens_appointment; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.public_tokens
    ADD CONSTRAINT fk_public_tokens_appointment FOREIGN KEY (organization_id, company_id, appointment_id) REFERENCES public.appointments(organization_id, company_id, id) ON DELETE CASCADE;


--
-- Name: public_tokens fk_public_tokens_company; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.public_tokens
    ADD CONSTRAINT fk_public_tokens_company FOREIGN KEY (organization_id, company_id) REFERENCES public.companies(organization_id, id) ON DELETE RESTRICT;


--
-- Name: public_tokens fk_public_tokens_organization; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.public_tokens
    ADD CONSTRAINT fk_public_tokens_organization FOREIGN KEY (organization_id) REFERENCES public.organizations(id) ON DELETE RESTRICT;


--
-- Name: platform_access_grants fk_rails_5da4023cc0; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.platform_access_grants
    ADD CONSTRAINT fk_rails_5da4023cc0 FOREIGN KEY (staff_id) REFERENCES public.platform_staff(id);


--
-- Name: sessions fk_rails_758836b4f0; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.sessions
    ADD CONSTRAINT fk_rails_758836b4f0 FOREIGN KEY (user_id) REFERENCES public.users(id);


--
-- Name: platform_access_grants fk_rails_7bc00aadae; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.platform_access_grants
    ADD CONSTRAINT fk_rails_7bc00aadae FOREIGN KEY (organization_id) REFERENCES public.organizations(id);


--
-- Name: platform_sessions fk_rails_9321d51f61; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.platform_sessions
    ADD CONSTRAINT fk_rails_9321d51f61 FOREIGN KEY (staff_id) REFERENCES public.platform_staff(id);


--
-- Name: active_storage_variant_records fk_rails_993965df05; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.active_storage_variant_records
    ADD CONSTRAINT fk_rails_993965df05 FOREIGN KEY (blob_id) REFERENCES public.active_storage_blobs(id);


--
-- Name: platform_support_sessions fk_rails_b362c017e3; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.platform_support_sessions
    ADD CONSTRAINT fk_rails_b362c017e3 FOREIGN KEY (platform_session_id) REFERENCES public.platform_sessions(id);


--
-- Name: platform_support_sessions fk_rails_bb7849c421; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.platform_support_sessions
    ADD CONSTRAINT fk_rails_bb7849c421 FOREIGN KEY (grant_id) REFERENCES public.platform_access_grants(id);


--
-- Name: active_storage_attachments fk_rails_c3b3935057; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.active_storage_attachments
    ADD CONSTRAINT fk_rails_c3b3935057 FOREIGN KEY (blob_id) REFERENCES public.active_storage_blobs(id);


--
-- Name: platform_backup_codes fk_rails_dbb619ff82; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.platform_backup_codes
    ADD CONSTRAINT fk_rails_dbb619ff82 FOREIGN KEY (staff_id) REFERENCES public.platform_staff(id);


--
-- Name: reminder_dispatches fk_reminder_dispatches_appointment; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.reminder_dispatches
    ADD CONSTRAINT fk_reminder_dispatches_appointment FOREIGN KEY (organization_id, company_id, appointment_id) REFERENCES public.appointments(organization_id, company_id, id) ON DELETE CASCADE;


--
-- Name: reminder_dispatches fk_reminder_dispatches_company; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.reminder_dispatches
    ADD CONSTRAINT fk_reminder_dispatches_company FOREIGN KEY (organization_id, company_id) REFERENCES public.companies(organization_id, id) ON DELETE RESTRICT;


--
-- Name: reminder_dispatches fk_reminder_dispatches_organization; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.reminder_dispatches
    ADD CONSTRAINT fk_reminder_dispatches_organization FOREIGN KEY (organization_id) REFERENCES public.organizations(id) ON DELETE RESTRICT;


--
-- Name: resources fk_resources_branch; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.resources
    ADD CONSTRAINT fk_resources_branch FOREIGN KEY (organization_id, company_id, branch_id) REFERENCES public.branches(organization_id, company_id, id);


--
-- Name: resources fk_resources_company; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.resources
    ADD CONSTRAINT fk_resources_company FOREIGN KEY (organization_id, company_id) REFERENCES public.companies(organization_id, id) ON DELETE RESTRICT;


--
-- Name: resources fk_resources_organization; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.resources
    ADD CONSTRAINT fk_resources_organization FOREIGN KEY (organization_id) REFERENCES public.organizations(id) ON DELETE RESTRICT;


--
-- Name: role_permissions fk_role_permissions_permission; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.role_permissions
    ADD CONSTRAINT fk_role_permissions_permission FOREIGN KEY (permission_key) REFERENCES public.permissions(key) ON DELETE CASCADE;


--
-- Name: role_permissions fk_role_permissions_role; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.role_permissions
    ADD CONSTRAINT fk_role_permissions_role FOREIGN KEY (role_id) REFERENCES public.roles(id) ON DELETE CASCADE;


--
-- Name: service_resource_requirements fk_service_resource_requirements_company; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.service_resource_requirements
    ADD CONSTRAINT fk_service_resource_requirements_company FOREIGN KEY (organization_id, company_id) REFERENCES public.companies(organization_id, id) ON DELETE RESTRICT;


--
-- Name: service_resource_requirements fk_service_resource_requirements_organization; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.service_resource_requirements
    ADD CONSTRAINT fk_service_resource_requirements_organization FOREIGN KEY (organization_id) REFERENCES public.organizations(id) ON DELETE RESTRICT;


--
-- Name: services fk_services_company; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.services
    ADD CONSTRAINT fk_services_company FOREIGN KEY (organization_id, company_id) REFERENCES public.companies(organization_id, id) ON DELETE RESTRICT;


--
-- Name: services fk_services_organization; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.services
    ADD CONSTRAINT fk_services_organization FOREIGN KEY (organization_id) REFERENCES public.organizations(id) ON DELETE RESTRICT;


--
-- Name: service_resource_requirements fk_srr_service; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.service_resource_requirements
    ADD CONSTRAINT fk_srr_service FOREIGN KEY (organization_id, company_id, service_id) REFERENCES public.services(organization_id, company_id, id);


--
-- Name: team_activity_days fk_team_activity_days_organization; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.team_activity_days
    ADD CONSTRAINT fk_team_activity_days_organization FOREIGN KEY (organization_id) REFERENCES public.organizations(id) ON DELETE RESTRICT;


--
-- Name: team_activity_marks fk_team_activity_marks_organization; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.team_activity_marks
    ADD CONSTRAINT fk_team_activity_marks_organization FOREIGN KEY (organization_id) REFERENCES public.organizations(id) ON DELETE RESTRICT;


--
-- Name: team_activity_marks fk_team_activity_marks_user; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.team_activity_marks
    ADD CONSTRAINT fk_team_activity_marks_user FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;


--
-- Name: time_offs fk_time_offs_company; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.time_offs
    ADD CONSTRAINT fk_time_offs_company FOREIGN KEY (organization_id, company_id) REFERENCES public.companies(organization_id, id) ON DELETE RESTRICT;


--
-- Name: time_offs fk_time_offs_organization; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.time_offs
    ADD CONSTRAINT fk_time_offs_organization FOREIGN KEY (organization_id) REFERENCES public.organizations(id) ON DELETE RESTRICT;


--
-- Name: time_offs fk_time_offs_professional; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.time_offs
    ADD CONSTRAINT fk_time_offs_professional FOREIGN KEY (organization_id, company_id, professional_id) REFERENCES public.professionals(organization_id, company_id, id);


--
-- Name: time_offs fk_time_offs_resource; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.time_offs
    ADD CONSTRAINT fk_time_offs_resource FOREIGN KEY (organization_id, company_id, resource_id) REFERENCES public.resources(organization_id, company_id, id);


--
-- Name: user_backup_codes fk_user_backup_codes_user; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.user_backup_codes
    ADD CONSTRAINT fk_user_backup_codes_user FOREIGN KEY (user_id) REFERENCES public.users(id);


--
-- Name: user_totp_credentials fk_user_totp_credentials_user; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.user_totp_credentials
    ADD CONSTRAINT fk_user_totp_credentials_user FOREIGN KEY (user_id) REFERENCES public.users(id);


--
-- Name: weekly_schedules fk_weekly_schedules_company; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.weekly_schedules
    ADD CONSTRAINT fk_weekly_schedules_company FOREIGN KEY (organization_id, company_id) REFERENCES public.companies(organization_id, id) ON DELETE RESTRICT;


--
-- Name: weekly_schedules fk_weekly_schedules_organization; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.weekly_schedules
    ADD CONSTRAINT fk_weekly_schedules_organization FOREIGN KEY (organization_id) REFERENCES public.organizations(id) ON DELETE RESTRICT;


--
-- Name: whatsapp_message_routes fk_whatsapp_message_routes_organization; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.whatsapp_message_routes
    ADD CONSTRAINT fk_whatsapp_message_routes_organization FOREIGN KEY (organization_id) REFERENCES public.organizations(id) ON DELETE CASCADE;


--
-- Name: weekly_schedules fk_ws_assignment; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.weekly_schedules
    ADD CONSTRAINT fk_ws_assignment FOREIGN KEY (organization_id, company_id, professional_id, branch_id) REFERENCES public.professional_branch_assignments(organization_id, company_id, professional_id, branch_id);


--
-- Name: weekly_schedules fk_ws_branch; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.weekly_schedules
    ADD CONSTRAINT fk_ws_branch FOREIGN KEY (organization_id, company_id, branch_id) REFERENCES public.branches(organization_id, company_id, id);


--
-- Name: weekly_schedules fk_ws_resource; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.weekly_schedules
    ADD CONSTRAINT fk_ws_resource FOREIGN KEY (organization_id, company_id, branch_id, resource_id) REFERENCES public.resources(organization_id, company_id, branch_id, id);


--
-- Name: api_keys; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.api_keys ENABLE ROW LEVEL SECURITY;

--
-- Name: appointment_services; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.appointment_services ENABLE ROW LEVEL SECURITY;

--
-- Name: appointments; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.appointments ENABLE ROW LEVEL SECURITY;

--
-- Name: audit_events; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.audit_events ENABLE ROW LEVEL SECURITY;

--
-- Name: branch_module_settings; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.branch_module_settings ENABLE ROW LEVEL SECURITY;

--
-- Name: branch_service_overrides; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.branch_service_overrides ENABLE ROW LEVEL SECURITY;

--
-- Name: branches; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.branches ENABLE ROW LEVEL SECURITY;

--
-- Name: companies; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.companies ENABLE ROW LEVEL SECURITY;

--
-- Name: company_modules; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.company_modules ENABLE ROW LEVEL SECURITY;

--
-- Name: consents; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.consents ENABLE ROW LEVEL SECURITY;

--
-- Name: customers; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.customers ENABLE ROW LEVEL SECURITY;

--
-- Name: deliveries; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.deliveries ENABLE ROW LEVEL SECURITY;

--
-- Name: idempotency_keys; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.idempotency_keys ENABLE ROW LEVEL SECURITY;

--
-- Name: import_batches; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.import_batches ENABLE ROW LEVEL SECURITY;

--
-- Name: import_rows; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.import_rows ENABLE ROW LEVEL SECURITY;

--
-- Name: invitations; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.invitations ENABLE ROW LEVEL SECURITY;

--
-- Name: memberships; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.memberships ENABLE ROW LEVEL SECURITY;

--
-- Name: notification_templates; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.notification_templates ENABLE ROW LEVEL SECURITY;

--
-- Name: outbox_events; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.outbox_events ENABLE ROW LEVEL SECURITY;

--
-- Name: processed_events; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.processed_events ENABLE ROW LEVEL SECURITY;

--
-- Name: professional_branch_assignments; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.professional_branch_assignments ENABLE ROW LEVEL SECURITY;

--
-- Name: professional_services; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.professional_services ENABLE ROW LEVEL SECURITY;

--
-- Name: professionals; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.professionals ENABLE ROW LEVEL SECURITY;

--
-- Name: public_tokens; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.public_tokens ENABLE ROW LEVEL SECURITY;

--
-- Name: reminder_dispatches; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.reminder_dispatches ENABLE ROW LEVEL SECURITY;

--
-- Name: resources; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.resources ENABLE ROW LEVEL SECURITY;

--
-- Name: service_resource_requirements; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.service_resource_requirements ENABLE ROW LEVEL SECURITY;

--
-- Name: services; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.services ENABLE ROW LEVEL SECURITY;

--
-- Name: team_activity_days; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.team_activity_days ENABLE ROW LEVEL SECURITY;

--
-- Name: team_activity_marks; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.team_activity_marks ENABLE ROW LEVEL SECURITY;

--
-- Name: api_keys tenant_isolation; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY tenant_isolation ON public.api_keys USING ((organization_id = (NULLIF(current_setting('app.organization_id'::text, true), ''::text))::uuid)) WITH CHECK ((organization_id = (NULLIF(current_setting('app.organization_id'::text, true), ''::text))::uuid));


--
-- Name: appointment_services tenant_isolation; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY tenant_isolation ON public.appointment_services USING ((organization_id = (NULLIF(current_setting('app.organization_id'::text, true), ''::text))::uuid)) WITH CHECK ((organization_id = (NULLIF(current_setting('app.organization_id'::text, true), ''::text))::uuid));


--
-- Name: appointments tenant_isolation; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY tenant_isolation ON public.appointments USING ((organization_id = (NULLIF(current_setting('app.organization_id'::text, true), ''::text))::uuid)) WITH CHECK ((organization_id = (NULLIF(current_setting('app.organization_id'::text, true), ''::text))::uuid));


--
-- Name: audit_events tenant_isolation; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY tenant_isolation ON public.audit_events USING ((organization_id = (NULLIF(current_setting('app.organization_id'::text, true), ''::text))::uuid)) WITH CHECK ((organization_id = (NULLIF(current_setting('app.organization_id'::text, true), ''::text))::uuid));


--
-- Name: branch_module_settings tenant_isolation; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY tenant_isolation ON public.branch_module_settings USING ((organization_id = (NULLIF(current_setting('app.organization_id'::text, true), ''::text))::uuid)) WITH CHECK ((organization_id = (NULLIF(current_setting('app.organization_id'::text, true), ''::text))::uuid));


--
-- Name: branch_service_overrides tenant_isolation; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY tenant_isolation ON public.branch_service_overrides USING ((organization_id = (NULLIF(current_setting('app.organization_id'::text, true), ''::text))::uuid)) WITH CHECK ((organization_id = (NULLIF(current_setting('app.organization_id'::text, true), ''::text))::uuid));


--
-- Name: branches tenant_isolation; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY tenant_isolation ON public.branches USING ((organization_id = (NULLIF(current_setting('app.organization_id'::text, true), ''::text))::uuid)) WITH CHECK ((organization_id = (NULLIF(current_setting('app.organization_id'::text, true), ''::text))::uuid));


--
-- Name: companies tenant_isolation; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY tenant_isolation ON public.companies USING ((organization_id = (NULLIF(current_setting('app.organization_id'::text, true), ''::text))::uuid)) WITH CHECK ((organization_id = (NULLIF(current_setting('app.organization_id'::text, true), ''::text))::uuid));


--
-- Name: company_modules tenant_isolation; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY tenant_isolation ON public.company_modules USING ((organization_id = (NULLIF(current_setting('app.organization_id'::text, true), ''::text))::uuid)) WITH CHECK ((organization_id = (NULLIF(current_setting('app.organization_id'::text, true), ''::text))::uuid));


--
-- Name: consents tenant_isolation; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY tenant_isolation ON public.consents USING ((organization_id = (NULLIF(current_setting('app.organization_id'::text, true), ''::text))::uuid)) WITH CHECK ((organization_id = (NULLIF(current_setting('app.organization_id'::text, true), ''::text))::uuid));


--
-- Name: customers tenant_isolation; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY tenant_isolation ON public.customers USING ((organization_id = (NULLIF(current_setting('app.organization_id'::text, true), ''::text))::uuid)) WITH CHECK ((organization_id = (NULLIF(current_setting('app.organization_id'::text, true), ''::text))::uuid));


--
-- Name: deliveries tenant_isolation; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY tenant_isolation ON public.deliveries USING ((organization_id = (NULLIF(current_setting('app.organization_id'::text, true), ''::text))::uuid)) WITH CHECK ((organization_id = (NULLIF(current_setting('app.organization_id'::text, true), ''::text))::uuid));


--
-- Name: idempotency_keys tenant_isolation; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY tenant_isolation ON public.idempotency_keys USING ((organization_id = (NULLIF(current_setting('app.organization_id'::text, true), ''::text))::uuid)) WITH CHECK ((organization_id = (NULLIF(current_setting('app.organization_id'::text, true), ''::text))::uuid));


--
-- Name: import_batches tenant_isolation; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY tenant_isolation ON public.import_batches USING ((organization_id = (NULLIF(current_setting('app.organization_id'::text, true), ''::text))::uuid)) WITH CHECK ((organization_id = (NULLIF(current_setting('app.organization_id'::text, true), ''::text))::uuid));


--
-- Name: import_rows tenant_isolation; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY tenant_isolation ON public.import_rows USING ((organization_id = (NULLIF(current_setting('app.organization_id'::text, true), ''::text))::uuid)) WITH CHECK ((organization_id = (NULLIF(current_setting('app.organization_id'::text, true), ''::text))::uuid));


--
-- Name: invitations tenant_isolation; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY tenant_isolation ON public.invitations USING ((organization_id = (NULLIF(current_setting('app.organization_id'::text, true), ''::text))::uuid)) WITH CHECK ((organization_id = (NULLIF(current_setting('app.organization_id'::text, true), ''::text))::uuid));


--
-- Name: memberships tenant_isolation; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY tenant_isolation ON public.memberships USING ((organization_id = (NULLIF(current_setting('app.organization_id'::text, true), ''::text))::uuid)) WITH CHECK ((organization_id = (NULLIF(current_setting('app.organization_id'::text, true), ''::text))::uuid));


--
-- Name: notification_templates tenant_isolation; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY tenant_isolation ON public.notification_templates USING ((organization_id = (NULLIF(current_setting('app.organization_id'::text, true), ''::text))::uuid)) WITH CHECK ((organization_id = (NULLIF(current_setting('app.organization_id'::text, true), ''::text))::uuid));


--
-- Name: outbox_events tenant_isolation; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY tenant_isolation ON public.outbox_events USING ((organization_id = (NULLIF(current_setting('app.organization_id'::text, true), ''::text))::uuid)) WITH CHECK ((organization_id = (NULLIF(current_setting('app.organization_id'::text, true), ''::text))::uuid));


--
-- Name: processed_events tenant_isolation; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY tenant_isolation ON public.processed_events USING ((organization_id = (NULLIF(current_setting('app.organization_id'::text, true), ''::text))::uuid)) WITH CHECK ((organization_id = (NULLIF(current_setting('app.organization_id'::text, true), ''::text))::uuid));


--
-- Name: professional_branch_assignments tenant_isolation; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY tenant_isolation ON public.professional_branch_assignments USING ((organization_id = (NULLIF(current_setting('app.organization_id'::text, true), ''::text))::uuid)) WITH CHECK ((organization_id = (NULLIF(current_setting('app.organization_id'::text, true), ''::text))::uuid));


--
-- Name: professional_services tenant_isolation; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY tenant_isolation ON public.professional_services USING ((organization_id = (NULLIF(current_setting('app.organization_id'::text, true), ''::text))::uuid)) WITH CHECK ((organization_id = (NULLIF(current_setting('app.organization_id'::text, true), ''::text))::uuid));


--
-- Name: professionals tenant_isolation; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY tenant_isolation ON public.professionals USING ((organization_id = (NULLIF(current_setting('app.organization_id'::text, true), ''::text))::uuid)) WITH CHECK ((organization_id = (NULLIF(current_setting('app.organization_id'::text, true), ''::text))::uuid));


--
-- Name: public_tokens tenant_isolation; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY tenant_isolation ON public.public_tokens USING ((organization_id = (NULLIF(current_setting('app.organization_id'::text, true), ''::text))::uuid)) WITH CHECK ((organization_id = (NULLIF(current_setting('app.organization_id'::text, true), ''::text))::uuid));


--
-- Name: reminder_dispatches tenant_isolation; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY tenant_isolation ON public.reminder_dispatches USING ((organization_id = (NULLIF(current_setting('app.organization_id'::text, true), ''::text))::uuid)) WITH CHECK ((organization_id = (NULLIF(current_setting('app.organization_id'::text, true), ''::text))::uuid));


--
-- Name: resources tenant_isolation; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY tenant_isolation ON public.resources USING ((organization_id = (NULLIF(current_setting('app.organization_id'::text, true), ''::text))::uuid)) WITH CHECK ((organization_id = (NULLIF(current_setting('app.organization_id'::text, true), ''::text))::uuid));


--
-- Name: service_resource_requirements tenant_isolation; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY tenant_isolation ON public.service_resource_requirements USING ((organization_id = (NULLIF(current_setting('app.organization_id'::text, true), ''::text))::uuid)) WITH CHECK ((organization_id = (NULLIF(current_setting('app.organization_id'::text, true), ''::text))::uuid));


--
-- Name: services tenant_isolation; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY tenant_isolation ON public.services USING ((organization_id = (NULLIF(current_setting('app.organization_id'::text, true), ''::text))::uuid)) WITH CHECK ((organization_id = (NULLIF(current_setting('app.organization_id'::text, true), ''::text))::uuid));


--
-- Name: team_activity_days tenant_isolation; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY tenant_isolation ON public.team_activity_days USING ((organization_id = (NULLIF(current_setting('app.organization_id'::text, true), ''::text))::uuid)) WITH CHECK ((organization_id = (NULLIF(current_setting('app.organization_id'::text, true), ''::text))::uuid));


--
-- Name: team_activity_marks tenant_isolation; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY tenant_isolation ON public.team_activity_marks USING ((organization_id = (NULLIF(current_setting('app.organization_id'::text, true), ''::text))::uuid)) WITH CHECK ((organization_id = (NULLIF(current_setting('app.organization_id'::text, true), ''::text))::uuid));


--
-- Name: time_offs tenant_isolation; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY tenant_isolation ON public.time_offs USING ((organization_id = (NULLIF(current_setting('app.organization_id'::text, true), ''::text))::uuid)) WITH CHECK ((organization_id = (NULLIF(current_setting('app.organization_id'::text, true), ''::text))::uuid));


--
-- Name: weekly_schedules tenant_isolation; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY tenant_isolation ON public.weekly_schedules USING ((organization_id = (NULLIF(current_setting('app.organization_id'::text, true), ''::text))::uuid)) WITH CHECK ((organization_id = (NULLIF(current_setting('app.organization_id'::text, true), ''::text))::uuid));


--
-- Name: time_offs; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.time_offs ENABLE ROW LEVEL SECURITY;

--
-- Name: weekly_schedules; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.weekly_schedules ENABLE ROW LEVEL SECURITY;

--
-- PostgreSQL database dump complete
--

SET search_path TO "$user", public;

INSERT INTO "schema_migrations" (version) VALUES
('20261225100000'),
('20261225090100'),
('20261225090000'),
('20261224220000'),
('20261224210200'),
('20261224210100'),
('20261224210000'),
('20261224204205'),
('20261224142536'),
('20261224131208'),
('20261224121743'),
('20261224080600'),
('20261224075900'),
('20261224075319'),
('20261224000200'),
('20261224000100'),
('20261223000200'),
('20261223000100'),
('20261215234427'),
('20261215234330'),
('20261214200000'),
('20261214194528'),
('20261214193813'),
('20261210120000'),
('20261210010231'),
('20261209200814'),
('20261209195412'),
('20261209195411'),
('20261209195410'),
('20261124202438'),
('20261124202437'),
('20261124202436'),
('20261123145051'),
('20261123145050'),
('20261117210801'),
('20261117210800'),
('20261117210720'),
('20261116210048'),
('20261116210047'),
('20261113051330'),
('20261113051328'),
('20261113051326'),
('20261113051324'),
('20261112100700'),
('20261112100600'),
('20261112100500'),
('20261112100400'),
('20261112100300'),
('20261112100200'),
('20261112100100'),
('20261112100000'),
('20261112021801'),
('20261111180300'),
('20261111180200'),
('20261111180100'),
('20261111180000'),
('20261111171200'),
('20261111171100'),
('20261111171000'),
('20261111030100'),
('20261111030000'),
('20261111024137'),
('20261110100300'),
('20261110100200'),
('20261110100100'),
('20261110100000'),
('20261110000200'),
('20261110000100'),
('20261110000000'),
('20261109000200'),
('20261109000100'),
('20261109000000'),
('20261108210100'),
('20261108210000'),
('20261108200100'),
('20261108200000'),
('20261108100200'),
('20261108100100'),
('20261108100000'),
('20261108000000');

