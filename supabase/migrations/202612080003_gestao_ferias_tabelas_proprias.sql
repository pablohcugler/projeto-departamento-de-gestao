-- Gestão de Férias: tabelas próprias criadas pelo papel postgres.
-- As tabelas antigas servidores_ferias e ferias_servidores não são alteradas nem removidas.
BEGIN;

ALTER TABLE public.setor_permissoes_modulos
  DROP CONSTRAINT IF EXISTS setor_permissoes_modulos_modulo_check;
ALTER TABLE public.setor_permissoes_modulos
  ADD CONSTRAINT setor_permissoes_modulos_modulo_check
  CHECK (modulo IN (
    'pca', 'atas', 'contratos', 'oficios', 'adiantamentos',
    'escala_motoristas', 'gestao_ferias'
  ));

INSERT INTO public.setores (nome, ativo)
VALUES ('Transporte Sanitário', true)
ON CONFLICT (nome) DO UPDATE SET ativo = true;

INSERT INTO public.setor_permissoes_modulos (setor_id, modulo, permitido)
SELECT id, 'gestao_ferias', true
FROM public.setores
WHERE ativo = true
ON CONFLICT (setor_id, modulo)
DO UPDATE SET permitido = true, updated_at = now();

-- Transporte Sanitário acessa apenas Escala dos Motoristas e Gestão de Férias.
UPDATE public.setor_permissoes_modulos p
SET permitido = (p.modulo IN ('escala_motoristas', 'gestao_ferias')),
    updated_at = now()
FROM public.setores s
WHERE p.setor_id = s.id
  AND lower(trim(s.nome)) = lower('Transporte Sanitário');

CREATE OR REPLACE FUNCTION public.criar_permissoes_padrao_setor()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.setor_permissoes_modulos (setor_id, modulo, permitido)
  VALUES
    (NEW.id, 'pca', lower(trim(NEW.nome)) <> 'pronto atendimento' AND lower(trim(NEW.nome)) <> 'transporte sanitário'),
    (NEW.id, 'atas', lower(trim(NEW.nome)) <> 'pronto atendimento' AND lower(trim(NEW.nome)) <> 'transporte sanitário'),
    (NEW.id, 'contratos', lower(trim(NEW.nome)) <> 'pronto atendimento' AND lower(trim(NEW.nome)) <> 'transporte sanitário'),
    (NEW.id, 'oficios', lower(trim(NEW.nome)) <> 'pronto atendimento' AND lower(trim(NEW.nome)) <> 'transporte sanitário'),
    (NEW.id, 'adiantamentos', lower(trim(NEW.nome)) <> 'transporte sanitário'),
    (NEW.id, 'escala_motoristas', lower(trim(NEW.nome)) <> 'pronto atendimento'),
    (NEW.id, 'gestao_ferias', true)
  ON CONFLICT (setor_id, modulo) DO NOTHING;
  RETURN NEW;
END;
$$;

-- Nova tabela funcional: servidores.
CREATE TABLE IF NOT EXISTS public.gestao_ferias_servidores (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  nome text NOT NULL CHECK (btrim(nome) <> ''),
  matricula text,
  cargo text,
  cbo text,
  regime_juridico text CHECK (regime_juridico IS NULL OR regime_juridico IN ('CLT', 'Estatutário')),
  setor_id uuid NOT NULL REFERENCES public.setores(id),
  motorista boolean NOT NULL DEFAULT false,
  condutor_id uuid UNIQUE REFERENCES public.escala_motoristas_condutores(id) ON DELETE SET NULL,
  periodo_aquisitivo_inicio date,
  ultimo_gozo_inicio date,
  ultimo_gozo_fim date,
  ativo boolean NOT NULL DEFAULT true,
  observacoes text,
  created_by uuid DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (ultimo_gozo_inicio IS NULL OR ultimo_gozo_fim IS NULL OR ultimo_gozo_fim >= ultimo_gozo_inicio)
);

CREATE UNIQUE INDEX IF NOT EXISTS gestao_ferias_servidores_matricula_unique
  ON public.gestao_ferias_servidores (matricula)
  WHERE matricula IS NOT NULL AND btrim(matricula) <> '';
CREATE INDEX IF NOT EXISTS gestao_ferias_servidores_setor_nome_idx
  ON public.gestao_ferias_servidores (setor_id, nome);

-- Nova tabela de programações e períodos de gozo.
CREATE TABLE IF NOT EXISTS public.gestao_ferias_registros (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  servidor_id uuid NOT NULL REFERENCES public.gestao_ferias_servidores(id) ON DELETE CASCADE,
  periodo_aquisitivo_inicio date,
  periodo_aquisitivo_fim date,
  periodo_desejado_inicio date NOT NULL,
  periodo_desejado_fim date NOT NULL,
  dias_direito integer NOT NULL DEFAULT 30 CHECK (dias_direito BETWEEN 1 AND 60),
  inicio date NOT NULL,
  fim date NOT NULL,
  dias_gozo integer GENERATED ALWAYS AS ((fim - inicio) + 1) STORED,
  dias_abono_pecuniario integer NOT NULL DEFAULT 0 CHECK (dias_abono_pecuniario BETWEEN 0 AND 10),
  adiantamento_13o boolean NOT NULL DEFAULT false,
  status text NOT NULL DEFAULT 'Planejada'
    CHECK (status IN ('Planejada', 'Aprovada', 'Em andamento', 'Concluída', 'Cancelada')),
  observacoes text,
  created_by uuid DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (fim >= inicio),
  CHECK (periodo_desejado_fim >= periodo_desejado_inicio),
  CHECK (periodo_aquisitivo_inicio IS NULL OR periodo_aquisitivo_fim IS NULL OR periodo_aquisitivo_fim >= periodo_aquisitivo_inicio)
);

CREATE INDEX IF NOT EXISTS gestao_ferias_registros_servidor_datas_idx
  ON public.gestao_ferias_registros (servidor_id, inicio, fim);
CREATE INDEX IF NOT EXISTS gestao_ferias_registros_periodo_desejado_idx
  ON public.gestao_ferias_registros (periodo_desejado_inicio, periodo_desejado_fim);

-- Parâmetros administráveis separados por regime jurídico.
CREATE TABLE IF NOT EXISTS public.gestao_ferias_regras_regime (
  regime_juridico text PRIMARY KEY CHECK (regime_juridico IN ('CLT', 'Estatutário')),
  meses_periodo_aquisitivo integer NOT NULL DEFAULT 12 CHECK (meses_periodo_aquisitivo BETWEEN 1 AND 36),
  dias_direito_padrao integer NOT NULL DEFAULT 30 CHECK (dias_direito_padrao BETWEEN 1 AND 60),
  permitir_parcelamento boolean NOT NULL DEFAULT false,
  maximo_parcelas integer NOT NULL DEFAULT 1 CHECK (maximo_parcelas BETWEEN 1 AND 12),
  minimo_dias_parcela integer NOT NULL DEFAULT 1 CHECK (minimo_dias_parcela BETWEEN 1 AND 60),
  permitir_abono_pecuniario boolean NOT NULL DEFAULT false,
  dias_abono_maximo integer NOT NULL DEFAULT 10 CHECK (dias_abono_maximo BETWEEN 0 AND 10),
  permitir_adiantamento_13o boolean NOT NULL DEFAULT false,
  dias_alerta_vencimento integer NOT NULL DEFAULT 60 CHECK (dias_alerta_vencimento BETWEEN 1 AND 365),
  regras_adicionais text,
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid REFERENCES auth.users(id) ON DELETE SET NULL
);

INSERT INTO public.gestao_ferias_regras_regime (regime_juridico)
VALUES ('CLT'), ('Estatutário')
ON CONFLICT (regime_juridico) DO NOTHING;

-- Somente as tabelas novas são alteradas pelo bloco RLS abaixo.
ALTER TABLE public.gestao_ferias_servidores ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.gestao_ferias_registros ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.gestao_ferias_regras_regime ENABLE ROW LEVEL SECURITY;

GRANT SELECT, INSERT, UPDATE, DELETE ON public.gestao_ferias_servidores TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.gestao_ferias_registros TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.gestao_ferias_regras_regime TO authenticated;
GRANT ALL ON public.gestao_ferias_servidores, public.gestao_ferias_registros, public.gestao_ferias_regras_regime TO service_role;

DROP POLICY IF EXISTS "gestao ferias servidores setor" ON public.gestao_ferias_servidores;
CREATE POLICY "gestao ferias servidores setor"
ON public.gestao_ferias_servidores
FOR ALL TO authenticated
USING (
  public.usuario_ativo(auth.uid())
  AND public.usuario_pode_acessar_modulo('gestao_ferias')
  AND (
    NOT EXISTS (
      SELECT 1 FROM public.user_profiles up
      JOIN public.setores s ON s.id = up.setor_id
      WHERE up.user_id = auth.uid()
        AND lower(trim(s.nome)) = lower('Transporte Sanitário')
    )
    OR motorista = true
  )
)
WITH CHECK (
  public.usuario_ativo(auth.uid())
  AND public.usuario_pode_acessar_modulo('gestao_ferias')
  AND (
    NOT EXISTS (
      SELECT 1 FROM public.user_profiles up
      JOIN public.setores s ON s.id = up.setor_id
      WHERE up.user_id = auth.uid()
        AND lower(trim(s.nome)) = lower('Transporte Sanitário')
    )
    OR motorista = true
  )
);

DROP POLICY IF EXISTS "gestao ferias registros setor" ON public.gestao_ferias_registros;
CREATE POLICY "gestao ferias registros setor"
ON public.gestao_ferias_registros
FOR ALL TO authenticated
USING (
  public.usuario_ativo(auth.uid())
  AND public.usuario_pode_acessar_modulo('gestao_ferias')
  AND EXISTS (
    SELECT 1
    FROM public.gestao_ferias_servidores sf
    WHERE sf.id = gestao_ferias_registros.servidor_id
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
    FROM public.gestao_ferias_servidores sf
    WHERE sf.id = gestao_ferias_registros.servidor_id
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

DROP POLICY IF EXISTS "gestao ferias regras consulta" ON public.gestao_ferias_regras_regime;
CREATE POLICY "gestao ferias regras consulta"
ON public.gestao_ferias_regras_regime
FOR SELECT TO authenticated
USING (
  public.usuario_ativo(auth.uid())
  AND public.usuario_pode_acessar_modulo('gestao_ferias')
);

DROP POLICY IF EXISTS "gestao ferias regras admin" ON public.gestao_ferias_regras_regime;
CREATE POLICY "gestao ferias regras admin"
ON public.gestao_ferias_regras_regime
FOR ALL TO authenticated
USING (
  public.usuario_ativo(auth.uid())
  AND public.has_role(auth.uid(), 'admin'::public.app_role)
)
WITH CHECK (
  public.usuario_ativo(auth.uid())
  AND public.has_role(auth.uid(), 'admin'::public.app_role)
);

-- Importa condutores já registrados na Escala dos Motoristas.
INSERT INTO public.gestao_ferias_servidores (nome, cargo, regime_juridico, setor_id, motorista, condutor_id)
SELECT c.nome, 'Motorista', NULL, s.id, true, c.id
FROM public.escala_motoristas_condutores c
CROSS JOIN public.setores s
WHERE lower(trim(s.nome)) = lower('Transporte Sanitário')
  AND c.ativo = true
ON CONFLICT (condutor_id) DO NOTHING;

-- Atualiza automaticamente o último gozo quando um registro é concluído, alterado ou excluído.
CREATE OR REPLACE FUNCTION public.gestao_ferias_atualizar_ultimo_gozo()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_servidor_id uuid;
BEGIN
  v_servidor_id := COALESCE(NEW.servidor_id, OLD.servidor_id);
  UPDATE public.gestao_ferias_servidores sf
  SET
    ultimo_gozo_inicio = (
      SELECT f.inicio FROM public.gestao_ferias_registros f
      WHERE f.servidor_id = v_servidor_id AND f.status = 'Concluída'
      ORDER BY f.fim DESC, f.inicio DESC LIMIT 1
    ),
    ultimo_gozo_fim = (
      SELECT f.fim FROM public.gestao_ferias_registros f
      WHERE f.servidor_id = v_servidor_id AND f.status = 'Concluída'
      ORDER BY f.fim DESC, f.inicio DESC LIMIT 1
    ),
    updated_at = now()
  WHERE sf.id = v_servidor_id;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS gestao_ferias_atualiza_ultimo_gozo ON public.gestao_ferias_registros;
CREATE TRIGGER gestao_ferias_atualiza_ultimo_gozo
AFTER INSERT OR UPDATE OF status, inicio, fim OR DELETE
ON public.gestao_ferias_registros
FOR EACH ROW EXECUTE FUNCTION public.gestao_ferias_atualizar_ultimo_gozo();

COMMIT;
