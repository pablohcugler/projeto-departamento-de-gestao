-- Adiciona serviços complementares ao catálogo da Escala dos Motoristas.
-- Idempotente: pode ser aplicada novamente sem gerar duplicidade.
INSERT INTO public.escala_motoristas_servicos (nome, sigla, ordem, ativo)
VALUES
  ('Coleta para Registro', 'CR', 6, true),
  ('Visita Nutricionista', 'VN', 7, true),
  ('Buscar Medicamento de Alto Custo', 'BMAC', 8, true)
ON CONFLICT (nome) DO UPDATE
SET sigla = EXCLUDED.sigla,
    ativo = true;
