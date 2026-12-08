-- Gestão de Férias para os servidores da Secretaria Municipal de Saúde.
BEGIN;

-- Novo módulo na matriz de permissões por setor.
ALTER TABLE public.setor_permissoes_modulos
  DROP CONSTRAINT IF EXISTS setor_permissoes_modulos_modulo_check;

ALTER TABLE public.setor_permissoes_modulos
  ADD CONSTRAINT setor_permissoes_modulos_modulo_check
  CHECK (modulo IN (
    'pca', 'atas', 'contratos', 'oficios', 'adiantamentos',
    'escala_motoristas', 'gestao_ferias'
  ));

-- Nova lotação. O cadastro não altera os usuários existentes.
INSERT INTO public.setores (nome, ativo)
VALUES ('Transporte Sanitário', true)
ON CONFLICT (nome) DO UPDATE SET ativo = true;

-- O módulo fica disponível para todas as lotações ativas.
INSERT INTO public.setor_permissoes_modulos (setor_id, modulo, permitido)
SELECT id, 'gestao_ferias', true
FROM public.setores
WHERE ativo = true
ON CONFLICT (setor_id, modulo)
DO UPDATE SET permitido = true, updated_at = now();

-- O Transporte Sanitário mantém acesso à escala, mas não recebe acesso
-- automático aos demais módulos administrativos.
UPDATE public.setor_permissoes_modulos p
SET permitido = (p.modulo IN ('escala_motoristas', 'gestao_ferias')),
    updated_at = now()
FROM public.setores s
WHERE p.setor_id = s.id
  AND lower(trim(s.nome)) = lower('Transporte Sanitário')
  AND p.modulo <> 'gestao_ferias';

-- Atualiza os padrões para os próximos setores cadastrados.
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

CREATE TABLE IF NOT EXISTS public.servidores_ferias (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  nome text NOT NULL CHECK (btrim(nome) <> ''),
  matricula text,
  cargo text,
  setor_id uuid NOT NULL REFERENCES public.setores(id),
  motorista boolean NOT NULL DEFAULT false,
  condutor_id uuid UNIQUE REFERENCES public.escala_motoristas_condutores(id) ON DELETE SET NULL,
  ativo boolean NOT NULL DEFAULT true,
  observacoes text,
  created_by uuid DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS servidores_ferias_matricula_unique
  ON public.servidores_ferias (matricula)
  WHERE matricula IS NOT NULL AND btrim(matricula) <> '';

CREATE INDEX IF NOT EXISTS servidores_ferias_setor_nome_idx
  ON public.servidores_ferias (setor_id, nome);

CREATE TABLE IF NOT EXISTS public.ferias_servidores (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  servidor_id uuid NOT NULL REFERENCES public.servidores_ferias(id) ON DELETE CASCADE,
  periodo_aquisitivo_inicio date,
  periodo_aquisitivo_fim date,
  dias_direito integer NOT NULL DEFAULT 30 CHECK (dias_direito > 0 AND dias_direito <= 60),
  inicio date NOT NULL,
  fim date NOT NULL,
  dias_gozo integer GENERATED ALWAYS AS ((fim - inicio) + 1) STORED,
  status text NOT NULL DEFAULT 'Planejada'
    CHECK (status IN ('Planejada', 'Aprovada', 'Em andamento', 'Concluída', 'Cancelada')),
  observacoes text,
  created_by uuid DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (fim >= inicio),
  CHECK (periodo_aquisitivo_inicio IS NULL OR periodo_aquisitivo_fim IS NULL OR periodo_aquisitivo_fim >= periodo_aquisitivo_inicio)
);

CREATE INDEX IF NOT EXISTS ferias_servidores_servidor_datas_idx
  ON public.ferias_servidores (servidor_id, inicio, fim);

ALTER TABLE public.servidores_ferias ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ferias_servidores ENABLE ROW LEVEL SECURITY;

GRANT SELECT, INSERT, UPDATE, DELETE ON public.servidores_ferias TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.ferias_servidores TO authenticated;
GRANT ALL ON public.servidores_ferias, public.ferias_servidores TO service_role;

DROP POLICY IF EXISTS "usuarios consultam servidores conforme lotacao ferias" ON public.servidores_ferias;
CREATE POLICY "usuarios consultam servidores conforme lotacao ferias"
ON public.servidores_ferias FOR SELECT TO authenticated
USING (
  public.usuario_ativo(auth.uid())
  AND public.usuario_pode_acessar_modulo('gestao_ferias')
  AND (
    public.has_role(auth.uid(), 'admin'::public.app_role)
    OR NOT EXISTS (
      SELECT 1
      FROM public.user_profiles up
      JOIN public.setores s ON s.id = up.setor_id
      WHERE up.user_id = auth.uid()
        AND lower(trim(s.nome)) = lower('Transporte Sanitário')
    )
    OR motorista = true
  )
);

DROP POLICY IF EXISTS "usuarios gerenciam servidores conforme lotacao ferias" ON public.servidores_ferias;
CREATE POLICY "usuarios gerenciam servidores conforme lotacao ferias"
ON public.servidores_ferias FOR ALL TO authenticated
USING (
  public.usuario_ativo(auth.uid())
  AND public.usuario_pode_acessar_modulo('gestao_ferias')
  AND (
    public.has_role(auth.uid(), 'admin'::public.app_role)
    OR (
      NOT EXISTS (
        SELECT 1 FROM public.user_profiles up
        JOIN public.setores s ON s.id = up.setor_id
        WHERE up.user_id = auth.uid()
          AND lower(trim(s.nome)) = lower('Transporte Sanitário')
      )
      OR motorista = true
    )
  )
)
WITH CHECK (
  public.usuario_ativo(auth.uid())
  AND public.usuario_pode_acessar_modulo('gestao_ferias')
  AND (
    public.has_role(auth.uid(), 'admin'::public.app_role)
    OR (
      NOT EXISTS (
        SELECT 1 FROM public.user_profiles up
        JOIN public.setores s ON s.id = up.setor_id
        WHERE up.user_id = auth.uid()
          AND lower(trim(s.nome)) = lower('Transporte Sanitário')
      )
      OR motorista = true
    )
  )
);

DROP POLICY IF EXISTS "usuarios consultam ferias conforme lotacao" ON public.ferias_servidores;
CREATE POLICY "usuarios consultam ferias conforme lotacao"
ON public.ferias_servidores FOR SELECT TO authenticated
USING (
  public.usuario_ativo(auth.uid())
  AND public.usuario_pode_acessar_modulo('gestao_ferias')
  AND EXISTS (
    SELECT 1 FROM public.servidores_ferias sf
    WHERE sf.id = ferias_servidores.servidor_id
  )
);

DROP POLICY IF EXISTS "usuarios gerenciam ferias conforme lotacao" ON public.ferias_servidores;
CREATE POLICY "usuarios gerenciam ferias conforme lotacao"
ON public.ferias_servidores FOR ALL TO authenticated
USING (
  public.usuario_ativo(auth.uid())
  AND public.usuario_pode_acessar_modulo('gestao_ferias')
  AND EXISTS (
    SELECT 1 FROM public.servidores_ferias sf
    WHERE sf.id = ferias_servidores.servidor_id
  )
)
WITH CHECK (
  public.usuario_ativo(auth.uid())
  AND public.usuario_pode_acessar_modulo('gestao_ferias')
  AND EXISTS (
    SELECT 1 FROM public.servidores_ferias sf
    WHERE sf.id = ferias_servidores.servidor_id
  )
);

-- Importa os motoristas já cadastrados na escala para a nova lotação.
INSERT INTO public.servidores_ferias (nome, cargo, setor_id, motorista, condutor_id)
SELECT
  c.nome,
  'Motorista',
  s.id,
  true,
  c.id
FROM public.escala_motoristas_condutores c
CROSS JOIN public.setores s
WHERE lower(trim(s.nome)) = lower('Transporte Sanitário')
  AND c.ativo = true
ON CONFLICT (condutor_id) DO NOTHING;

COMMIT;
