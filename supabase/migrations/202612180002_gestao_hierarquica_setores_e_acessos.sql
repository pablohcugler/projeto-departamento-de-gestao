BEGIN;

ALTER TABLE public.setores
  ADD COLUMN IF NOT EXISTS parent_id uuid NULL REFERENCES public.setores(id),
  ADD COLUMN IF NOT EXISTS acesso_global boolean NOT NULL DEFAULT false;

ALTER TABLE public.user_profiles
  ADD COLUMN IF NOT EXISTS lotacao_setor_id uuid REFERENCES public.setores(id);

UPDATE public.user_profiles SET lotacao_setor_id = setor_id WHERE lotacao_setor_id IS NULL;

CREATE TABLE IF NOT EXISTS public.user_setores_acessos (
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  setor_id uuid NOT NULL REFERENCES public.setores(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid REFERENCES auth.users(id),
  PRIMARY KEY (user_id, setor_id)
);
ALTER TABLE public.user_setores_acessos ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.user_setores_acessos TO authenticated;
DROP POLICY IF EXISTS "user reads own sector grants or admin" ON public.user_setores_acessos;
CREATE POLICY "user reads own sector grants or admin" ON public.user_setores_acessos
FOR SELECT TO authenticated USING (user_id = auth.uid() OR public.has_role(auth.uid(),'admin'::public.app_role));
DROP POLICY IF EXISTS "admins manage sector grants" ON public.user_setores_acessos;
CREATE POLICY "admins manage sector grants" ON public.user_setores_acessos
FOR ALL TO authenticated USING (public.usuario_ativo(auth.uid()) AND public.has_role(auth.uid(),'admin'::public.app_role))
WITH CHECK (public.usuario_ativo(auth.uid()) AND public.has_role(auth.uid(),'admin'::public.app_role));

-- A lotação original permanece autorizada; demais setores são concedidos pelo administrador.
INSERT INTO public.user_setores_acessos(user_id,setor_id)
SELECT user_id, lotacao_setor_id FROM public.user_profiles
ON CONFLICT DO NOTHING;

CREATE OR REPLACE FUNCTION public.usuario_pode_acessar_setor(p_setor_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
 SELECT auth.uid() IS NOT NULL AND EXISTS (
   SELECT 1 FROM public.user_profiles p
   WHERE p.user_id=auth.uid() AND p.suspenso=false AND (
     public.has_role(auth.uid(),'admin'::public.app_role)
     OR EXISTS (
       WITH RECURSIVE ancestrais AS (
         SELECT s.id,s.parent_id FROM public.setores s WHERE s.id=p_setor_id
         UNION ALL
         SELECT pai.id,pai.parent_id FROM public.setores pai JOIN ancestrais a ON a.parent_id=pai.id
       )
       SELECT 1 FROM ancestrais a
       JOIN public.user_setores_acessos g ON g.setor_id=a.id
       WHERE g.user_id=auth.uid()
     )
   )
 )
$$;
REVOKE ALL ON FUNCTION public.usuario_pode_acessar_setor(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.usuario_pode_acessar_setor(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.trocar_setor_ativo(p_setor_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 IF auth.uid() IS NULL OR NOT public.usuario_ativo(auth.uid()) THEN
   RAISE EXCEPTION 'Usuário sem acesso ativo.';
 END IF;
 IF NOT public.usuario_pode_acessar_setor(p_setor_id) THEN
   RAISE EXCEPTION 'Você não possui autorização para acessar este setor.';
 END IF;
 IF NOT EXISTS (SELECT 1 FROM public.setores WHERE id=p_setor_id AND ativo=true) THEN
   RAISE EXCEPTION 'Setor indisponível.';
 END IF;
 UPDATE public.user_profiles SET setor_id=p_setor_id, updated_at=now() WHERE user_id=auth.uid();
 RETURN jsonb_build_object('setor_id',p_setor_id);
END;
$$;
REVOKE ALL ON FUNCTION public.trocar_setor_ativo(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.trocar_setor_ativo(uuid) TO authenticated;

COMMIT;
