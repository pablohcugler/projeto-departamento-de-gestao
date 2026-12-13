-- Disponibiliza o módulo de Recursos Humanos em todos os setores ativos.
-- Cada unidade continua limitada aos próprios servidores e registros pelas políticas RLS.
BEGIN;

INSERT INTO public.setor_permissoes_modulos (setor_id, modulo, permitido)
SELECT s.id, 'rh_intercorrencias', true
FROM public.setores s
WHERE s.ativo = true
ON CONFLICT (setor_id, modulo)
DO UPDATE SET permitido = true, updated_at = now();

-- Novos setores também recebem acesso ao módulo.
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
    (NEW.id, 'rh_intercorrencias', true)
  ON CONFLICT (setor_id, modulo) DO NOTHING;

  RETURN NEW;
END;
$$;

COMMIT;
