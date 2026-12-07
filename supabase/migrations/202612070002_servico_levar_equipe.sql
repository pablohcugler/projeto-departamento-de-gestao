-- Adiciona Levar equipe ao catálogo de serviços da escala.
-- Idempotente: pode ser aplicada novamente sem duplicar o registro.

INSERT INTO public.escala_motoristas_servicos (nome, sigla, ordem, ativo)
VALUES ('Levar equipe', 'LE', 10, true)
ON CONFLICT (nome) DO UPDATE
SET sigla = EXCLUDED.sigla,
    ativo = true,
    ordem = EXCLUDED.ordem;
