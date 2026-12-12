-- Permite que o RH reabra uma competência encerrada por unidade, mantendo justificativa e autor.
BEGIN;

CREATE TABLE IF NOT EXISTS public.gestao_rh_competencias_reaberturas (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  setor_id uuid NOT NULL REFERENCES public.setores(id) ON DELETE RESTRICT,
  competencia date NOT NULL CHECK (extract(day FROM competencia) = 1),
  reaberta_por uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  justificativa text NOT NULL CHECK (length(btrim(justificativa)) >= 10),
  reaberta_em timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS gestao_rh_competencias_reaberturas_setor_competencia_idx
  ON public.gestao_rh_competencias_reaberturas (setor_id, competencia, reaberta_em DESC);

ALTER TABLE public.gestao_rh_competencias_reaberturas ENABLE ROW LEVEL SECURITY;
GRANT SELECT ON public.gestao_rh_competencias_reaberturas TO authenticated;

DROP POLICY IF EXISTS "gestao rh competencias reaberturas leitura" ON public.gestao_rh_competencias_reaberturas;
CREATE POLICY "gestao rh competencias reaberturas leitura"
ON public.gestao_rh_competencias_reaberturas
FOR SELECT TO authenticated
USING (
  public.usuario_ativo(auth.uid())
  AND public.usuario_pode_acessar_modulo('rh_intercorrencias')
  AND public.gestao_rh_usuario_eh_rh()
);

CREATE OR REPLACE FUNCTION public.gestao_rh_reabrir_competencia(
  p_setor_id uuid,
  p_competencia date,
  p_justificativa text
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_encerrada boolean;
BEGIN
  IF auth.uid() IS NULL
     OR NOT public.usuario_ativo(auth.uid())
     OR NOT public.usuario_pode_acessar_modulo('rh_intercorrencias')
     OR NOT public.gestao_rh_usuario_eh_rh() THEN
    RAISE EXCEPTION 'Somente o RH pode reabrir competências.';
  END IF;

  IF p_competencia IS NULL OR extract(day FROM p_competencia) <> 1 THEN
    RAISE EXCEPTION 'Competência inválida.';
  END IF;

  IF length(btrim(coalesce(p_justificativa, ''))) < 10
     OR length(btrim(p_justificativa)) > 1000 THEN
    RAISE EXCEPTION 'Informe uma justificativa entre 10 e 1.000 caracteres.';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM public.setores unidade
    JOIN public.setores raiz ON raiz.id = unidade.parent_id
    WHERE unidade.id = p_setor_id
      AND unidade.ativo = true
      AND raiz.nome = 'Atenção Primária'
  ) THEN
    RAISE EXCEPTION 'Unidade da Atenção Primária não encontrada.';
  END IF;

  SELECT encerrada
  INTO v_encerrada
  FROM public.gestao_rh_competencias
  WHERE setor_id = p_setor_id
    AND competencia = p_competencia
  FOR UPDATE;

  IF NOT FOUND OR v_encerrada IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'Esta competência não está encerrada para a unidade selecionada.';
  END IF;

  INSERT INTO public.gestao_rh_competencias_reaberturas (
    setor_id, competencia, reaberta_por, justificativa
  ) VALUES (
    p_setor_id, p_competencia, auth.uid(), btrim(p_justificativa)
  );

  UPDATE public.gestao_rh_competencias
  SET encerrada = false
  WHERE setor_id = p_setor_id
    AND competencia = p_competencia;
END;
$$;

REVOKE ALL ON FUNCTION public.gestao_rh_reabrir_competencia(uuid, date, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.gestao_rh_reabrir_competencia(uuid, date, text) TO authenticated;

COMMIT;
