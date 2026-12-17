-- Banco de Horas do módulo de Intercorrências
-- Executar no Supabase local como supabase_admin.
-- Todas as movimentações são imutáveis pela interface; saldo é a soma do extrato.

BEGIN;

CREATE TABLE IF NOT EXISTS public.gestao_rh_banco_horas_movimentos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  servidor_id uuid NOT NULL REFERENCES public.gestao_rh_servidores(id) ON DELETE RESTRICT,
  setor_id uuid NOT NULL REFERENCES public.setores(id) ON DELETE RESTRICT,
  categoria text NOT NULL CHECK (categoria IN ('devedoras', 'compensacao')),
  tipo_movimento text NOT NULL CHECK (
    tipo_movimento IN (
      'lancamento_manual_divida',
      'lancamento_manual_compensacao',
      'reposicao',
      'horas_a_compensar'
    )
  ),
  minutos integer NOT NULL CHECK (minutos <> 0),
  observacao text NOT NULL CHECK (btrim(observacao) <> ''),
  intercorrencia_id uuid REFERENCES public.gestao_rh_intercorrencias_externas(id) ON DELETE RESTRICT,
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (
    (categoria = 'devedoras' AND tipo_movimento = 'lancamento_manual_divida' AND minutos > 0)
    OR (categoria = 'devedoras' AND tipo_movimento = 'reposicao' AND minutos < 0)
    OR (categoria = 'compensacao' AND tipo_movimento = 'lancamento_manual_compensacao' AND minutos > 0)
    OR (categoria = 'compensacao' AND tipo_movimento = 'horas_a_compensar' AND minutos > 0)
  )
);

CREATE INDEX IF NOT EXISTS gestao_rh_banco_horas_servidor_data_idx
  ON public.gestao_rh_banco_horas_movimentos (servidor_id, created_at DESC);
CREATE INDEX IF NOT EXISTS gestao_rh_banco_horas_setor_idx
  ON public.gestao_rh_banco_horas_movimentos (setor_id, servidor_id);
CREATE UNIQUE INDEX IF NOT EXISTS gestao_rh_banco_horas_intercorrencia_unique
  ON public.gestao_rh_banco_horas_movimentos (intercorrencia_id)
  WHERE intercorrencia_id IS NOT NULL;

-- Importa automaticamente créditos de horas a compensar já aceitos antes da implantação.
-- Reposições antigas não são abatidas aqui: o saldo inicial devedor deve ser lançado
-- manualmente já considerando as reposições anteriores, para não duplicar abatimentos.
INSERT INTO public.gestao_rh_banco_horas_movimentos (
  servidor_id, setor_id, categoria, tipo_movimento, minutos,
  observacao, intercorrencia_id, created_by, created_at
)
SELECT
  r.servidor_id,
  r.setor_id,
  'compensacao',
  'horas_a_compensar',
  r.minutos_calculados,
  'Importação do histórico: horas a compensar aceitas em ' || to_char(r.data_referencia, 'DD/MM/YYYY'),
  r.id,
  r.conferido_por,
  coalesce(r.conferido_em, r.updated_at, r.created_at)
FROM public.gestao_rh_intercorrencias_externas r
WHERE r.status_conferencia = 'Conferido'
  AND r.natureza_horas = 'credito'
  AND r.minutos_calculados > 0
  AND NOT EXISTS (
    SELECT 1
    FROM public.gestao_rh_banco_horas_movimentos m
    WHERE m.intercorrencia_id = r.id
  );

ALTER TABLE public.gestao_rh_banco_horas_movimentos ENABLE ROW LEVEL SECURITY;

GRANT SELECT ON public.gestao_rh_banco_horas_movimentos TO authenticated;
GRANT ALL ON public.gestao_rh_banco_horas_movimentos TO service_role;

DROP POLICY IF EXISTS "gestao rh banco horas leitura por lotacao" ON public.gestao_rh_banco_horas_movimentos;
CREATE POLICY "gestao rh banco horas leitura por lotacao"
ON public.gestao_rh_banco_horas_movimentos
FOR SELECT TO authenticated
USING (
  public.usuario_ativo(auth.uid())
  AND public.usuario_pode_acessar_modulo('rh_intercorrencias')
  AND (
    public.gestao_rh_usuario_eh_rh()
    OR setor_id = public.current_user_setor_id()
  )
);

CREATE OR REPLACE FUNCTION public.gestao_rh_banco_horas_lancar_manual(
  p_servidor_id uuid,
  p_categoria text,
  p_horas integer,
  p_minutos integer,
  p_observacao text
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_servidor public.gestao_rh_servidores%ROWTYPE;
  v_total_minutos integer;
  v_movimento_id uuid;
  v_tipo text;
BEGIN
  IF auth.uid() IS NULL
     OR NOT public.usuario_ativo(auth.uid())
     OR NOT public.usuario_pode_acessar_modulo('rh_intercorrencias') THEN
    RAISE EXCEPTION 'Usuário sem autorização para movimentar o banco de horas.';
  END IF;

  IF p_categoria IS NULL OR p_categoria NOT IN ('devedoras', 'compensacao') THEN
    RAISE EXCEPTION 'Selecione uma categoria válida para o lançamento.';
  END IF;

  IF p_horas IS NULL OR p_minutos IS NULL
     OR p_horas < 0 OR p_horas > 10000
     OR p_minutos < 0 OR p_minutos > 59 THEN
    RAISE EXCEPTION 'Informe horas e minutos válidos.';
  END IF;

  v_total_minutos := (p_horas * 60) + p_minutos;
  IF v_total_minutos <= 0 THEN
    RAISE EXCEPTION 'A quantidade lançada deve ser maior que zero.';
  END IF;

  IF length(btrim(coalesce(p_observacao, ''))) < 5
     OR length(btrim(p_observacao)) > 1000 THEN
    RAISE EXCEPTION 'Informe uma observação entre 5 e 1.000 caracteres.';
  END IF;

  SELECT * INTO v_servidor
  FROM public.gestao_rh_servidores
  WHERE id = p_servidor_id
    AND ativo = true
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Servidor ativo não encontrado.';
  END IF;

  IF NOT public.gestao_rh_usuario_eh_rh()
     AND v_servidor.setor_id <> public.current_user_setor_id() THEN
    RAISE EXCEPTION 'Você só pode lançar horas para servidores da sua lotação.';
  END IF;

  v_tipo := CASE
    WHEN p_categoria = 'devedoras' THEN 'lancamento_manual_divida'
    ELSE 'lancamento_manual_compensacao'
  END;

  INSERT INTO public.gestao_rh_banco_horas_movimentos (
    servidor_id, setor_id, categoria, tipo_movimento, minutos, observacao, created_by
  ) VALUES (
    v_servidor.id, v_servidor.setor_id, p_categoria, v_tipo,
    v_total_minutos, btrim(p_observacao), auth.uid()
  )
  RETURNING id INTO v_movimento_id;

  RETURN v_movimento_id;
END;
$$;

REVOKE ALL ON FUNCTION public.gestao_rh_banco_horas_lancar_manual(uuid, text, integer, integer, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.gestao_rh_banco_horas_lancar_manual(uuid, text, integer, integer, text) TO authenticated;

-- A conferência e a movimentação correspondente ocorrem na mesma transação.
-- Reposição quita horas devedoras; Horas a compensar alimenta saldo para folga futura.
CREATE OR REPLACE FUNCTION public.gestao_rh_conferir_intercorrencia(
  p_registro_id uuid,
  p_aceita boolean,
  p_justificativa text DEFAULT NULL
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_registro public.gestao_rh_intercorrencias_externas%ROWTYPE;
  v_status text;
  v_justificativa text;
  v_saldo_devedor integer;
BEGIN
  IF auth.uid() IS NULL
     OR NOT public.usuario_ativo(auth.uid())
     OR NOT public.usuario_pode_acessar_modulo('rh_intercorrencias') THEN
    RAISE EXCEPTION 'Usuário sem autorização para conferir intercorrências.';
  END IF;

  SELECT * INTO v_registro
  FROM public.gestao_rh_intercorrencias_externas
  WHERE id = p_registro_id
  FOR UPDATE;

  IF NOT FOUND
     OR public.gestao_rh_usuario_eh_rh()
     OR v_registro.setor_id <> public.current_user_setor_id() THEN
    RAISE EXCEPTION 'Registro não encontrado para a lotação do usuário.';
  END IF;

  IF v_registro.status_conferencia <> 'Pendente de conferência' THEN
    RAISE EXCEPTION 'Este registro já foi conferido ou não aceito.';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.gestao_rh_competencias c
    WHERE c.setor_id = v_registro.setor_id
      AND c.competencia = v_registro.competencia
      AND c.encerrada = true
  ) THEN
    RAISE EXCEPTION 'A competência já foi encerrada. Procure o RH para orientação.';
  END IF;

  IF NOT p_aceita AND length(btrim(coalesce(p_justificativa, ''))) < 10 THEN
    RAISE EXCEPTION 'Informe uma justificativa de pelo menos 10 caracteres para o não aceite.';
  END IF;

  IF p_aceita AND v_registro.natureza_horas = 'reposicao' THEN
    PERFORM 1
    FROM public.gestao_rh_servidores
    WHERE id = v_registro.servidor_id
    FOR UPDATE;

    SELECT coalesce(sum(m.minutos), 0)::integer
    INTO v_saldo_devedor
    FROM public.gestao_rh_banco_horas_movimentos m
    WHERE m.servidor_id = v_registro.servidor_id
      AND m.categoria = 'devedoras';

    IF v_saldo_devedor < v_registro.minutos_calculados THEN
      RAISE EXCEPTION
        'Saldo de horas devedoras insuficiente. Saldo atual: % minuto(s); reposição informada: % minuto(s). Registre ou confira as horas devedoras antes de aceitar.',
        v_saldo_devedor, v_registro.minutos_calculados;
    END IF;

    INSERT INTO public.gestao_rh_banco_horas_movimentos (
      servidor_id, setor_id, categoria, tipo_movimento, minutos,
      observacao, intercorrencia_id, created_by
    ) VALUES (
      v_registro.servidor_id, v_registro.setor_id, 'devedoras', 'reposicao',
      -v_registro.minutos_calculados,
      'Reposição aceita na intercorrência de ' || to_char(v_registro.data_referencia, 'DD/MM/YYYY'),
      v_registro.id, auth.uid()
    );
  ELSIF p_aceita AND v_registro.natureza_horas = 'credito' THEN
    PERFORM 1
    FROM public.gestao_rh_servidores
    WHERE id = v_registro.servidor_id
    FOR UPDATE;

    INSERT INTO public.gestao_rh_banco_horas_movimentos (
      servidor_id, setor_id, categoria, tipo_movimento, minutos,
      observacao, intercorrencia_id, created_by
    ) VALUES (
      v_registro.servidor_id, v_registro.setor_id, 'compensacao', 'horas_a_compensar',
      v_registro.minutos_calculados,
      'Horas a compensar aceitas na intercorrência de ' || to_char(v_registro.data_referencia, 'DD/MM/YYYY'),
      v_registro.id, auth.uid()
    );
  END IF;

  v_status := CASE WHEN p_aceita THEN 'Conferido' ELSE 'Não aceito' END;
  v_justificativa := CASE WHEN p_aceita THEN NULL ELSE btrim(p_justificativa) END;

  UPDATE public.gestao_rh_intercorrencias_externas
  SET status_conferencia = v_status,
      justificativa_nao_aceite = v_justificativa,
      conferido_por = auth.uid(),
      conferido_em = now(),
      servidor_comunicado = false,
      servidor_comunicado_em = NULL,
      updated_at = now()
  WHERE id = p_registro_id;
END;
$$;

REVOKE ALL ON FUNCTION public.gestao_rh_conferir_intercorrencia(uuid, boolean, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.gestao_rh_conferir_intercorrencia(uuid, boolean, text) TO authenticated;

COMMIT;
