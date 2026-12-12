-- Completa a matriz dos oito módulos em todos os setores ativos e mantém o padrão
-- para setores criados no futuro. Não altera permissões que já foram configuradas.
BEGIN;

ALTER TABLE public.setor_permissoes_modulos
  DROP CONSTRAINT IF EXISTS setor_permissoes_modulos_modulo_check;

ALTER TABLE public.setor_permissoes_modulos
  ADD CONSTRAINT setor_permissoes_modulos_modulo_check
  CHECK (modulo IN (
    'pca', 'atas', 'contratos', 'oficios', 'adiantamentos',
    'escala_motoristas', 'gestao_ferias', 'rh_intercorrencias'
  ));

WITH modulos(modulo) AS (
  VALUES
    ('pca'),
    ('atas'),
    ('contratos'),
    ('oficios'),
    ('adiantamentos'),
    ('escala_motoristas'),
    ('gestao_ferias'),
    ('rh_intercorrencias')
)
INSERT INTO public.setor_permissoes_modulos (setor_id, modulo, permitido)
SELECT
  setor.id,
  modulo.modulo,
  CASE
    WHEN modulo.modulo = 'rh_intercorrencias' THEN
      lower(trim(setor.nome)) = lower('RH - Recursos Humanos')
      OR EXISTS (
        SELECT 1
        FROM public.setores pai
        WHERE pai.id = setor.parent_id
          AND lower(trim(pai.nome)) = lower('Atenção Primária')
      )
    WHEN EXISTS (
      SELECT 1
      FROM public.setores pai
      WHERE pai.id = setor.parent_id
        AND lower(trim(pai.nome)) = lower('Atenção Primária')
    ) OR lower(trim(setor.nome)) = lower('RH - Recursos Humanos') THEN
      modulo.modulo = 'gestao_ferias'
    WHEN lower(trim(setor.nome)) = lower('Pronto Atendimento') THEN
      modulo.modulo IN ('adiantamentos', 'gestao_ferias')
    WHEN lower(trim(setor.nome)) = lower('Transporte Sanitário') THEN
      modulo.modulo IN ('escala_motoristas', 'gestao_ferias')
    ELSE true
  END
FROM public.setores setor
CROSS JOIN modulos modulo
WHERE setor.ativo = true
ON CONFLICT (setor_id, modulo) DO NOTHING;

-- Setores recém-criados recebem todas as chaves usadas pelo painel.
-- Os padrões especiais seguem as regras já aplicadas às lotações existentes.
CREATE OR REPLACE FUNCTION public.criar_permissoes_padrao_setor()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_nome text := lower(trim(NEW.nome));
  v_unidade_atencao_primaria boolean;
BEGIN
  SELECT EXISTS (
    SELECT 1
    FROM public.setores pai
    WHERE pai.id = NEW.parent_id
      AND lower(trim(pai.nome)) = lower('Atenção Primária')
  )
  INTO v_unidade_atencao_primaria;

  INSERT INTO public.setor_permissoes_modulos (setor_id, modulo, permitido)
  VALUES
    (NEW.id, 'pca', NOT v_unidade_atencao_primaria AND v_nome NOT IN ('pronto atendimento', 'transporte sanitário', 'rh - recursos humanos')),
    (NEW.id, 'atas', NOT v_unidade_atencao_primaria AND v_nome NOT IN ('pronto atendimento', 'transporte sanitário', 'rh - recursos humanos')),
    (NEW.id, 'contratos', NOT v_unidade_atencao_primaria AND v_nome NOT IN ('pronto atendimento', 'transporte sanitário', 'rh - recursos humanos')),
    (NEW.id, 'oficios', NOT v_unidade_atencao_primaria AND v_nome NOT IN ('pronto atendimento', 'transporte sanitário', 'rh - recursos humanos')),
    (NEW.id, 'adiantamentos', NOT v_unidade_atencao_primaria AND v_nome NOT IN ('transporte sanitário', 'rh - recursos humanos')),
    (NEW.id, 'escala_motoristas', NOT v_unidade_atencao_primaria AND v_nome NOT IN ('pronto atendimento', 'rh - recursos humanos')),
    (NEW.id, 'gestao_ferias', true),
    (NEW.id, 'rh_intercorrencias', v_unidade_atencao_primaria OR v_nome = 'rh - recursos humanos')
  ON CONFLICT (setor_id, modulo) DO NOTHING;

  RETURN NEW;
END;
$$;

COMMIT;
