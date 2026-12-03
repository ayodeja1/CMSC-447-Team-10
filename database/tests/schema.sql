-- Local fixture only. Supabase Auth identity is simulated through a transaction-local claim.
CREATE ROLE anon NOLOGIN;
CREATE ROLE authenticated NOLOGIN;
CREATE SCHEMA auth;
CREATE TABLE auth.users (id uuid PRIMARY KEY, email varchar(255), raw_user_meta_data jsonb);
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$
 SELECT NULLIF(current_setting('request.jwt.claim.sub', true), '')::uuid
$$;
GRANT USAGE ON SCHEMA public, auth TO anon, authenticated;
GRANT EXECUTE ON FUNCTION auth.uid() TO anon, authenticated;
CREATE TYPE public.ticket_status AS ENUM ('Open','In Progress','Review','Complete');
CREATE TABLE public.roles (role_id uuid PRIMARY KEY, name varchar NOT NULL UNIQUE,
  CONSTRAINT roles_name_check CHECK (name IN ('Admin', 'Project Manager', 'Contractor')));
CREATE FUNCTION public.set_updated_at() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN NEW.updated_at := now(); RETURN NEW; END $$;
-- This unrelated existing drawing trigger is stubbed for fixture creation only.
CREATE FUNCTION public.block_archived_project() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN RETURN NEW; END $$;

create table public.users (
  user_id uuid not null,
  email character varying(254) not null,
  display_name character varying(80) not null,
  role_id uuid null,
  is_active boolean not null default true,
  created_at timestamp with time zone not null default now(),
  constraint users_pkey primary key (user_id),
  constraint users_email_key unique (email),
  constraint users_role_id_fkey foreign KEY (role_id) references roles (role_id) on delete RESTRICT,
  constraint users_user_id_fkey foreign KEY (user_id) references auth.users (id) on delete RESTRICT,
  constraint users_display_name_check check ((btrim((display_name)::text) <> ''::text)),
  constraint users_email_check check (((email)::text = lower((email)::text)))
) TABLESPACE pg_default;

create index IF not exists users_role_idx on public.users using btree (role_id) TABLESPACE pg_default;

create table public.projects (
  project_id uuid not null default gen_random_uuid (),
  name character varying(120) not null,
  manager_id uuid null,
  timezone character varying(64) not null default 'America/New_York'::character varying,
  archived_at timestamp with time zone null,
  created_at timestamp with time zone not null default now(),
  constraint projects_pkey primary key (project_id),
  constraint projects_manager_id_fkey foreign KEY (manager_id) references users (user_id) on delete RESTRICT,
  constraint projects_name_check check ((btrim((name)::text) <> ''::text))
) TABLESPACE pg_default;

create index IF not exists projects_manager_idx on public.projects using btree (manager_id) TABLESPACE pg_default;

create table public.drawings (
  drawing_id uuid not null default gen_random_uuid (),
  project_id uuid not null,
  title character varying(120) not null,
  created_at timestamp with time zone not null default now(),
  constraint drawings_pkey primary key (drawing_id),
  constraint drawings_project_id_fkey foreign KEY (project_id) references projects (project_id) on delete RESTRICT,
  constraint drawings_title_check check ((btrim((title)::text) <> ''::text))
) TABLESPACE pg_default;

create index IF not exists drawings_project_idx on public.drawings using btree (project_id) TABLESPACE pg_default;

create trigger drawings_block_archived BEFORE INSERT
or
update on drawings for EACH row
execute FUNCTION block_archived_project ();

create table public.drawing_revisions (
  revision_id uuid not null default gen_random_uuid (),
  drawing_id uuid not null,
  revision_no integer not null,
  storage_key character varying(512) not null,
  mime_type character varying(64) not null,
  page_count integer not null,
  size_bytes bigint not null,
  uploaded_by uuid null,
  created_at timestamp with time zone not null default now(),
  constraint drawing_revisions_pkey primary key (revision_id),
  constraint drawing_revisions_drawing_id_revision_no_key unique (drawing_id, revision_no),
  constraint drawing_revisions_storage_key_key unique (storage_key),
  constraint drawing_revisions_uploaded_by_fkey foreign KEY (uploaded_by) references users (user_id) on delete RESTRICT,
  constraint drawing_revisions_drawing_id_fkey foreign KEY (drawing_id) references drawings (drawing_id) on delete RESTRICT,
  constraint drawing_revisions_revision_no_check check ((revision_no > 0)),
  constraint drawing_revisions_size_bytes_check check (
    (
      (size_bytes >= 1)
      and (size_bytes <= 52428800)
    )
  ),
  constraint drawing_revisions_mime_type_check check (
    (
      (mime_type)::text = any (
        (
          array[
            'application/pdf'::character varying,
            'image/png'::character varying,
            'image/jpeg'::character varying
          ]
        )::text[]
      )
    )
  ),
  constraint drawing_revisions_page_count_check check ((page_count >= 1))
) TABLESPACE pg_default;

create index IF not exists drawing_revisions_uploader_idx on public.drawing_revisions using btree (uploaded_by) TABLESPACE pg_default;

create table public.tickets (
  ticket_id uuid not null default gen_random_uuid (),
  revision_id uuid not null,
  page_no integer not null,
  x_norm numeric(7, 6) not null,
  y_norm numeric(7, 6) not null,
  title character varying(120) not null,
  description character varying(4000) not null,
  status public.ticket_status not null default 'Open'::ticket_status,
  creator_id uuid not null,
  assignee_id uuid null,
  due_date date null,
  created_at timestamp with time zone not null default now(),
  updated_at timestamp with time zone not null default now(),
  constraint tickets_pkey primary key (ticket_id),
  constraint tickets_creator_id_fkey foreign KEY (creator_id) references users (user_id) on delete RESTRICT,
  constraint tickets_assignee_id_fkey foreign KEY (assignee_id) references users (user_id) on delete RESTRICT,
  constraint tickets_revision_id_fkey foreign KEY (revision_id) references drawing_revisions (revision_id) on delete RESTRICT,
  constraint tickets_description_check check ((btrim((description)::text) <> ''::text)),
  constraint tickets_y_norm_check check (
    (
      (y_norm >= (0)::numeric)
      and (y_norm <= (1)::numeric)
    )
  ),
  constraint tickets_title_check check ((btrim((title)::text) <> ''::text)),
  constraint tickets_x_norm_check check (
    (
      (x_norm >= (0)::numeric)
      and (x_norm <= (1)::numeric)
    )
  ),
  constraint tickets_page_no_check check ((page_no >= 1))
) TABLESPACE pg_default;

create index IF not exists tickets_pins_idx on public.tickets using btree (revision_id, page_no) TABLESPACE pg_default;

create index IF not exists tickets_tasklist_idx on public.tickets using btree (assignee_id, status, due_date) TABLESPACE pg_default;

create index IF not exists tickets_creator_idx on public.tickets using btree (creator_id) TABLESPACE pg_default;

create trigger tickets_set_updated_at BEFORE
update on tickets for EACH row
execute FUNCTION set_updated_at ();

create table public.comments (
  comment_id uuid not null default gen_random_uuid (),
  ticket_id uuid not null,
  author_id uuid not null,
  body character varying(2000) not null,
  created_at timestamp with time zone not null default now(),
  constraint comments_pkey primary key (comment_id),
  constraint comments_author_id_fkey foreign KEY (author_id) references users (user_id) on delete RESTRICT,
  constraint comments_ticket_id_fkey foreign KEY (ticket_id) references tickets (ticket_id) on delete RESTRICT,
  constraint comments_body_check check ((btrim((body)::text) <> ''::text))
) TABLESPACE pg_default;

create index IF not exists comments_ticket_idx on public.comments using btree (ticket_id, created_at) TABLESPACE pg_default;

create index IF not exists comments_author_idx on public.comments using btree (author_id) TABLESPACE pg_default;
ALTER TABLE public.roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.users ENABLE ROW LEVEL SECURITY;

create table public.project_memberships (
  project_id uuid not null,
  user_id uuid not null,
  added_at timestamp with time zone not null default now(),
  constraint project_memberships_pkey primary key (project_id, user_id),
  constraint project_memberships_project_id_fkey foreign KEY (project_id) references projects (project_id) on delete CASCADE,
  constraint project_memberships_user_id_fkey foreign KEY (user_id) references users (user_id) on delete RESTRICT
) TABLESPACE pg_default;

create index IF not exists project_memberships_user_idx on public.project_memberships using btree (user_id) TABLESPACE pg_default;
ALTER TABLE public.project_memberships ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.projects ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.drawings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.drawing_revisions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tickets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.comments ENABLE ROW LEVEL SECURITY;
GRANT ALL ON ALL TABLES IN SCHEMA public TO anon, authenticated;

-- Minimal stand-in for Supabase Storage (schema "storage"), local tests only.
CREATE SCHEMA storage;
CREATE TABLE storage.buckets (id text PRIMARY KEY, name text NOT NULL, public boolean DEFAULT false, file_size_limit bigint, allowed_mime_types text[], created_at timestamptz DEFAULT now());
CREATE TABLE storage.objects (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), bucket_id text REFERENCES storage.buckets(id), name text NOT NULL, owner uuid,
  owner_id text, metadata jsonb, created_at timestamptz DEFAULT now(), UNIQUE (bucket_id, name));
CREATE FUNCTION storage.foldername(name text) RETURNS text[] LANGUAGE sql IMMUTABLE AS $$
  SELECT (pg_catalog.string_to_array(name, '/'))[1:pg_catalog.array_length(pg_catalog.string_to_array(name, '/'), 1) - 1]
$$;
ALTER TABLE storage.objects ENABLE ROW LEVEL SECURITY;
GRANT USAGE ON SCHEMA storage TO anon, authenticated;
GRANT ALL ON storage.objects TO anon, authenticated;
GRANT SELECT ON storage.buckets TO anon, authenticated;
GRANT EXECUTE ON FUNCTION storage.foldername(text) TO anon, authenticated;

-- The live project already has the SDD security_audit table (no detail column,
-- five actions). Phase 3 reuses and extends it.
CREATE TABLE public.security_audit (
  audit_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_id uuid NOT NULL REFERENCES public.users (user_id) ON DELETE RESTRICT,
  action varchar(40) NOT NULL CHECK (action IN ('ROLE_ASSIGNED','USER_DEACTIVATED','PROJECT_CREATED','MEMBER_ADDED','PROJECT_ARCHIVED')),
  target_type varchar(30) NOT NULL CHECK (target_type IN ('user','project')),
  target_id uuid NOT NULL,
  occurred_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.security_audit ENABLE ROW LEVEL SECURITY;

-- The live project already has a "drawings" bucket (settings unknown, assume public).
INSERT INTO storage.buckets (id, name, public) VALUES ('drawings', 'drawings', true);

-- The live project already has these SDD tables (empty, no policies).
CREATE TYPE public.markup_kind AS ENUM ('Freehand', 'Shape', 'Text');
CREATE TYPE public.media_kind AS ENUM ('Photo', 'Video');
CREATE TABLE public.markups (
  markup_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  ticket_id uuid NOT NULL REFERENCES public.tickets (ticket_id) ON DELETE RESTRICT,
  author_id uuid NOT NULL REFERENCES public.users (user_id) ON DELETE RESTRICT,
  kind public.markup_kind NOT NULL,
  layer_name varchar(60) NOT NULL DEFAULT 'Default' CHECK (btrim(layer_name) <> ''),
  geometry jsonb NOT NULL CHECK (jsonb_typeof(geometry) = 'object' AND pg_column_size(geometry) <= 65536),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE public.media (
  media_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  ticket_id uuid NOT NULL REFERENCES public.tickets (ticket_id) ON DELETE RESTRICT,
  uploaded_by uuid NOT NULL REFERENCES public.users (user_id) ON DELETE RESTRICT,
  storage_key varchar(512) NOT NULL UNIQUE,
  media_type public.media_kind NOT NULL,
  mime_type varchar(64) NOT NULL CHECK (mime_type IN ('image/jpeg','image/png','image/heic','video/mp4','video/quicktime')),
  file_name varchar(255) NOT NULL CHECK (btrim(file_name) <> ''),
  size_bytes bigint NOT NULL CHECK (size_bytes > 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK ((media_type = 'Photo' AND mime_type LIKE 'image/%' AND size_bytes <= 10485760) OR (media_type = 'Video' AND mime_type LIKE 'video/%' AND size_bytes <= 104857600))
);
CREATE TABLE public.ticket_activity (
  activity_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  ticket_id uuid NOT NULL REFERENCES public.tickets (ticket_id) ON DELETE RESTRICT,
  actor_id uuid NOT NULL REFERENCES public.users (user_id) ON DELETE RESTRICT,
  old_status public.ticket_status,
  new_status public.ticket_status NOT NULL,
  occurred_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.markups ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.media ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ticket_activity ENABLE ROW LEVEL SECURITY;
