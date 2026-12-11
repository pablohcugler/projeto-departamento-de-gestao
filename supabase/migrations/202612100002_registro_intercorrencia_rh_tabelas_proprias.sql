-- Registro de Intercorrência RH: cria tabelas próprias sem modificar rh_intercorrencias
-- nem rh_intercorrencias_historico, que podem pertencer a outro papel do Supabase.
BEGIN;

ALTER TABLE public.setor_permissoes_modulos
  DROP CONSTRAINT IF EXISTS setor_permissoes_modulos_modulo_check;
ALTER TABLE public.setor_permissoes_modulos
  ADD CONSTRAINT setor_permissoes_modulos_modulo_check
  CHECK (modulo IN (
    'pca', 'atas', 'contratos', 'oficios', 'adiantamentos',
    'escala_motoristas', 'gestao_ferias', 'rh_intercorrencias'
  ));

INSERT INTO public.setores (nome, ativo)
VALUES ('Recursos Humanos', true)
ON CONFLICT (nome) DO UPDATE SET ativo = true;

INSERT INTO public.setor_permissoes_modulos (setor_id, modulo, permitido)
SELECT id, 'rh_intercorrencias', true
FROM public.setores
WHERE lower(trim(nome)) = lower('Recursos Humanos')
ON CONFLICT (setor_id, modulo)
DO UPDATE SET permitido = true, updated_at = now();

-- O setor Recursos Humanos recebe apenas acesso aos módulos de RH configurados aqui.
UPDATE public.setor_permissoes_modulos p
SET permitido = (p.modulo IN ('gestao_ferias', 'rh_intercorrencias')),
    updated_at = now()
FROM public.setores s
WHERE p.setor_id = s.id
  AND lower(trim(s.nome)) = lower('Recursos Humanos');

CREATE TABLE IF NOT EXISTS public.gestao_rh_intercorrencias (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  servidor_nome text NOT NULL CHECK (btrim(servidor_nome) <> ''),
  matricula text,
  cargo text,
  lotacao text,
  data_ocorrencia date NOT NULL,
  horario time,
  tipo text NOT NULL CHECK (tipo IN (
    'Ausência/Falta',
    'Atraso',
    'Saída antecipada',
    'Acidente/Incidente no trabalho',
    'Conflito/Desentendimento',
    'Descumprimento de procedimento',
    'Dano/Perda de patrimônio',
    'Outro'
  )),
  local text,
  relato text NOT NULL CHECK (btrim(relato) <> ''),
  providencias text,
  status text NOT NULL DEFAULT 'Registrada'
    CHECK (status IN ('Registrada', 'Em apuração', 'Encaminhada', 'Concluída', 'Arquivada')),
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS gestao_rh_intercorrencias_data_idx
  ON public.gestao_rh_intercorrencias (data_ocorrencia DESC, created_at DESC);
CREATE INDEX IF NOT EXISTS gestao_rh_intercorrencias_servidor_idx
  ON public.gestao_rh_intercorrencias (lower(servidor_nome));
CREATE INDEX IF NOT EXISTS gestao_rh_intercorrencias_status_idx
  ON public.gestao_rh_intercorrencias (status);

CREATE TABLE IF NOT EXISTS public.gestao_rh_intercorrencias_historico (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  intercorrencia_id uuid NOT NULL REFERENCES public.gestao_rh_intercorrencias(id) ON DELETE CASCADE,
  acao text NOT NULL CHECK (acao IN ('INSERT', 'UPDATE')),
  ator uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  dados_anteriores jsonb,
  dados_novos jsonb
);

CREATE INDEX IF NOT EXISTS gestao_rh_intercorrencias_historico_registro_idx
  ON public.gestao_rh_intercorrencias_historico (intercorrencia_id, created_at DESC);

ALTER TABLE public.gestao_rh_intercorrencias ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.gestao_rh_intercorrencias_historico ENABLE ROW LEVEL SECURITY;

GRANT SELECT, INSERT, UPDATE ON public.gestao_rh_intercorrencias TO authenticated;
GRANT SELECT ON public.gestao_rh_intercorrencias_historico TO authenticated;
GRANT ALL ON public.gestao_rh_intercorrencias, public.gestao_rh_intercorrencias_historico TO service_role;

DROP POLICY IF EXISTS "gestao rh intercorrencias acesso" ON public.gestao_rh_intercorrencias;
CREATE POLICY "gestao rh intercorrencias acesso"
ON public.gestao_rh_intercorrencias
FOR SELECT TO authenticated
USING (
  public.usuario_ativo(auth.uid())
  AND (
    public.has_role(auth.uid(), 'admin'::public.app_role)
    OR (
      public.usuario_pode_acessar_modulo('rh_intercorrencias')
      AND EXISTS (
        SELECT 1 FROM public.user_profiles up
        JOIN public.setores s ON s.id = up.setor_id
        WHERE up.user_id = auth.uid()
          AND lower(trim(s.nome)) = lower('Recursos Humanos')
      )
    )
  )
);

DROP POLICY IF EXISTS "gestao rh intercorrencias criacao" ON public.gestao_rh_intercorrencias;
CREATE POLICY "gestao rh intercorrencias criacao"
ON public.gestao_rh_intercorrencias
FOR INSERT TO authenticated
WITH CHECK (
  public.usuario_ativo(auth.uid())
  AND (
    public.has_role(auth.uid(), 'admin'::public.app_role)
    OR (
      public.usuario_pode_acessar_modulo('rh_intercorrencias')
      AND EXISTS (
        SELECT 1 FROM public.user_profiles up
        JOIN public.setores s ON s.id = up.setor_id
        WHERE up.user_id = auth.uid()
          AND lower(trim(s.nome)) = lower('Recursos Humanos')
      )
    )
  )
);

DROP POLICY IF EXISTS "gestao rh intercorrencias atualizacao" ON public.gestao_rh_intercorrencias;
CREATE POLICY "gestao rh intercorrencias atualizacao"
ON public.gestao_rh_intercorrencias
FOR UPDATE TO authenticated
USING (
  public.usuario_ativo(auth.uid())
  AND (
    public.has_role(auth.uid(), 'admin'::public.app_role)
    OR (
      public.usuario_pode_acessar_modulo('rh_intercorrencias')
      AND EXISTS (
        SELECT 1 FROM public.user_profiles up
        JOIN public.setores s ON s.id = up.setor_id
        WHERE up.user_id = auth.uid()
          AND lower(trim(s.nome)) = lower('Recursos Humanos')
      )
    )
  )
)
WITH CHECK (
  public.usuario_ativo(auth.uid())
  AND (
    public.has_role(auth.uid(), 'admin'::public.app_role)
    OR (
      public.usuario_pode_acessar_modulo('rh_intercorrencias')
      AND EXISTS (
        SELECT 1 FROM public.user_profiles up
        JOIN public.setores s ON s.id = up.setor_id
        WHERE up.user_id = auth.uid()
          AND lower(trim(s.nome)) = lower('Recursos Humanos')
      )
    )
  )
);

DROP POLICY IF EXISTS "gestao rh intercorrencias historico leitura" ON public.gestao_rh_intercorrencias_historico;
CREATE POLICY "gestao rh intercorrencias historico leitura"
ON public.gestao_rh_intercorrencias_historico
FOR SELECT TO authenticated
USING (
  public.usuario_ativo(auth.uid())
  AND (
    public.has_role(auth.uid(), 'admin'::public.app_role)
    OR (
      public.usuario_pode_acessar_modulo('rh_intercorrencias')
      AND EXISTS (
        SELECT 1 FROM public.user_profiles up
        JOIN public.setores s ON s.id = up.setor_id
        WHERE up.user_id = auth.uid()
          AND lower(trim(s.nome)) = lower('Recursos Humanos')
      )
    )
  )
);

CREATE OR REPLACE FUNCTION public.gestao_rh_intercorrencias_registrar_historico()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    INSERT INTO public.gestao_rh_intercorrencias_historico (
      intercorrencia_id, acao, ator, dados_novos
    ) VALUES (
      NEW.id, 'INSERT', auth.uid(), to_jsonb(NEW)
    );
    RETURN NEW;
  END IF;

  INSERT INTO public.gestao_rh_intercorrencias_historico (
    intercorrencia_id, acao, ator, dados_anteriores, dados_novos
  ) VALUES (
    NEW.id, 'UPDATE', auth.uid(), to_jsonb(OLD), to_jsonb(NEW)
  );
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS gestao_rh_intercorrencias_auditoria ON public.gestao_rh_intercorrencias;
CREATE TRIGGER gestao_rh_intercorrencias_auditoria
AFTER INSERT OR UPDATE ON public.gestao_rh_intercorrencias
FOR EACH ROW EXECUTE FUNCTION public.gestao_rh_intercorrencias_registrar_historico();

COMMIT;
