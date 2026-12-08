-- Ajusta a programação: ingresso único, saldo de 30 dias e duas situações.
BEGIN;

ALTER TABLE public.gestao_ferias_servidores
  ADD COLUMN IF NOT EXISTS data_admissao date;

-- Preserva datas que foram cadastradas anteriormente como início aquisitivo.
UPDATE public.gestao_ferias_servidores
SET data_admissao = periodo_aquisitivo_inicio
WHERE data_admissao IS NULL
  AND periodo_aquisitivo_inicio IS NOT NULL;

-- O período desejado deixa de existir: permanece somente o período efetivo de gozo.
ALTER TABLE public.gestao_ferias_registros
  DROP COLUMN IF EXISTS periodo_desejado_inicio,
  DROP COLUMN IF EXISTS periodo_desejado_fim,
  DROP COLUMN IF EXISTS periodo_aquisitivo_fim;

-- Padroniza direitos anuais em 30 dias para todos os registros.
UPDATE public.gestao_ferias_registros
SET dias_direito = 30
WHERE dias_direito <> 30;

ALTER TABLE public.gestao_ferias_registros
  DROP CONSTRAINT IF EXISTS gestao_ferias_registros_dias_direito_check;
ALTER TABLE public.gestao_ferias_registros
  ADD CONSTRAINT gestao_ferias_registros_dias_direito_check
  CHECK (dias_direito = 30);

-- Mantém apenas Em análise e Aprovada. Remove primeiro a restrição antiga,
-- pois ela não conhece o novo rótulo "Em análise".
ALTER TABLE public.gestao_ferias_registros
  DROP CONSTRAINT IF EXISTS gestao_ferias_registros_status_check;

UPDATE public.gestao_ferias_registros
SET status = CASE
  WHEN status = 'Aprovada' THEN 'Aprovada'
  ELSE 'Em análise'
END
WHERE status NOT IN ('Em análise', 'Aprovada');

ALTER TABLE public.gestao_ferias_registros
  ALTER COLUMN status SET DEFAULT 'Em análise';
ALTER TABLE public.gestao_ferias_registros
  ADD CONSTRAINT gestao_ferias_registros_status_check
  CHECK (status IN ('Em análise', 'Aprovada'));

-- Todos os regimes permanecem com direito fixo de 30 dias; regras de parcelamento,
-- abono e 13º continuam configuráveis por regime.
UPDATE public.gestao_ferias_regras_regime
SET dias_direito_padrao = 30
WHERE dias_direito_padrao <> 30;

ALTER TABLE public.gestao_ferias_regras_regime
  DROP CONSTRAINT IF EXISTS gestao_ferias_regras_regime_dias_direito_padrao_check;
ALTER TABLE public.gestao_ferias_regras_regime
  ADD CONSTRAINT gestao_ferias_regras_regime_dias_direito_padrao_check
  CHECK (dias_direito_padrao = 30);

-- Considera como último gozo o período aprovado que já terminou.
CREATE OR REPLACE FUNCTION public.gestao_ferias_atualizar_ultimo_gozo()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_servidor_id uuid;
BEGIN
  v_servidor_id := COALESCE(NEW.servidor_id, OLD.servidor_id);
  UPDATE public.gestao_ferias_servidores sf
  SET
    ultimo_gozo_inicio = COALESCE((
      SELECT f.inicio FROM public.gestao_ferias_registros f
      WHERE f.servidor_id = v_servidor_id
        AND f.status = 'Aprovada'
        AND f.fim <= CURRENT_DATE
      ORDER BY f.fim DESC, f.inicio DESC LIMIT 1
    ), sf.ultimo_gozo_inicio),
    ultimo_gozo_fim = COALESCE((
      SELECT f.fim FROM public.gestao_ferias_registros f
      WHERE f.servidor_id = v_servidor_id
        AND f.status = 'Aprovada'
        AND f.fim <= CURRENT_DATE
      ORDER BY f.fim DESC, f.inicio DESC LIMIT 1
    ), sf.ultimo_gozo_fim),
    updated_at = now()
  WHERE sf.id = v_servidor_id;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END;
$$;

-- Atualiza também os servidores com histórico já encerrado.
UPDATE public.gestao_ferias_servidores sf
SET
  ultimo_gozo_inicio = COALESCE((
    SELECT f.inicio FROM public.gestao_ferias_registros f
    WHERE f.servidor_id = sf.id AND f.status = 'Aprovada' AND f.fim <= CURRENT_DATE
    ORDER BY f.fim DESC, f.inicio DESC LIMIT 1
  ), sf.ultimo_gozo_inicio),
  ultimo_gozo_fim = COALESCE((
    SELECT f.fim FROM public.gestao_ferias_registros f
    WHERE f.servidor_id = sf.id AND f.status = 'Aprovada' AND f.fim <= CURRENT_DATE
    ORDER BY f.fim DESC, f.inicio DESC LIMIT 1
  ), sf.ultimo_gozo_fim);

COMMIT;
