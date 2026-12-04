-- Módulo Escala dos Motoristas - programação semanal mensal da Atenção Básica.
BEGIN;

-- Disponibiliza o novo módulo na matriz de permissões por setor.
ALTER TABLE public.setor_permissoes_modulos
  DROP CONSTRAINT IF EXISTS setor_permissoes_modulos_modulo_check;

ALTER TABLE public.setor_permissoes_modulos
  ADD CONSTRAINT setor_permissoes_modulos_modulo_check
  CHECK (modulo IN (
    'pca',
    'atas',
    'contratos',
    'oficios',
    'adiantamentos',
    'escala_motoristas'
  ));

INSERT INTO public.setor_permissoes_modulos (setor_id, modulo, permitido)
SELECT
  s.id,
  'escala_motoristas',
  lower(trim(s.nome)) <> 'pronto atendimento'
FROM public.setores s
WHERE s.ativo = true
ON CONFLICT (setor_id, modulo) DO NOTHING;

CREATE OR REPLACE FUNCTION public.criar_permissoes_padrao_setor()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.setor_permissoes_modulos (setor_id, modulo, permitido)
  VALUES
    (NEW.id, 'pca', lower(trim(NEW.nome)) <> 'pronto atendimento'),
    (NEW.id, 'atas', lower(trim(NEW.nome)) <> 'pronto atendimento'),
    (NEW.id, 'contratos', lower(trim(NEW.nome)) <> 'pronto atendimento'),
    (NEW.id, 'oficios', lower(trim(NEW.nome)) <> 'pronto atendimento'),
    (NEW.id, 'adiantamentos', true),
    (NEW.id, 'escala_motoristas', lower(trim(NEW.nome)) <> 'pronto atendimento')
  ON CONFLICT (setor_id, modulo) DO NOTHING;
  RETURN NEW;
END;
$$;

-- Catálogo oficial de unidades atendidas pela escala.
CREATE TABLE IF NOT EXISTS public.escala_motoristas_unidades (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  nome text NOT NULL UNIQUE CHECK (btrim(nome) <> ''),
  ativo boolean NOT NULL DEFAULT true,
  ordem integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- Catálogo de serviços, com siglas usadas na legenda do documento.
CREATE TABLE IF NOT EXISTS public.escala_motoristas_servicos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  nome text NOT NULL UNIQUE CHECK (btrim(nome) <> ''),
  sigla text NOT NULL CHECK (btrim(sigla) <> ''),
  ativo boolean NOT NULL DEFAULT true,
  ordem integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- Cadastro inicial dos motoristas identificados na escala de dezembro/2026.
-- Veículos e placas são sugestões iniciais; a escala mensal permite alterá-los.
CREATE TABLE IF NOT EXISTS public.escala_motoristas_condutores (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  nome text NOT NULL UNIQUE CHECK (btrim(nome) <> ''),
  veiculo_padrao text,
  placa_padrao text,
  ativo boolean NOT NULL DEFAULT true,
  ordem integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- Uma escala por competência. O conteúdo semanal fica em JSONB para manter
-- cada versão mensal independente e facilitar a edição das células.
CREATE TABLE IF NOT EXISTS public.escala_motoristas_programacoes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  competencia text NOT NULL UNIQUE
    CHECK (competencia ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'),
  dados jsonb NOT NULL DEFAULT '{"motoristas":[]}'::jsonb
    CHECK (jsonb_typeof(dados) = 'object' AND jsonb_typeof(dados->'motoristas') = 'array'),
  observacoes_gerais text NOT NULL DEFAULT
    'Malotes: Passar na Farmácia segunda e terça para retirar malotes e levar para DRS.',
  lembretes_operacionais jsonb NOT NULL DEFAULT
    '[
      {"titulo":"PARAFUSO 1","texto":"2ª e 4ª quartas-feiras do mês"},
      {"titulo":"PARAFUSO 2","texto":"1ª e 3ª quartas-feiras do mês"},
      {"titulo":"BARRA DO AZEITE","texto":"Saúde do Trabalhador até as 21h"}
    ]'::jsonb
    CHECK (jsonb_typeof(lembretes_operacionais) = 'array'),
  created_by uuid NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS escala_motoristas_programacoes_competencia_idx
  ON public.escala_motoristas_programacoes (competencia DESC);

CREATE INDEX IF NOT EXISTS escala_motoristas_unidades_ativas_idx
  ON public.escala_motoristas_unidades (ativo, ordem);

CREATE INDEX IF NOT EXISTS escala_motoristas_servicos_ativos_idx
  ON public.escala_motoristas_servicos (ativo, ordem);

CREATE INDEX IF NOT EXISTS escala_motoristas_condutores_ativos_idx
  ON public.escala_motoristas_condutores (ativo, ordem);

-- Dados iniciais de unidades solicitadas.
INSERT INTO public.escala_motoristas_unidades (nome, ordem) VALUES
  ('Angelo Baccin', 1),
  ('Vila Antunes I', 2),
  ('Vila Antunes II', 3),
  ('Vila Muniz', 4),
  ('Bico do Pato', 5),
  ('Centro', 6),
  ('CAPS', 7),
  ('PASC', 8),
  ('Parafuso I', 9),
  ('Pascoal Simão', 10),
  ('Capitão Braz', 11),
  ('Vila Andréia', 12),
  ('Barra do Azeite', 13),
  ('Vila Tatu', 14),
  ('Secretaria de Saúde', 15)
ON CONFLICT (nome) DO UPDATE SET ativo = true, ordem = EXCLUDED.ordem;

-- Dados iniciais dos serviços solicitados.
INSERT INTO public.escala_motoristas_servicos (nome, sigla, ordem) VALUES
  ('Coleta Domiciliar', 'CD', 1),
  ('Visita Médica', 'VM', 2),
  ('Visita de Enfermagem', 'VE', 3),
  ('Visita do ACS', 'ACS', 4),
  ('Visita do Técnico(a)', 'TÉC.', 5)
ON CONFLICT (nome) DO UPDATE SET sigla = EXCLUDED.sigla, ativo = true, ordem = EXCLUDED.ordem;

-- Motoristas e veículos transcritos do modelo fornecido pelo usuário.
INSERT INTO public.escala_motoristas_condutores (nome, veiculo_padrao, placa_padrao, ordem) VALUES
  ('Ayslan', 'TORO', 'FQM-0J63', 1),
  ('Edval', 'TORO', 'EHU-6F15', 2),
  ('Gabriel', 'SPIN', 'SGE-7C72', 3),
  ('Celso', 'SPIN', 'FWL-0J81', 4),
  ('Cido', 'SPIN', 'GAP-6J93', 5),
  ('Jailto', 'SPIN', 'CUF-3C66', 6),
  ('Jamar', 'TORO', 'FZR', 7),
  ('Roberto', 'SPIN', 'ELY-5F65', 8),
  ('Dilsinho', NULL, NULL, 9)
ON CONFLICT (nome) DO UPDATE
SET ativo = true,
    ordem = EXCLUDED.ordem,
    veiculo_padrao = COALESCE(public.escala_motoristas_condutores.veiculo_padrao, EXCLUDED.veiculo_padrao),
    placa_padrao = COALESCE(public.escala_motoristas_condutores.placa_padrao, EXCLUDED.placa_padrao);

ALTER TABLE public.escala_motoristas_unidades ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.escala_motoristas_servicos ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.escala_motoristas_condutores ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.escala_motoristas_programacoes ENABLE ROW LEVEL SECURITY;

GRANT SELECT ON public.escala_motoristas_unidades TO authenticated;
GRANT SELECT ON public.escala_motoristas_servicos TO authenticated;
GRANT SELECT ON public.escala_motoristas_condutores TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.escala_motoristas_programacoes TO authenticated;

GRANT ALL ON public.escala_motoristas_unidades TO service_role;
GRANT ALL ON public.escala_motoristas_servicos TO service_role;
GRANT ALL ON public.escala_motoristas_condutores TO service_role;
GRANT ALL ON public.escala_motoristas_programacoes TO service_role;

DROP POLICY IF EXISTS "usuarios do modulo consultam unidades da escala" ON public.escala_motoristas_unidades;
CREATE POLICY "usuarios do modulo consultam unidades da escala"
ON public.escala_motoristas_unidades
FOR SELECT TO authenticated
USING (
  public.usuario_ativo(auth.uid())
  AND public.usuario_pode_acessar_modulo('escala_motoristas')
);

DROP POLICY IF EXISTS "admins gerenciam unidades da escala" ON public.escala_motoristas_unidades;
CREATE POLICY "admins gerenciam unidades da escala"
ON public.escala_motoristas_unidades
FOR ALL TO authenticated
USING (
  public.usuario_ativo(auth.uid())
  AND public.has_role(auth.uid(), 'admin'::public.app_role)
)
WITH CHECK (
  public.usuario_ativo(auth.uid())
  AND public.has_role(auth.uid(), 'admin'::public.app_role)
);

DROP POLICY IF EXISTS "usuarios do modulo consultam servicos da escala" ON public.escala_motoristas_servicos;
CREATE POLICY "usuarios do modulo consultam servicos da escala"
ON public.escala_motoristas_servicos
FOR SELECT TO authenticated
USING (
  public.usuario_ativo(auth.uid())
  AND public.usuario_pode_acessar_modulo('escala_motoristas')
);

DROP POLICY IF EXISTS "admins gerenciam servicos da escala" ON public.escala_motoristas_servicos;
CREATE POLICY "admins gerenciam servicos da escala"
ON public.escala_motoristas_servicos
FOR ALL TO authenticated
USING (
  public.usuario_ativo(auth.uid())
  AND public.has_role(auth.uid(), 'admin'::public.app_role)
)
WITH CHECK (
  public.usuario_ativo(auth.uid())
  AND public.has_role(auth.uid(), 'admin'::public.app_role)
);

DROP POLICY IF EXISTS "usuarios do modulo consultam condutores da escala" ON public.escala_motoristas_condutores;
CREATE POLICY "usuarios do modulo consultam condutores da escala"
ON public.escala_motoristas_condutores
FOR SELECT TO authenticated
USING (
  public.usuario_ativo(auth.uid())
  AND public.usuario_pode_acessar_modulo('escala_motoristas')
);

DROP POLICY IF EXISTS "admins gerenciam condutores da escala" ON public.escala_motoristas_condutores;
CREATE POLICY "admins gerenciam condutores da escala"
ON public.escala_motoristas_condutores
FOR ALL TO authenticated
USING (
  public.usuario_ativo(auth.uid())
  AND public.has_role(auth.uid(), 'admin'::public.app_role)
)
WITH CHECK (
  public.usuario_ativo(auth.uid())
  AND public.has_role(auth.uid(), 'admin'::public.app_role)
);

DROP POLICY IF EXISTS "usuarios com permissao gerenciam escalas" ON public.escala_motoristas_programacoes;
CREATE POLICY "usuarios com permissao gerenciam escalas"
ON public.escala_motoristas_programacoes
FOR ALL TO authenticated
USING (
  public.usuario_ativo(auth.uid())
  AND public.usuario_pode_acessar_modulo('escala_motoristas')
)
WITH CHECK (
  public.usuario_ativo(auth.uid())
  AND public.usuario_pode_acessar_modulo('escala_motoristas')
);

COMMIT;
