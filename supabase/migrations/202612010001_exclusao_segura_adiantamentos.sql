-- Exclusão definitiva de processos de adiantamento: somente criador ou administrador.
BEGIN;

CREATE OR REPLACE FUNCTION public.impedir_documento_nota_adiantamento_finalizado()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_finalizado boolean;
BEGIN
  IF current_setting('app.excluir_adiantamento', true) = '1' THEN
    IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
    RETURN NEW;
  END IF;

  IF TG_OP = 'DELETE' THEN
    SELECT a.finalizado INTO v_finalizado
    FROM public.adiantamentos a WHERE a.id = OLD.adiantamento_id FOR UPDATE;
  ELSE
    SELECT a.finalizado INTO v_finalizado
    FROM public.adiantamentos a WHERE a.id = NEW.adiantamento_id FOR UPDATE;
  END IF;

  IF v_finalizado IS TRUE THEN
    RAISE EXCEPTION 'Os documentos complementares não podem ser alterados após a finalização do adiantamento.';
  END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END;
$$;

DROP POLICY IF EXISTS "creator or admin deletes adiantamentos" ON public.adiantamentos;
CREATE POLICY "creator or admin deletes adiantamentos"
ON public.adiantamentos AS RESTRICTIVE
FOR DELETE TO authenticated
USING (
  user_id = auth.uid()
  OR public.has_role(auth.uid(), 'admin'::public.app_role)
);

CREATE OR REPLACE FUNCTION public.excluir_adiantamento(p_adiantamento_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id uuid;
BEGIN
  IF auth.uid() IS NULL OR NOT public.usuario_ativo(auth.uid()) THEN
    RAISE EXCEPTION 'Usuário não autenticado ou sem acesso ativo.';
  END IF;
  SELECT a.user_id INTO v_user_id
  FROM public.adiantamentos a
  WHERE a.id = p_adiantamento_id
  FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Processo de adiantamento não encontrado.'; END IF;
  IF v_user_id <> auth.uid()
     AND NOT public.has_role(auth.uid(), 'admin'::public.app_role) THEN
    RAISE EXCEPTION 'Somente o criador do processo ou um administrador pode excluí-lo.';
  END IF;

  PERFORM set_config('app.excluir_adiantamento', '1', true);
  DELETE FROM public.adiantamentos WHERE id = p_adiantamento_id;
  PERFORM set_config('app.excluir_adiantamento', '', true);
EXCEPTION WHEN OTHERS THEN
  PERFORM set_config('app.excluir_adiantamento', '', true);
  RAISE;
END;
$$;

REVOKE ALL ON FUNCTION public.excluir_adiantamento(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.excluir_adiantamento(uuid) FROM anon;
GRANT EXECUTE ON FUNCTION public.excluir_adiantamento(uuid) TO authenticated;

COMMENT ON FUNCTION public.excluir_adiantamento(uuid) IS
  'Exclusão definitiva de adiantamento, autorizada somente ao criador ou a administrador.';
COMMIT;
