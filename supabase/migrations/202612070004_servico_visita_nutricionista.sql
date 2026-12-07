-- Adiciona Visita Nutricionista ao catálogo de serviços da escala.
-- Idempotente: pode ser executada novamente sem duplicar o serviço.

INSERT INTO public.escala_motoristas_servicos (nome, sigla, ordem, ativo)
VALUES ('Visita Nutricionista', 'VN', 11, true)
ON CONFLICT (nome) DO UPDATE
SET sigla = EXCLUDED.sigla,
    ordem = EXCLUDED.ordem,
    ativo = true;

-- Conferência do cadastro.
SELECT id, nome, sigla, ordem, ativo
FROM public.escala_motoristas_servicos
WHERE nome = 'Visita Nutricionista';
