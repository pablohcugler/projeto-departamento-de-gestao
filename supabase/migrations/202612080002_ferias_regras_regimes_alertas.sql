-- Complementos da Gestão de Férias: regime jurídico, histórico, alertas e regras configuráveis.
BEGIN;

ALTER TABLE public.servidores_ferias
  ADD COLUMN IF NOT EXISTS regime_juridico text
    CHECK (regime_juridico IS NULL OR regime_juridico IN ('CLT', 'Estatutário')),
  ADD COLUMN IF NOT EXISTS cbo text,
  ADD COLUMN IF NOT EXISTS periodo_aquisitivo_inicio date,
  ADD COLUMN IF NOT EXISTS ultimo_gozo_inicio date,
  ADD COLUMN IF NOT EXISTS ultimo_gozo_fim date,
  ADD CONSTRAINT servidores_ferias_ultimo_gozo_check
    CHECK (ultimo_gozo_inicio IS NULL OR ultimo_gozo_fim IS NULL OR ultimo_gozo_fim >= ultimo_gozo_inicio);

ALTER TABLE public.ferias_servidores
  ADD COLUMN IF NOT EXISTS periodo_desejado_inicio date,
  ADD COLUMN IF NOT EXISTS periodo_desejado_fim date,
  ADD COLUMN IF NOT EXISTS adiantamento_13o boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS dias_abono_pecuniario integer NOT NULL DEFAULT 0
    CHECK (dias_abono_pecuniario >= 0 AND dias_abono_pecuniario <= 10);

-- Regras são editáveis pelo administrador; os valores iniciais são parâmetros de sistema,
-- não substituem a conferência do estatuto municipal e dos instrumentos aplicáveis.
CREATE TABLE IF NOT EXISTS public.ferias_regras_regime (
  regime_juridico text PRIMARY KEY CHECK (regime_juridico IN ('CLT', 'Estatutário')),
  meses_periodo_aquisitivo integer NOT NULL DEFAULT 12 CHECK (meses_periodo_aquisitivo BETWEEN 1 AND 36),
  dias_direito_padrao integer NOT NULL DEFAULT 30 CHECK (dias_direito_padrao BETWEEN 1 AND 60),
  permitir_parcelamento boolean NOT NULL DEFAULT false,
  maximo_parcelas integer NOT NULL DEFAULT 1 CHECK (maximo_parcelas BETWEEN 1 AND 12),
  minimo_dias_parcela integer NOT NULL DEFAULT 1 CHECK (minimo_dias_parcela BETWEEN 1 AND 60),
  permitir_abono_pecuniario boolean NOT NULL DEFAULT false,
  dias_abono_maximo integer NOT NULL DEFAULT 10 CHECK (dias_abono_maximo BETWEEN 0 AND 30),
  permitir_adiantamento_13o boolean NOT NULL DEFAULT false,
  dias_alerta_vencimento integer NOT NULL DEFAULT 60 CHECK (dias_alerta_vencimento BETWEEN 1 AND 365),
  regras_adicionais text,
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid REFERENCES auth.users(id) ON DELETE SET NULL
);

INSERT INTO public.ferias_regras_regime (regime_juridico)
VALUES ('CLT'), ('Estatutário')
ON CONFLICT (regime_juridico) DO NOTHING;

ALTER TABLE public.ferias_regras_regime ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.ferias_regras_regime TO authenticated;
GRANT ALL ON public.ferias_regras_regime TO service_role;

DROP POLICY IF EXISTS "usuarios consultam regras de ferias" ON public.ferias_regras_regime;
CREATE POLICY "usuarios consultam regras de ferias"
ON public.ferias_regras_regime FOR SELECT TO authenticated
USING (
  public.usuario_ativo(auth.uid())
  AND (
    public.usuario_pode_acessar_modulo('gestao_ferias')
    OR public.has_role(auth.uid(), 'admin'::public.app_role)
  )
);

DROP POLICY IF EXISTS "admins gerenciam regras de ferias" ON public.ferias_regras_regime;
CREATE POLICY "admins gerenciam regras de ferias"
ON public.ferias_regras_regime FOR ALL TO authenticated
USING (
  public.usuario_ativo(auth.uid())
  AND public.has_role(auth.uid(), 'admin'::public.app_role)
)
WITH CHECK (
  public.usuario_ativo(auth.uid())
  AND public.has_role(auth.uid(), 'admin'::public.app_role)
);

-- O Transporte Sanitário só pode consultar/registrar férias de servidores marcados como motoristas,
-- inclusive quando o usuário tiver perfil de administrador.
DROP POLICY IF EXISTS "usuarios consultam ferias conforme lotacao" ON public.ferias_servidores;
CREATE POLICY "usuarios consultam ferias conforme lotacao"
ON public.ferias_servidores FOR SELECT TO authenticated
USING (
  public.usuario_ativo(auth.uid())
  AND public.usuario_pode_acessar_modulo('gestao_ferias')
  AND EXISTS (
    SELECT 1
    FROM public.servidores_ferias sf
    WHERE sf.id = ferias_servidores.servidor_id
      AND (
        NOT EXISTS (
          SELECT 1 FROM public.user_profiles up
          JOIN public.setores s ON s.id = up.setor_id
          WHERE up.user_id = auth.uid()
            AND lower(trim(s.nome)) = lower('Transporte Sanitário')
        )
        OR sf.motorista = true
      )
  )
);

DROP POLICY IF EXISTS "usuarios gerenciam ferias conforme lotacao" ON public.ferias_servidores;
CREATE POLICY "usuarios gerenciam ferias conforme lotacao"
ON public.ferias_servidores FOR ALL TO authenticated
USING (
  public.usuario_ativo(auth.uid())
  AND public.usuario_pode_acessar_modulo('gestao_ferias')
  AND EXISTS (
    SELECT 1
    FROM public.servidores_ferias sf
    WHERE sf.id = ferias_servidores.servidor_id
      AND (
        NOT EXISTS (
          SELECT 1 FROM public.user_profiles up
          JOIN public.setores s ON s.id = up.setor_id
          WHERE up.user_id = auth.uid()
            AND lower(trim(s.nome)) = lower('Transporte Sanitário')
        )
        OR sf.motorista = true
      )
  )
)
WITH CHECK (
  public.usuario_ativo(auth.uid())
  AND public.usuario_pode_acessar_modulo('gestao_ferias')
  AND EXISTS (
    SELECT 1
    FROM public.servidores_ferias sf
    WHERE sf.id = ferias_servidores.servidor_id
      AND (
        NOT EXISTS (
          SELECT 1 FROM public.user_profiles up
          JOIN public.setores s ON s.id = up.setor_id
          WHERE up.user_id = auth.uid()
            AND lower(trim(s.nome)) = lower('Transporte Sanitário')
        )
        OR sf.motorista = true
      )
  )
);

-- Quando um gozo é concluído, atualiza o último período usufruído no cadastro funcional.
CREATE OR REPLACE FUNCTION public.atualizar_ultimo_gozo_ferias()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_servidor_id uuid;
BEGIN
  v_servidor_id := COALESCE(NEW.servidor_id, OLD.servidor_id);
  UPDATE public.servidores_ferias sf
  SET
    ultimo_gozo_inicio = (
      SELECT f.inicio FROM public.ferias_servidores f
      WHERE f.servidor_id = v_servidor_id AND f.status = 'Concluída'
      ORDER BY f.fim DESC, f.inicio DESC LIMIT 1
    ),
    ultimo_gozo_fim = (
      SELECT f.fim FROM public.ferias_servidores f
      WHERE f.servidor_id = v_servidor_id AND f.status = 'Concluída'
      ORDER BY f.fim DESC, f.inicio DESC LIMIT 1
    ),
    updated_at = now()
  WHERE sf.id = v_servidor_id;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS ferias_atualiza_ultimo_gozo ON public.ferias_servidores;
CREATE TRIGGER ferias_atualiza_ultimo_gozo
AFTER INSERT OR UPDATE OF status, inicio, fim OR DELETE
ON public.ferias_servidores
FOR EACH ROW EXECUTE FUNCTION public.atualizar_ultimo_gozo_ferias();

COMMIT;
