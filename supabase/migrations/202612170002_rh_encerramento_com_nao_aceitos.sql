BEGIN;

-- A competência pode ser encerrada quando todos os registros estiverem
-- conferidos ou formalmente não aceitos. A comunicação do não aceite
-- permanece disponível para registro, mas não bloqueia o encerramento.
CREATE OR REPLACE FUNCTION public.gestao_rh_encerrar_competencia(p_competencia date)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_setor_id uuid := public.current_user_setor_id();
BEGIN
  IF auth.uid() IS NULL OR NOT public.usuario_ativo(auth.uid())
     OR NOT public.usuario_pode_acessar_modulo('rh_intercorrencias')
     OR public.gestao_rh_usuario_eh_rh() THEN
    RAISE EXCEPTION 'Somente o usuário da unidade pode encerrar a própria competência.';
  END IF;

  IF p_competencia IS NULL OR extract(day from p_competencia) <> 1 THEN
    RAISE EXCEPTION 'Competência inválida.';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.gestao_rh_intercorrencias_externas r
    WHERE r.setor_id = v_setor_id
      AND r.competencia = p_competencia
      AND r.status_conferencia = 'Pendente de conferência'
  ) THEN
    RAISE EXCEPTION 'Existem registros pendentes de conferência.';
  END IF;

  INSERT INTO public.gestao_rh_competencias (setor_id, competencia, encerrada, encerrada_por, encerrada_em)
  VALUES (v_setor_id, p_competencia, true, auth.uid(), now())
  ON CONFLICT (setor_id, competencia)
  DO UPDATE SET encerrada = true, encerrada_por = auth.uid(), encerrada_em = now();
END;
$$;

REVOKE ALL ON FUNCTION public.gestao_rh_encerrar_competencia(date) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.gestao_rh_encerrar_competencia(date) TO authenticated;

COMMIT;
