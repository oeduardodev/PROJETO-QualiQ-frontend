-- Personal BI dashboards. Data stays in its original module tables and keeps
-- those tables' tenant and module RLS policies.
UPDATE public.module_catalog
SET name = 'Métricas', implemented = true
WHERE id = 'custom_dashboards';

INSERT INTO public.establishment_modules (establishment_id, module_id, enabled)
VALUES ('00000000-0000-4000-8000-000000000001', 'custom_dashboards', true)
ON CONFLICT (establishment_id, module_id) DO NOTHING;
UPDATE public.profiles SET module_access = array_append(module_access, 'custom_dashboards')
WHERE role <> 'implantacao' AND custom_role_id IS NULL
  AND NOT ('custom_dashboards' = ANY(module_access));
UPDATE public.profiles SET edit_access = array_append(edit_access, 'metricas')
WHERE role <> 'implantacao' AND custom_role_id IS NULL
  AND NOT ('metricas' = ANY(edit_access));

CREATE OR REPLACE FUNCTION public.user_can_edit(p_page text)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = auth.uid()
    AND p.is_active AND p.role <> 'implantacao' AND p_page = ANY(p.edit_access)
    AND public.establishment_has_module(
      CASE WHEN p_page = 'helpdesk' THEN 'helpdesk'
      WHEN p_page = 'metricas' THEN 'custom_dashboards'
      WHEN p_page IN ('valor','dimensoes') THEN 'strategy'
      WHEN p_page LIKE 'indicadores/%' THEN 'indicators'
      WHEN p_page LIKE 'processos/slas/%' THEN 'slas'
      WHEN p_page LIKE 'processos/%' THEN 'processes'
      WHEN p_page LIKE 'riscos/%' THEN 'risks'
      WHEN p_page LIKE 'documentos/%' THEN 'documents'
      WHEN p_page LIKE 'incidentes/%' THEN 'incidents'
      WHEN p_page LIKE 'educacao/%' THEN 'education'
      WHEN p_page LIKE 'pesquisas/%' THEN 'surveys'
      WHEN p_page LIKE 'auditorias/%' THEN 'audits'
      WHEN p_page LIKE 'formularios/%' THEN 'form_builder'
      WHEN p_page = 'planos-acao' THEN 'action_plans'
      WHEN p_page = 'usuarios' THEN 'users' ELSE p_page END));
$$;

CREATE TABLE public.metrics_dashboards (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  establishment_id uuid NOT NULL DEFAULT public.current_establishment_id()
    REFERENCES public.establishments(id) ON DELETE CASCADE,
  owner_id uuid NOT NULL DEFAULT auth.uid() REFERENCES public.profiles(id) ON DELETE CASCADE,
  title text NOT NULL CHECK (length(btrim(title)) BETWEEN 2 AND 100),
  widgets jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (
    jsonb_typeof(widgets) = 'array' AND jsonb_array_length(widgets) <= 40
    AND octet_length(widgets::text) <= 65536
  ),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX metrics_dashboards_owner_idx
  ON public.metrics_dashboards(establishment_id, owner_id, updated_at DESC);

ALTER TABLE public.metrics_dashboards ENABLE ROW LEVEL SECURITY;
CREATE POLICY metrics_dashboards_read ON public.metrics_dashboards
  FOR SELECT TO authenticated
  USING (
    establishment_id = public.current_establishment_id()
    AND owner_id = auth.uid()
    AND public.user_has_module_access('custom_dashboards')
  );
CREATE POLICY metrics_dashboards_insert ON public.metrics_dashboards
  FOR INSERT TO authenticated
  WITH CHECK (
    establishment_id = public.current_establishment_id()
    AND owner_id = auth.uid()
    AND public.user_has_module_access('custom_dashboards')
    AND public.user_can_edit('metricas')
  );
CREATE POLICY metrics_dashboards_update ON public.metrics_dashboards
  FOR UPDATE TO authenticated
  USING (
    establishment_id = public.current_establishment_id()
    AND owner_id = auth.uid()
    AND public.user_has_module_access('custom_dashboards')
    AND public.user_can_edit('metricas')
  )
  WITH CHECK (
    establishment_id = public.current_establishment_id()
    AND owner_id = auth.uid()
    AND public.user_has_module_access('custom_dashboards')
    AND public.user_can_edit('metricas')
  );
CREATE POLICY metrics_dashboards_delete ON public.metrics_dashboards
  FOR DELETE TO authenticated
  USING (
    establishment_id = public.current_establishment_id()
    AND owner_id = auth.uid()
    AND public.user_has_module_access('custom_dashboards')
    AND public.user_can_edit('metricas')
  );

CREATE TRIGGER metrics_dashboards_tenant_guard BEFORE INSERT OR UPDATE
  ON public.metrics_dashboards FOR EACH ROW EXECUTE FUNCTION public.enforce_tenant_row();
CREATE TRIGGER metrics_dashboards_updated BEFORE UPDATE
  ON public.metrics_dashboards FOR EACH ROW EXECUTE FUNCTION public.update_updated_at();
REVOKE ALL ON public.metrics_dashboards FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.metrics_dashboards TO authenticated;
