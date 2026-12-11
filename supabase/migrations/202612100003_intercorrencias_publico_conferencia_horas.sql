-- Registro de Intercorrência: cadastro mestre de servidores, entrada pública,
-- conferência por unidade, encerramento mensal e base para banco de horas.
BEGIN;

-- Módulo por setor.
ALTER TABLE public.setor_permissoes_modulos
  DROP CONSTRAINT IF EXISTS setor_permissoes_modulos_modulo_check;
ALTER TABLE public.setor_permissoes_modulos
  ADD CONSTRAINT setor_permissoes_modulos_modulo_check
  CHECK (modulo IN (
    'pca', 'atas', 'contratos', 'oficios', 'adiantamentos',
    'escala_motoristas', 'gestao_ferias', 'rh_intercorrencias'
  ));

-- Hierarquia de lotações: Gestão > Atenção Primária > unidades; Gestão > RH.
DO $$
DECLARE
  v_gestao uuid;
  v_atencao uuid;
  v_rh uuid;
  v_antigo_rh uuid;
  v_nome text;
BEGIN
  SELECT id INTO v_gestao FROM public.setores WHERE lower(trim(nome)) = lower('Gestão') LIMIT 1;
  IF v_gestao IS NULL THEN
    RAISE EXCEPTION 'Setor Gestão não encontrado. Execute primeiro a migração de hierarquia dos setores.';
  END IF;

  INSERT INTO public.setores (nome, ativo, acesso_global, parent_id)
  VALUES ('Atenção Primária', true, false, v_gestao)
  ON CONFLICT (nome) DO UPDATE SET ativo = true, acesso_global = false, parent_id = EXCLUDED.parent_id
  RETURNING id INTO v_atencao;

  IF v_atencao IS NULL THEN
    SELECT id INTO v_atencao FROM public.setores WHERE nome = 'Atenção Primária';
  END IF;

  FOREACH v_nome IN ARRAY ARRAY[
    'USF Angelo Baccin',
    'USF Vila Antunes I',
    'USF Vila Antunes II',
    'USF Vila Muniz',
    'USF Bico do Pato',
    'USF Centro',
    'USF Parafuso I',
    'USF Parafuso II',
    'USF Capitão Braz',
    'USF Vila Andreia',
    'USF Barra do Azeite',
    'USF Vila Tatu',
    'CAPS',
    'PASC',
    'Fisioterapia',
    'Centro Odontológico'
  ] LOOP
    INSERT INTO public.setores (nome, ativo, acesso_global, parent_id)
    VALUES (v_nome, true, false, v_atencao)
    ON CONFLICT (nome) DO UPDATE
      SET ativo = true, acesso_global = false, parent_id = EXCLUDED.parent_id;
  END LOOP;

  INSERT INTO public.setores (nome, ativo, acesso_global, parent_id)
  VALUES ('RH - Recursos Humanos', true, false, v_gestao)
  ON CONFLICT (nome) DO UPDATE
    SET ativo = true, acesso_global = false, parent_id = EXCLUDED.parent_id
  RETURNING id INTO v_rh;

  IF v_rh IS NULL THEN
    SELECT id INTO v_rh FROM public.setores WHERE nome = 'RH - Recursos Humanos';
  END IF;

  SELECT id INTO v_antigo_rh
  FROM public.setores
  WHERE lower(trim(nome)) = lower('Recursos Humanos')
    AND id <> v_rh
  LIMIT 1;

  IF v_antigo_rh IS NOT NULL THEN
    UPDATE public.user_profiles SET setor_id = v_rh WHERE setor_id = v_antigo_rh;
    UPDATE public.setor_permissoes_modulos oldp
      SET permitido = false, updated_at = now()
      WHERE oldp.setor_id = v_antigo_rh;
    UPDATE public.setores SET ativo = false WHERE id = v_antigo_rh;
  END IF;
END
$$;

-- Ativa o módulo para a lotação RH e para as unidades da Atenção Primária.
-- Permissão para as unidades listadas da Atenção Primária e para RH.
INSERT INTO public.setor_permissoes_modulos (setor_id, modulo, permitido)
SELECT s.id, 'rh_intercorrencias', true
FROM public.setores s
WHERE s.nome = 'RH - Recursos Humanos'
   OR s.parent_id = (SELECT id FROM public.setores WHERE nome = 'Atenção Primária')
ON CONFLICT (setor_id, modulo)
DO UPDATE SET permitido = true, updated_at = now();

-- O RH também conserva acesso ao módulo de Gestão de Férias.
INSERT INTO public.setor_permissoes_modulos (setor_id, modulo, permitido)
SELECT id, 'gestao_ferias', true
FROM public.setores
WHERE nome = 'RH - Recursos Humanos'
ON CONFLICT (setor_id, modulo)
DO UPDATE SET permitido = true, updated_at = now();

-- As unidades clínicas e o RH recebem somente os módulos funcionais de gestão de pessoas.
-- Isso neutraliza permissões administrativas padrão aplicadas pelo gatilho de criação de setores.
UPDATE public.setor_permissoes_modulos p
SET permitido = (p.modulo IN ('gestao_ferias', 'rh_intercorrencias')),
    updated_at = now()
FROM public.setores s
WHERE p.setor_id = s.id
  AND (
    s.nome = 'RH - Recursos Humanos'
    OR s.parent_id = (SELECT id FROM public.setores WHERE nome = 'Atenção Primária')
  );

-- Cadastro mestre de servidores. CPF fica em tabela privada; anon não recebe SELECT.
CREATE TABLE IF NOT EXISTS public.gestao_rh_servidores (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  nome_completo text NOT NULL CHECK (btrim(nome_completo) <> '' AND nome_completo = upper(nome_completo)),
  cpf text NOT NULL UNIQUE CHECK (cpf ~ '^[0-9]{11}$'),
  matricula text,
  data_admissao date NOT NULL,
  funcao text NOT NULL,
  setor_id uuid NOT NULL REFERENCES public.setores(id),
  ativo boolean NOT NULL DEFAULT true,
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS gestao_rh_servidores_matricula_unique
  ON public.gestao_rh_servidores (matricula)
  WHERE matricula IS NOT NULL AND btrim(matricula) <> '';
CREATE INDEX IF NOT EXISTS gestao_rh_servidores_setor_nome_idx
  ON public.gestao_rh_servidores (setor_id, nome_completo);
CREATE INDEX IF NOT EXISTS gestao_rh_servidores_cpf_idx
  ON public.gestao_rh_servidores (cpf);

-- Registros recebidos pelo formulário público sem autenticação.
CREATE TABLE IF NOT EXISTS public.gestao_rh_intercorrencias_externas (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  servidor_id uuid NOT NULL REFERENCES public.gestao_rh_servidores(id),
  setor_id uuid NOT NULL REFERENCES public.setores(id),
  competencia date NOT NULL CHECK (extract(day from competencia) = 1),
  tipo text NOT NULL CHECK (tipo IN ('Esquecimento', 'Reposição', 'Horas a compensar')),
  data_referencia date NOT NULL,
  horario time,
  hora_entrada time,
  hora_saida time,
  justificativa text NOT NULL CHECK (btrim(justificativa) <> ''),
  minutos_calculados integer NOT NULL DEFAULT 0 CHECK (minutos_calculados >= 0),
  natureza_horas text NOT NULL CHECK (natureza_horas IN ('sem_movimento', 'reposicao', 'credito')),
  status_conferencia text NOT NULL DEFAULT 'Pendente de conferência'
    CHECK (status_conferencia IN ('Pendente de conferência', 'Conferido', 'Não aceito')),
  justificativa_nao_aceite text,
  conferido_por uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  conferido_em timestamptz,
  servidor_comunicado boolean NOT NULL DEFAULT false,
  servidor_comunicado_em timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (
    (tipo = 'Esquecimento' AND horario IS NOT NULL AND hora_entrada IS NULL AND hora_saida IS NULL AND minutos_calculados = 0)
    OR
    (tipo IN ('Reposição', 'Horas a compensar') AND horario IS NULL AND hora_entrada IS NOT NULL AND hora_saida IS NOT NULL AND hora_saida > hora_entrada AND minutos_calculados > 0)
  ),
  CHECK (
    (status_conferencia = 'Não aceito' AND justificativa_nao_aceite IS NOT NULL AND btrim(justificativa_nao_aceite) <> '')
    OR status_conferencia <> 'Não aceito'
  )
);

CREATE INDEX IF NOT EXISTS gestao_rh_intercorrencias_ext_setor_comp_idx
  ON public.gestao_rh_intercorrencias_externas (setor_id, competencia, created_at DESC);
CREATE INDEX IF NOT EXISTS gestao_rh_intercorrencias_ext_servidor_idx
  ON public.gestao_rh_intercorrencias_externas (servidor_id, data_referencia DESC);

-- Encerramento da competência por unidade.
CREATE TABLE IF NOT EXISTS public.gestao_rh_competencias (
  setor_id uuid NOT NULL REFERENCES public.setores(id),
  competencia date NOT NULL CHECK (extract(day from competencia) = 1),
  encerrada boolean NOT NULL DEFAULT false,
  encerrada_por uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  encerrada_em timestamptz,
  PRIMARY KEY (setor_id, competencia)
);

-- Trilha de auditoria da conferência e comunicação do não aceite.
CREATE TABLE IF NOT EXISTS public.gestao_rh_intercorrencias_log (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  registro_id uuid NOT NULL REFERENCES public.gestao_rh_intercorrencias_externas(id) ON DELETE CASCADE,
  acao text NOT NULL,
  ator uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  dados_anteriores jsonb,
  dados_novos jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS gestao_rh_intercorrencias_log_registro_idx
  ON public.gestao_rh_intercorrencias_log (registro_id, created_at DESC);

-- Rate limit de lookup/submissão pública: armazena somente hashes de identificadores.
CREATE TABLE IF NOT EXISTS public.gestao_rh_publica_rate_limit (
  chave_hash text PRIMARY KEY,
  janela_inicio timestamptz NOT NULL DEFAULT now(),
  tentativas integer NOT NULL DEFAULT 0,
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- Ação do servidor: limite por hash de IP e por hash de CPF, sem expor CPF/IP em logs.
CREATE OR REPLACE FUNCTION public.gestao_rh_publica_limitar_tentativas(
  p_chaves text[],
  p_limite integer DEFAULT 8,
  p_janela_segundos integer DEFAULT 900
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_chave text;
  v_tentativas integer;
  v_permitido boolean := true;
BEGIN
  IF p_chaves IS NULL OR cardinality(p_chaves) = 0
     OR p_limite < 1 OR p_janela_segundos < 60 THEN
    RETURN false;
  END IF;

  FOREACH v_chave IN ARRAY p_chaves LOOP
    IF v_chave IS NULL OR length(v_chave) < 32 OR length(v_chave) > 128 THEN
      RETURN false;
    END IF;

    INSERT INTO public.gestao_rh_publica_rate_limit (chave_hash, janela_inicio, tentativas, updated_at)
    VALUES (v_chave, now(), 1, now())
    ON CONFLICT (chave_hash) DO UPDATE
    SET
      tentativas = CASE
        WHEN public.gestao_rh_publica_rate_limit.janela_inicio
          < now() - make_interval(secs => p_janela_segundos)
        THEN 1
        ELSE public.gestao_rh_publica_rate_limit.tentativas + 1
      END,
      janela_inicio = CASE
        WHEN public.gestao_rh_publica_rate_limit.janela_inicio
          < now() - make_interval(secs => p_janela_segundos)
        THEN now()
        ELSE public.gestao_rh_publica_rate_limit.janela_inicio
      END,
      updated_at = now()
    RETURNING tentativas INTO v_tentativas;

    IF v_tentativas > p_limite THEN
      v_permitido := false;
    END IF;
  END LOOP;

  RETURN v_permitido;
END;
$$;

REVOKE ALL ON FUNCTION public.gestao_rh_publica_limitar_tentativas(text[], integer, integer) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.gestao_rh_publica_limitar_tentativas(text[], integer, integer) FROM anon;
REVOKE ALL ON FUNCTION public.gestao_rh_publica_limitar_tentativas(text[], integer, integer) FROM authenticated;
GRANT EXECUTE ON FUNCTION public.gestao_rh_publica_limitar_tentativas(text[], integer, integer) TO service_role;

-- Identifica usuários RH; SECURITY DEFINER evita exposição da tabela user_profiles.
CREATE OR REPLACE FUNCTION public.gestao_rh_usuario_eh_rh()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT auth.uid() IS NOT NULL
    AND public.usuario_ativo(auth.uid())
    AND (
      public.has_role(auth.uid(), 'admin'::public.app_role)
      OR EXISTS (
        SELECT 1
        FROM public.user_profiles up
        JOIN public.setores s ON s.id = up.setor_id
        WHERE up.user_id = auth.uid()
          AND lower(trim(s.nome)) = lower('RH - Recursos Humanos')
      )
    )
$$;
REVOKE ALL ON FUNCTION public.gestao_rh_usuario_eh_rh() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.gestao_rh_usuario_eh_rh() TO authenticated;

ALTER TABLE public.gestao_rh_servidores ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.gestao_rh_intercorrencias_externas ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.gestao_rh_competencias ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.gestao_rh_intercorrencias_log ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.gestao_rh_publica_rate_limit ENABLE ROW LEVEL SECURITY;

GRANT SELECT ON public.gestao_rh_servidores TO authenticated;
GRANT INSERT, UPDATE ON public.gestao_rh_servidores TO authenticated;
GRANT SELECT ON public.gestao_rh_intercorrencias_externas TO authenticated;
GRANT SELECT ON public.gestao_rh_competencias TO authenticated;
GRANT SELECT ON public.gestao_rh_intercorrencias_log TO authenticated;
GRANT ALL ON public.gestao_rh_servidores, public.gestao_rh_intercorrencias_externas,
  public.gestao_rh_competencias, public.gestao_rh_intercorrencias_log,
  public.gestao_rh_publica_rate_limit TO service_role;

-- Cadastro de servidores: RH administra; unidade consulta apenas seu próprio cadastro de pessoal.
DROP POLICY IF EXISTS "gestao rh cadastro servidores leitura" ON public.gestao_rh_servidores;
CREATE POLICY "gestao rh cadastro servidores leitura"
ON public.gestao_rh_servidores FOR SELECT TO authenticated
USING (
  public.usuario_ativo(auth.uid())
  AND public.usuario_pode_acessar_modulo('rh_intercorrencias')
  AND (public.gestao_rh_usuario_eh_rh() OR setor_id = public.current_user_setor_id())
);

DROP POLICY IF EXISTS "gestao rh cadastro servidores escrita" ON public.gestao_rh_servidores;
CREATE POLICY "gestao rh cadastro servidores escrita"
ON public.gestao_rh_servidores FOR ALL TO authenticated
USING (
  public.gestao_rh_usuario_eh_rh()
  AND public.usuario_pode_acessar_modulo('rh_intercorrencias')
)
WITH CHECK (
  public.gestao_rh_usuario_eh_rh()
  AND public.usuario_pode_acessar_modulo('rh_intercorrencias')
);

-- Registros externos: unidade enxerga apenas sua lotação; RH/admin visualiza todas.
DROP POLICY IF EXISTS "gestao rh externos leitura" ON public.gestao_rh_intercorrencias_externas;
CREATE POLICY "gestao rh externos leitura"
ON public.gestao_rh_intercorrencias_externas FOR SELECT TO authenticated
USING (
  public.usuario_ativo(auth.uid())
  AND public.usuario_pode_acessar_modulo('rh_intercorrencias')
  AND (public.gestao_rh_usuario_eh_rh() OR setor_id = public.current_user_setor_id())
);

DROP POLICY IF EXISTS "gestao rh externos atualizacao unidade" ON public.gestao_rh_intercorrencias_externas;
CREATE POLICY "gestao rh externos atualizacao unidade"
ON public.gestao_rh_intercorrencias_externas FOR UPDATE TO authenticated
USING (
  public.usuario_ativo(auth.uid())
  AND public.usuario_pode_acessar_modulo('rh_intercorrencias')
  AND NOT public.gestao_rh_usuario_eh_rh()
  AND setor_id = public.current_user_setor_id()
  AND NOT EXISTS (
    SELECT 1 FROM public.gestao_rh_competencias c
    WHERE c.setor_id = gestao_rh_intercorrencias_externas.setor_id
      AND c.competencia = gestao_rh_intercorrencias_externas.competencia
      AND c.encerrada = true
  )
)
WITH CHECK (
  public.usuario_ativo(auth.uid())
  AND public.usuario_pode_acessar_modulo('rh_intercorrencias')
  AND NOT public.gestao_rh_usuario_eh_rh()
  AND setor_id = public.current_user_setor_id()
);

-- Não há INSERT para anon ou authenticated: submissões públicas passam pelo server action.
DROP POLICY IF EXISTS "gestao rh competencias leitura" ON public.gestao_rh_competencias;
CREATE POLICY "gestao rh competencias leitura"
ON public.gestao_rh_competencias FOR SELECT TO authenticated
USING (
  public.usuario_ativo(auth.uid())
  AND public.usuario_pode_acessar_modulo('rh_intercorrencias')
  AND (public.gestao_rh_usuario_eh_rh() OR setor_id = public.current_user_setor_id())
);

DROP POLICY IF EXISTS "gestao rh log leitura" ON public.gestao_rh_intercorrencias_log;
CREATE POLICY "gestao rh log leitura"
ON public.gestao_rh_intercorrencias_log FOR SELECT TO authenticated
USING (
  public.usuario_ativo(auth.uid())
  AND public.usuario_pode_acessar_modulo('rh_intercorrencias')
  AND EXISTS (
    SELECT 1 FROM public.gestao_rh_intercorrencias_externas r
    WHERE r.id = gestao_rh_intercorrencias_log.registro_id
      AND (public.gestao_rh_usuario_eh_rh() OR r.setor_id = public.current_user_setor_id())
  )
);

-- Confirmação ou rejeição individual, pela unidade de lotação do servidor.
CREATE OR REPLACE FUNCTION public.gestao_rh_conferir_intercorrencia(
  p_registro_id uuid,
  p_aceita boolean,
  p_justificativa text DEFAULT NULL
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_registro public.gestao_rh_intercorrencias_externas%ROWTYPE;
  v_status text;
  v_justificativa text;
BEGIN
  IF auth.uid() IS NULL OR NOT public.usuario_ativo(auth.uid())
     OR NOT public.usuario_pode_acessar_modulo('rh_intercorrencias') THEN
    RAISE EXCEPTION 'Usuário sem autorização para conferir intercorrências.';
  END IF;

  SELECT * INTO v_registro
  FROM public.gestao_rh_intercorrencias_externas
  WHERE id = p_registro_id
  FOR UPDATE;

  IF NOT FOUND OR public.gestao_rh_usuario_eh_rh()
     OR v_registro.setor_id <> public.current_user_setor_id() THEN
    RAISE EXCEPTION 'Registro não encontrado para a lotação do usuário.';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.gestao_rh_competencias c
    WHERE c.setor_id = v_registro.setor_id
      AND c.competencia = v_registro.competencia
      AND c.encerrada = true
  ) THEN
    RAISE EXCEPTION 'A competência já foi encerrada. Procure o RH para orientação.';
  END IF;

  IF NOT p_aceita AND btrim(coalesce(p_justificativa, '')) = '' THEN
    RAISE EXCEPTION 'Informe a justificativa para não aceitar o registro.';
  END IF;

  v_status := CASE WHEN p_aceita THEN 'Conferido' ELSE 'Não aceito' END;
  v_justificativa := CASE WHEN p_aceita THEN NULL ELSE btrim(p_justificativa) END;

  UPDATE public.gestao_rh_intercorrencias_externas
  SET status_conferencia = v_status,
      justificativa_nao_aceite = v_justificativa,
      conferido_por = auth.uid(),
      conferido_em = now(),
      servidor_comunicado = false,
      servidor_comunicado_em = NULL,
      updated_at = now()
  WHERE id = p_registro_id;
END;
$$;

REVOKE ALL ON FUNCTION public.gestao_rh_conferir_intercorrencia(uuid, boolean, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.gestao_rh_conferir_intercorrencia(uuid, boolean, text) TO authenticated;

CREATE OR REPLACE FUNCTION public.gestao_rh_marcar_servidor_comunicado(p_registro_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_registro public.gestao_rh_intercorrencias_externas%ROWTYPE;
BEGIN
  IF auth.uid() IS NULL OR NOT public.usuario_ativo(auth.uid())
     OR NOT public.usuario_pode_acessar_modulo('rh_intercorrencias') THEN
    RAISE EXCEPTION 'Usuário sem autorização.';
  END IF;

  SELECT * INTO v_registro
  FROM public.gestao_rh_intercorrencias_externas
  WHERE id = p_registro_id
  FOR UPDATE;

  IF NOT FOUND OR v_registro.setor_id <> public.current_user_setor_id()
     OR v_registro.status_conferencia <> 'Não aceito' THEN
    RAISE EXCEPTION 'Registro não aceito não encontrado na lotação do usuário.';
  END IF;

  UPDATE public.gestao_rh_intercorrencias_externas
  SET servidor_comunicado = true,
      servidor_comunicado_em = now(),
      updated_at = now()
  WHERE id = p_registro_id;
END;
$$;
REVOKE ALL ON FUNCTION public.gestao_rh_marcar_servidor_comunicado(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.gestao_rh_marcar_servidor_comunicado(uuid) TO authenticated;

-- Encerramento mensal só pode ser feito pela própria unidade e sem pendências.
CREATE OR REPLACE FUNCTION public.gestao_rh_encerrar_competencia(p_competencia date)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_setor_id uuid := public.current_user_setor_id();
BEGIN
  IF auth.uid() IS NULL OR NOT public.usuario_ativo(auth.uid())
     OR NOT public.usuario_pode_acessar_modulo('rh_intercorrencias')
     OR public.gestao_rh_usuario_eh_rh() THEN
    RAISE EXCEPTION 'Somente o usuário da unidade pode encerrar a própria competência.';
  END IF;

  IF p_competencia IS NULL OR extract(day from p_competencia) <> 1 THEN
    RAISE EXCEPTION 'Competência inválida.';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.gestao_rh_intercorrencias_externas r
    WHERE r.setor_id = v_setor_id
      AND r.competencia = p_competencia
      AND (
        r.status_conferencia = 'Pendente de conferência'
        OR (r.status_conferencia = 'Não aceito' AND r.servidor_comunicado = false)
      )
  ) THEN
    RAISE EXCEPTION 'Existem registros pendentes de conferência ou servidores que ainda precisam ser comunicados sobre o não aceite.';
  END IF;

  INSERT INTO public.gestao_rh_competencias (setor_id, competencia, encerrada, encerrada_por, encerrada_em)
  VALUES (v_setor_id, p_competencia, true, auth.uid(), now())
  ON CONFLICT (setor_id, competencia)
  DO UPDATE SET encerrada = true, encerrada_por = auth.uid(), encerrada_em = now();
END;
$$;
REVOKE ALL ON FUNCTION public.gestao_rh_encerrar_competencia(date) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.gestao_rh_encerrar_competencia(date) TO authenticated;

-- Auditoria em toda alteração do registro (incluso conferência e comunicação).
CREATE OR REPLACE FUNCTION public.gestao_rh_intercorrencia_auditar()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.gestao_rh_intercorrencias_log (
    registro_id, acao, ator, dados_anteriores, dados_novos
  ) VALUES (
    NEW.id,
    CASE WHEN TG_OP = 'INSERT' THEN 'Registro recebido' ELSE 'Registro atualizado/conferido' END,
    auth.uid(),
    CASE WHEN TG_OP = 'INSERT' THEN NULL ELSE to_jsonb(OLD) END,
    to_jsonb(NEW)
  );
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS gestao_rh_intercorrencia_auditoria ON public.gestao_rh_intercorrencias_externas;
CREATE TRIGGER gestao_rh_intercorrencia_auditoria
AFTER INSERT OR UPDATE ON public.gestao_rh_intercorrencias_externas
FOR EACH ROW EXECUTE FUNCTION public.gestao_rh_intercorrencia_auditar();

COMMIT;
