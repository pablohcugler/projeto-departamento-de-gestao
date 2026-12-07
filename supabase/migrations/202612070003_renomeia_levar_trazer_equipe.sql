-- Renomeia o serviço Levar equipe para Levar/Trazer Equipe.
-- Mantém a sigla LE e evita registros duplicados. Pode ser executada novamente.

DO $$
DECLARE
  v_old_id uuid;
  v_new_id uuid;
BEGIN
  SELECT id INTO v_old_id
  FROM public.escala_motoristas_servicos
  WHERE nome = 'Levar equipe'
  LIMIT 1;

  SELECT id INTO v_new_id
  FROM public.escala_motoristas_servicos
  WHERE nome = 'Levar/Trazer Equipe'
  LIMIT 1;

  IF v_old_id IS NOT NULL AND v_new_id IS NULL THEN
    UPDATE public.escala_motoristas_servicos
    SET nome = 'Levar/Trazer Equipe',
        sigla = 'LE',
        ordem = 10,
        ativo = true
    WHERE id = v_old_id;

  ELSIF v_new_id IS NOT NULL THEN
    UPDATE public.escala_motoristas_servicos
    SET sigla = 'LE',
        ordem = 10,
        ativo = true
    WHERE id = v_new_id;

    IF v_old_id IS NOT NULL THEN
      UPDATE public.escala_motoristas_servicos
      SET ativo = false
      WHERE id = v_old_id;
    END IF;

  ELSE
    INSERT INTO public.escala_motoristas_servicos
      (nome, sigla, ordem, ativo)
    VALUES
      ('Levar/Trazer Equipe', 'LE', 10, true);
  END IF;
END $$;

-- Conferência do serviço atualizado.
SELECT id, nome, sigla, ordem, ativo
FROM public.escala_motoristas_servicos
WHERE nome IN ('Levar equipe', 'Levar/Trazer Equipe')
ORDER BY ordem;
