-- Modalidade específica de adiantamento para diárias de motoristas.
BEGIN;

ALTER TABLE public.adiantamentos
  ADD COLUMN IF NOT EXISTS modalidade text NOT NULL DEFAULT 'convencional';
ALTER TABLE public.adiantamentos
  DROP CONSTRAINT IF EXISTS adiantamentos_modalidade_check;
ALTER TABLE public.adiantamentos
  ADD CONSTRAINT adiantamentos_modalidade_check
  CHECK (modalidade IN ('convencional', 'diaria_motoristas'));

CREATE TABLE IF NOT EXISTS public.adiantamento_motoristas (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  nome text NOT NULL CHECK (btrim(nome) <> ''),
  cpf text NULL,
  ativo boolean NOT NULL DEFAULT true,
  user_id uuid NULL DEFAULT auth.uid() REFERENCES auth.users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT adiantamento_motoristas_cpf_check
    CHECK (cpf IS NULL OR cpf ~ '^[0-9]{11}$')
);
CREATE UNIQUE INDEX IF NOT EXISTS adiantamento_motoristas_nome_unico_idx
  ON public.adiantamento_motoristas (lower(btrim(nome)));
CREATE UNIQUE INDEX IF NOT EXISTS adiantamento_motoristas_cpf_unico_idx
  ON public.adiantamento_motoristas (cpf) WHERE cpf IS NOT NULL;

ALTER TABLE public.adiantamento_motoristas ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE ON public.adiantamento_motoristas TO authenticated;
GRANT ALL ON public.adiantamento_motoristas TO service_role;

DROP POLICY IF EXISTS "usuarios do modulo gerenciam motoristas" ON public.adiantamento_motoristas;
CREATE POLICY "usuarios do modulo gerenciam motoristas"
ON public.adiantamento_motoristas
FOR ALL TO authenticated
USING (
  public.usuario_ativo(auth.uid())
  AND public.usuario_pode_acessar_modulo('adiantamentos')
)
WITH CHECK (
  public.usuario_ativo(auth.uid())
  AND public.usuario_pode_acessar_modulo('adiantamentos')
);

ALTER TABLE public.adiantamento_notas
  ADD COLUMN IF NOT EXISTS motorista_id uuid NULL
    REFERENCES public.adiantamento_motoristas(id) ON DELETE RESTRICT,
  ADD COLUMN IF NOT EXISTS cidade_destino text NULL,
  ADD COLUMN IF NOT EXISTS km_saida bigint NULL CHECK (km_saida IS NULL OR km_saida >= 0),
  ADD COLUMN IF NOT EXISTS km_retorno bigint NULL CHECK (km_retorno IS NULL OR km_retorno >= 0);

ALTER TABLE public.adiantamento_notas
  DROP CONSTRAINT IF EXISTS adiantamento_notas_dados_diaria_check;
ALTER TABLE public.adiantamento_notas
  ADD CONSTRAINT adiantamento_notas_dados_diaria_check
  CHECK (
    (motorista_id IS NULL AND cidade_destino IS NULL AND km_saida IS NULL AND km_retorno IS NULL)
    OR
    (motorista_id IS NOT NULL
      AND cidade_destino IS NOT NULL AND btrim(cidade_destino) <> ''
      AND km_saida IS NOT NULL AND km_retorno IS NOT NULL
      AND km_retorno > km_saida)
  );

CREATE INDEX IF NOT EXISTS adiantamento_notas_motorista_idx
  ON public.adiantamento_notas(motorista_id);

-- Valida os campos próprios de diária conforme a modalidade do processo,
-- mesmo quando o lançamento for enviado diretamente à API do banco.
CREATE OR REPLACE FUNCTION public.validar_lancamento_modalidade_adiantamento()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_modalidade text;
BEGIN
  SELECT a.modalidade
    INTO v_modalidade
  FROM public.adiantamentos a
  WHERE a.id = NEW.adiantamento_id;

  IF v_modalidade IS NULL THEN
    RAISE EXCEPTION 'Processo de adiantamento não encontrado.';
  END IF;

  IF v_modalidade = 'diaria_motoristas' THEN
    IF NEW.motorista_id IS NULL
       OR NEW.cidade_destino IS NULL OR btrim(NEW.cidade_destino) = ''
       OR NEW.km_saida IS NULL OR NEW.km_retorno IS NULL
       OR NEW.km_retorno <= NEW.km_saida THEN
      RAISE EXCEPTION 'Diárias de motoristas exigem condutor, cidade de destino e quilometragens válidas.';
    END IF;
  ELSIF NEW.motorista_id IS NOT NULL
     OR NEW.cidade_destino IS NOT NULL
     OR NEW.km_saida IS NOT NULL
     OR NEW.km_retorno IS NOT NULL THEN
    RAISE EXCEPTION 'Dados específicos de diária só podem ser usados em processos de diária de motoristas.';
  END IF;

  RETURN NEW;
END;
$fn$;

DROP TRIGGER IF EXISTS trg_validar_lancamento_modalidade_adiantamento
  ON public.adiantamento_notas;
CREATE TRIGGER trg_validar_lancamento_modalidade_adiantamento
BEFORE INSERT OR UPDATE ON public.adiantamento_notas
FOR EACH ROW
EXECUTE FUNCTION public.validar_lancamento_modalidade_adiantamento();

-- A modalidade de diárias inclui um relatório de quilometragem adicional.
ALTER TABLE public.adiantamento_prestacao_arquivos
  DROP CONSTRAINT IF EXISTS adiantamento_prestacao_arquivos_tipo_check;
ALTER TABLE public.adiantamento_prestacao_arquivos
  ADD CONSTRAINT adiantamento_prestacao_arquivos_tipo_check
  CHECK (tipo IN (
    'comprovante_devolucao',
    'deposito_saldo',
    'anexo_ii',
    'relatorio_nota',
    'relatorio_km',
    'pacote_zip'
  ));

-- Permite exclusão em cascata de processo finalizado somente durante a RPC
-- autorizada, preservando o bloqueio normal de edição após finalização.
CREATE OR REPLACE FUNCTION public.impedir_alteracao_adiantamento_finalizado()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF current_setting('app.excluir_adiantamento', true) = '1' AND TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;
  IF OLD.finalizado THEN
    RAISE EXCEPTION 'Este adiantamento já foi finalizado e não pode mais ser alterado ou excluído.';
  END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.impedir_alteracao_nota_adiantamento_finalizado()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_adiantamento_id uuid;
  v_finalizado boolean;
BEGIN
  IF current_setting('app.excluir_adiantamento', true) = '1' AND TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;
  IF TG_OP = 'DELETE' THEN
    v_adiantamento_id := OLD.adiantamento_id;
  ELSE
    v_adiantamento_id := NEW.adiantamento_id;
  END IF;
  IF TG_OP = 'UPDATE' THEN
    SELECT a.finalizado INTO v_finalizado
    FROM public.adiantamentos a WHERE a.id = OLD.adiantamento_id FOR UPDATE;
    IF v_finalizado IS TRUE THEN
      RAISE EXCEPTION 'As notas deste adiantamento não podem ser alteradas após a finalização.';
    END IF;
  END IF;
  SELECT a.finalizado INTO v_finalizado
  FROM public.adiantamentos a WHERE a.id = v_adiantamento_id FOR UPDATE;
  IF v_finalizado IS TRUE THEN
    RAISE EXCEPTION 'As notas deste adiantamento não podem ser alteradas após a finalização.';
  END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END;
$$;

INSERT INTO public.adiantamento_motoristas (nome, cpf)
VALUES
  ('AYSLAN DIAS DA SILVA', NULL),
  ('ARMANDO JOSE CASSEMIRO DE MESQUITA', NULL),
  ('ABIMAEL ALVES DE SOUZA', NULL),
  ('WELLINGTON DOMINGUES MENDES', NULL),
  ('EMANUEL CRISTOVÃO NUNES', NULL),
  ('EZIO DE MORAES PEREIRA', NULL),
  ('JOSE MARCONDES', NULL),
  ('RENAN HENRIQUE RIBEIRO', NULL)
ON CONFLICT DO NOTHING;

COMMENT ON COLUMN public.adiantamentos.modalidade IS
  'Modalidade da prestação: convencional ou diaria_motoristas.';
COMMENT ON TABLE public.adiantamento_motoristas IS
  'Cadastro compartilhado de motoristas utilizados nos processos de diárias. CPF pode ficar pendente para os registros iniciais.';
COMMENT ON COLUMN public.adiantamento_notas.motorista_id IS
  'Motorista associado ao lançamento de diária, quando a modalidade for diaria_motoristas.';

COMMIT;
