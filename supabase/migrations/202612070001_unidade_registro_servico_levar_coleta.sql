-- Adiciona Registro às unidades atendidas e Levar coleta aos serviços da escala.
-- Idempotente: pode ser aplicada novamente sem duplicar os registros.

INSERT INTO public.escala_motoristas_unidades (nome, ordem, ativo)
VALUES ('Registro', 16, true)
ON CONFLICT (nome) DO UPDATE
SET ativo = true,
    ordem = EXCLUDED.ordem;

INSERT INTO public.escala_motoristas_servicos (nome, sigla, ordem, ativo)
VALUES ('Levar coleta', 'LC', 9, true)
ON CONFLICT (nome) DO UPDATE
SET sigla = EXCLUDED.sigla,
    ativo = true,
    ordem = EXCLUDED.ordem;
