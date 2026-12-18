-- Permite que administradores ativos gerenciem a estrutura de setores via cliente autenticado.
-- A leitura continua sujeita à política já existente; exclusão física permanece bloqueada.
BEGIN;
GRANT INSERT, UPDATE ON public.setores TO authenticated;

DROP POLICY IF EXISTS "admins insert sectors" ON public.setores;
CREATE POLICY "admins insert sectors" ON public.setores
FOR INSERT TO authenticated
WITH CHECK (
  public.usuario_ativo(auth.uid())
  AND public.has_role(auth.uid(), 'admin'::public.app_role)
);

DROP POLICY IF EXISTS "admins update sectors" ON public.setores;
CREATE POLICY "admins update sectors" ON public.setores
FOR UPDATE TO authenticated
USING (
  public.usuario_ativo(auth.uid())
  AND public.has_role(auth.uid(), 'admin'::public.app_role)
)
WITH CHECK (
  public.usuario_ativo(auth.uid())
  AND public.has_role(auth.uid(), 'admin'::public.app_role)
);
COMMIT;
