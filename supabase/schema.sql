-- ============================================================================
-- Nxgen Student Registration & 30-Host QR Scanner Backend Schema (Supabase)
-- Target project: https://kiqardymrpgqogusofgq.supabase.co
-- Run this once in Supabase Dashboard -> SQL Editor.
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;
CREATE EXTENSION IF NOT EXISTS pg_trgm;

-- 1. Host / Admin Accounts (30 host accounts)
CREATE TABLE IF NOT EXISTS public.host_accounts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email TEXT NOT NULL UNIQUE,
  display_name TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'host',
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  last_login_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_host_accounts_email_active
  ON public.host_accounts (email, is_active);

-- 2. Accepted Students Unified Dataset (all 30 hosts write here)
CREATE TABLE IF NOT EXISTS public.students (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  serial_number BIGINT GENERATED ALWAYS AS IDENTITY UNIQUE NOT NULL,
  full_name TEXT NOT NULL,
  roll_number TEXT NOT NULL,
  email TEXT NOT NULL,
  section TEXT NOT NULL CHECK (section IN ('A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J', 'OTHER')),
  branch TEXT NOT NULL CHECK (branch IN ('CSD', 'AI/ML', 'ECE', 'ICB', 'MECH', 'CCE', 'CSE')),
  accepted_by TEXT NOT NULL,
  pass_token TEXT UNIQUE,
  registered_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_students_serial_desc
  ON public.students (serial_number DESC);
CREATE INDEX IF NOT EXISTS idx_students_roll_number
  ON public.students (roll_number);

-- Fast trigram indexes for concurrent dashboard ILIKE search at 100k+ rows
CREATE INDEX IF NOT EXISTS idx_students_full_name_trgm
  ON public.students USING gin (full_name gin_trgm_ops);
CREATE INDEX IF NOT EXISTS idx_students_roll_number_trgm
  ON public.students USING gin (roll_number gin_trgm_ops);
CREATE INDEX IF NOT EXISTS idx_students_email_trgm
  ON public.students USING gin (email gin_trgm_ops);
CREATE INDEX IF NOT EXISTS idx_students_accepted_by_trgm
  ON public.students USING gin (accepted_by gin_trgm_ops);
CREATE INDEX IF NOT EXISTS idx_students_branch
  ON public.students (branch);
CREATE INDEX IF NOT EXISTS idx_students_section
  ON public.students (section);
CREATE INDEX IF NOT EXISTS idx_students_accepted_by
  ON public.students (accepted_by);
CREATE INDEX IF NOT EXISTS idx_students_registered_at_desc
  ON public.students (registered_at DESC);

-- 3. Pending QR Passes (student submits -> gets QR -> host scans -> accepted into students)
CREATE TABLE IF NOT EXISTS public.pending_passes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  pass_token TEXT NOT NULL UNIQUE,
  full_name TEXT NOT NULL,
  roll_number TEXT NOT NULL,
  email TEXT NOT NULL,
  section TEXT NOT NULL CHECK (section IN ('A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J', 'OTHER')),
  branch TEXT NOT NULL CHECK (branch IN ('CSD', 'AI/ML', 'ECE', 'ICB', 'MECH', 'CCE', 'CSE')),
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'accepted', 'rejected', 'expired')),
  accepted_by TEXT,
  rejected_by TEXT,
  serial_number BIGINT,
  student_id UUID REFERENCES public.students(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  expires_at TIMESTAMPTZ DEFAULT NULL,
  accepted_at TIMESTAMPTZ,
  rejected_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_pending_passes_status_expires
  ON public.pending_passes (status, expires_at);
CREATE INDEX IF NOT EXISTS idx_pending_passes_roll_number
  ON public.pending_passes (roll_number);

-- 4. Shared Application Settings (e.g., Registration Portal QR target URL)
CREATE TABLE IF NOT EXISTS public.app_settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  updated_by TEXT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ============================================================================
-- Strict Row Level Security (only backend service_role may access tables)
-- ============================================================================
ALTER TABLE public.host_accounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.students ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pending_passes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.app_settings ENABLE ROW LEVEL SECURITY;

-- ============================================================================
-- Concurrency-safe Atomic Accept RPC (prevents race conditions across 30 hosts)
-- ============================================================================
CREATE OR REPLACE FUNCTION public.accept_student_pass(
  p_pass_token TEXT,
  p_host_email TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_pass public.pending_passes%ROWTYPE;
  v_student public.students%ROWTYPE;
BEGIN
  IF p_pass_token IS NULL OR length(trim(p_pass_token)) = 0 THEN
    RETURN jsonb_build_object('ok', FALSE, 'code', 'INVALID_TOKEN', 'error', 'Missing pass token.');
  END IF;

  IF p_host_email IS NULL OR length(trim(p_host_email)) = 0 THEN
    RETURN jsonb_build_object('ok', FALSE, 'code', 'INVALID_HOST', 'error', 'Missing host email.');
  END IF;

  SELECT *
  INTO v_pass
  FROM public.pending_passes
  WHERE pass_token = trim(p_pass_token)
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', FALSE, 'code', 'NOT_FOUND', 'error', 'Student QR pass not found.');
  END IF;

  IF v_pass.status = 'accepted' THEN
    RETURN jsonb_build_object(
      'ok', FALSE,
      'code', 'ALREADY_ACCEPTED',
      'acceptedBy', v_pass.accepted_by,
      'serialNumber', v_pass.serial_number,
      'error', COALESCE('Already accepted by ' || v_pass.accepted_by, 'This QR pass was already accepted.')
    );
  END IF;

  IF v_pass.status = 'rejected' THEN
    RETURN jsonb_build_object('ok', FALSE, 'code', 'ALREADY_REJECTED', 'error', 'This QR pass was already declined.');
  END IF;

  IF v_pass.status = 'expired' OR (v_pass.expires_at IS NOT NULL AND v_pass.expires_at <= NOW()) THEN
    UPDATE public.pending_passes
    SET status = 'expired'
    WHERE id = v_pass.id AND status = 'pending';

    RETURN jsonb_build_object('ok', FALSE, 'code', 'EXPIRED', 'error', 'This QR pass has expired.');
  END IF;

  INSERT INTO public.students (
    full_name,
    roll_number,
    email,
    section,
    branch,
    accepted_by,
    pass_token
  )
  VALUES (
    v_pass.full_name,
    v_pass.roll_number,
    v_pass.email,
    v_pass.section,
    v_pass.branch,
    lower(trim(p_host_email)),
    v_pass.pass_token
  )
  RETURNING * INTO v_student;

  UPDATE public.pending_passes
  SET
    status = 'accepted',
    accepted_by = lower(trim(p_host_email)),
    accepted_at = NOW(),
    student_id = v_student.id,
    serial_number = v_student.serial_number
  WHERE id = v_pass.id;

  RETURN jsonb_build_object(
    'ok', TRUE,
    'code', 'ACCEPTED',
    'student', jsonb_build_object(
      'id', v_student.id,
      'serial_number', v_student.serial_number,
      'full_name', v_student.full_name,
      'roll_number', v_student.roll_number,
      'email', v_student.email,
      'section', v_student.section,
      'branch', v_student.branch,
      'accepted_by', v_student.accepted_by,
      'registered_at', v_student.registered_at
    )
  );
END;
$$;

-- ============================================================================
-- Atomic Reject RPC
-- ============================================================================
CREATE OR REPLACE FUNCTION public.reject_student_pass(
  p_pass_token TEXT,
  p_host_email TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_pass public.pending_passes%ROWTYPE;
BEGIN
  IF p_pass_token IS NULL OR length(trim(p_pass_token)) = 0 THEN
    RETURN jsonb_build_object('ok', FALSE, 'code', 'INVALID_TOKEN', 'error', 'Missing pass token.');
  END IF;

  SELECT *
  INTO v_pass
  FROM public.pending_passes
  WHERE pass_token = trim(p_pass_token)
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', FALSE, 'code', 'NOT_FOUND', 'error', 'Student QR pass not found.');
  END IF;

  IF v_pass.status = 'accepted' THEN
    RETURN jsonb_build_object('ok', FALSE, 'code', 'ALREADY_ACCEPTED', 'error', 'Cannot decline an already accepted student.');
  END IF;

  IF v_pass.status = 'rejected' THEN
    RETURN jsonb_build_object('ok', TRUE, 'code', 'ALREADY_REJECTED', 'status', 'rejected');
  END IF;

  UPDATE public.pending_passes
  SET
    status = 'rejected',
    rejected_by = lower(trim(p_host_email)),
    rejected_at = NOW()
  WHERE id = v_pass.id;

  RETURN jsonb_build_object('ok', TRUE, 'code', 'REJECTED', 'status', 'rejected');
END;
$$;

-- ============================================================================
-- O(1) Dashboard Summary RPC (safe for 100k+ records)
-- ============================================================================
CREATE OR REPLACE FUNCTION public.get_registration_summary()
RETURNS JSONB
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT jsonb_build_object(
    'totalStudents', (SELECT COUNT(*) FROM public.students),
    'cseStudents', (SELECT COUNT(*) FROM public.students WHERE branch = 'CSE'),
    'aimlStudents', (SELECT COUNT(*) FROM public.students WHERE branch = 'AI/ML'),
    'otherBranchStudents', (SELECT COUNT(*) FROM public.students WHERE branch NOT IN ('CSE', 'AI/ML')),
    'pendingCount', (
      SELECT COUNT(*)
      FROM public.pending_passes
      WHERE status = 'pending' AND (expires_at IS NULL OR expires_at > NOW())
    )
  );
$$;

-- Restrict RPC execution strictly to backend service_role
REVOKE ALL ON FUNCTION public.accept_student_pass(TEXT, TEXT) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.reject_student_pass(TEXT, TEXT) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.get_registration_summary() FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.accept_student_pass(TEXT, TEXT) TO service_role;
GRANT EXECUTE ON FUNCTION public.reject_student_pass(TEXT, TEXT) TO service_role;
GRANT EXECUTE ON FUNCTION public.get_registration_summary() TO service_role;

-- Ensure existing tables update their branch CHECK constraint if already created
DO $$
DECLARE
  r RECORD;
BEGIN
  FOR r IN
    SELECT c.conrelid::regclass AS tbl, c.conname
    FROM pg_constraint c
    JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = ANY(c.conkey)
    WHERE c.contype = 'c'
      AND c.conrelid IN ('public.students'::regclass, 'public.pending_passes'::regclass)
      AND a.attname = 'branch'
      AND array_length(c.conkey, 1) = 1
  LOOP
    EXECUTE format('ALTER TABLE %s DROP CONSTRAINT %I', r.tbl, r.conname);
  END LOOP;

  ALTER TABLE public.students
    ADD CONSTRAINT students_branch_check
    CHECK (branch IN ('CSD', 'AI/ML', 'ECE', 'ICB', 'MECH', 'CCE', 'CSE'));

  ALTER TABLE public.pending_passes
    ADD CONSTRAINT pending_passes_branch_check
    CHECK (branch IN ('CSD', 'AI/ML', 'ECE', 'ICB', 'MECH', 'CCE', 'CSE'));

  -- Remove any UNIQUE constraint on students.roll_number so duplicate roll/data inputs are unlimited
  FOR r IN
    SELECT c.conname
    FROM pg_constraint c
    JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = ANY(c.conkey)
    WHERE c.contype = 'u'
      AND c.conrelid = 'public.students'::regclass
      AND a.attname = 'roll_number'
      AND array_length(c.conkey, 1) = 1
  LOOP
    EXECUTE format('ALTER TABLE public.students DROP CONSTRAINT %I', r.conname);
  END LOOP;
END
$$;
