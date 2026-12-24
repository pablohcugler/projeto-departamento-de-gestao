BEGIN;

CREATE TABLE IF NOT EXISTS public.oficios_processos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  setor_id uuid NOT NULL DEFAULT public.current_user_setor_id() REFERENCES public.setores(id),
  orgao text NOT NULL CHECK (orgao IN ('ministerio_publico','tribunal_justica','outro')),
  numero_oficio text,
  numero_processo text,
  remetente_nome text,
  remetente_email text,
  assunto text,
  resumo text NOT NULL DEFAULT '',
  data_recebimento date NOT NULL DEFAULT (now() AT TIME ZONE 'America/Sao_Paulo')::date,
  data_vencimento date,
  status text NOT NULL DEFAULT 'pendente_resposta' CHECK (status IN ('pendente_resposta','respondido')),
  respondido_em timestamptz,
  respondido_por uuid REFERENCES auth.users(id),
  reiterado boolean NOT NULL DEFAULT false,
  prioridade boolean NOT NULL DEFAULT false,
  processo_origem_id uuid REFERENCES public.oficios_processos(id) ON DELETE SET NULL,
  email_message_id text,
  email_folder text,
  email_uid text,
  email_importado_em timestamptz,
  created_by uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id),
  updated_by uuid REFERENCES auth.users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT oficios_numero_ou_resumo CHECK (
    coalesce(nullif(btrim(numero_oficio),''),'') <> ''
    OR coalesce(nullif(btrim(resumo),''),'') <> ''
  )
);

CREATE INDEX IF NOT EXISTS oficios_processos_setor_idx ON public.oficios_processos(setor_id, data_recebimento DESC);
CREATE INDEX IF NOT EXISTS oficios_processos_prazo_idx ON public.oficios_processos(data_vencimento) WHERE status='pendente_resposta';
CREATE INDEX IF NOT EXISTS oficios_processos_status_idx ON public.oficios_processos(status, respondido_em);
CREATE INDEX IF NOT EXISTS oficios_processos_prioridade_idx ON public.oficios_processos(reiterado, prioridade);
CREATE UNIQUE INDEX IF NOT EXISTS oficios_processos_email_uid_unique
  ON public.oficios_processos(email_folder,email_uid)
  WHERE email_uid IS NOT NULL AND email_folder IS NOT NULL;

CREATE TABLE IF NOT EXISTS public.oficios_anexos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  processo_id uuid NOT NULL REFERENCES public.oficios_processos(id) ON DELETE CASCADE,
  tipo text NOT NULL CHECK (tipo IN ('original','resposta','complementar')),
  arquivo_nome text NOT NULL CHECK (btrim(arquivo_nome) <> ''),
  arquivo_caminho text NOT NULL UNIQUE,
  arquivo_mime_type text NOT NULL DEFAULT 'application/octet-stream',
  arquivo_tamanho_bytes bigint NOT NULL CHECK (arquivo_tamanho_bytes > 0),
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS oficios_anexos_processo_idx ON public.oficios_anexos(processo_id, created_at);

CREATE TABLE IF NOT EXISTS public.oficios_eventos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  processo_id uuid NOT NULL REFERENCES public.oficios_processos(id) ON DELETE CASCADE,
  tipo text NOT NULL,
  descricao text NOT NULL,
  dados jsonb NOT NULL DEFAULT '{}'::jsonb,
  user_id uuid DEFAULT auth.uid() REFERENCES auth.users(id),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS oficios_eventos_processo_idx ON public.oficios_eventos(processo_id, created_at DESC);

CREATE TABLE IF NOT EXISTS public.oficios_remetentes_autorizados (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email text NOT NULL UNIQUE CHECK (email = lower(trim(email))),
  orgao text NOT NULL CHECK (orgao IN ('ministerio_publico','tribunal_justica','outro')),
  ativo boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);

INSERT INTO public.oficios_remetentes_autorizados(email, orgao) VALUES
  ('pjjacupiranga@mpsp.mp.br','ministerio_publico'),
  ('pjrdireitossociaisvaledoribeira@mpsp.mp.br','ministerio_publico'),
  ('pamacedo@tjsp.jus.br','tribunal_justica'),
  ('robinci@tjsp.jus.br','tribunal_justica')
ON CONFLICT (email) DO UPDATE SET orgao=EXCLUDED.orgao, ativo=true;

CREATE OR REPLACE FUNCTION public.usuario_pode_acessar_oficio(p_processo_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path=public
AS $$
  SELECT auth.uid() IS NOT NULL
    AND public.usuario_ativo(auth.uid())
    AND public.usuario_pode_acessar_modulo('oficios')
    AND EXISTS (
      SELECT 1 FROM public.oficios_processos p
      WHERE p.id=p_processo_id
        AND public.usuario_pode_acessar_setor(p.setor_id)
    )
$$;
REVOKE ALL ON FUNCTION public.usuario_pode_acessar_oficio(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.usuario_pode_acessar_oficio(uuid) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.usuario_pode_acessar_arquivo_oficio(p_caminho text)
RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path=public,storage
AS $$
DECLARE
  v_partes text[];
BEGIN
  v_partes := storage.foldername(p_caminho);
  IF coalesce(v_partes[1],'') <> 'oficios'
     OR coalesce(v_partes[2],'') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN
    RETURN false;
  END IF;
  RETURN public.usuario_pode_acessar_oficio(v_partes[2]::uuid);
END;
$$;
REVOKE ALL ON FUNCTION public.usuario_pode_acessar_arquivo_oficio(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.usuario_pode_acessar_arquivo_oficio(text) TO authenticated, service_role;

ALTER TABLE public.oficios_processos ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.oficios_anexos ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.oficios_eventos ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.oficios_remetentes_autorizados ENABLE ROW LEVEL SECURITY;

GRANT SELECT, INSERT, UPDATE ON public.oficios_processos TO authenticated;
GRANT SELECT, INSERT ON public.oficios_anexos TO authenticated;
GRANT SELECT, INSERT ON public.oficios_eventos TO authenticated;
GRANT SELECT ON public.oficios_remetentes_autorizados TO authenticated;
GRANT ALL ON public.oficios_processos TO service_role;
GRANT ALL ON public.oficios_anexos TO service_role;
GRANT ALL ON public.oficios_eventos TO service_role;
GRANT ALL ON public.oficios_remetentes_autorizados TO service_role;

DROP POLICY IF EXISTS "oficios process access" ON public.oficios_processos;
CREATE POLICY "oficios process access" ON public.oficios_processos
FOR SELECT TO authenticated
USING (
  public.usuario_ativo(auth.uid())
  AND public.usuario_pode_acessar_modulo('oficios')
  AND public.usuario_pode_acessar_setor(setor_id)
);
DROP POLICY IF EXISTS "oficios process insert" ON public.oficios_processos;
CREATE POLICY "oficios process insert" ON public.oficios_processos
FOR INSERT TO authenticated
WITH CHECK (
  created_by=auth.uid()
  AND public.usuario_ativo(auth.uid())
  AND public.usuario_pode_acessar_modulo('oficios')
  AND public.usuario_pode_acessar_setor(setor_id)
);
DROP POLICY IF EXISTS "oficios process update" ON public.oficios_processos;
CREATE POLICY "oficios process update" ON public.oficios_processos
FOR UPDATE TO authenticated
USING (
  public.usuario_ativo(auth.uid())
  AND public.usuario_pode_acessar_modulo('oficios')
  AND public.usuario_pode_acessar_setor(setor_id)
)
WITH CHECK (
  public.usuario_ativo(auth.uid())
  AND public.usuario_pode_acessar_modulo('oficios')
  AND public.usuario_pode_acessar_setor(setor_id)
  AND updated_by=auth.uid()
);

DROP POLICY IF EXISTS "oficios attachments read" ON public.oficios_anexos;
CREATE POLICY "oficios attachments read" ON public.oficios_anexos
FOR SELECT TO authenticated
USING (public.usuario_pode_acessar_oficio(processo_id));
DROP POLICY IF EXISTS "oficios attachments insert" ON public.oficios_anexos;
CREATE POLICY "oficios attachments insert" ON public.oficios_anexos
FOR INSERT TO authenticated
WITH CHECK (user_id=auth.uid() AND public.usuario_pode_acessar_oficio(processo_id));

DROP POLICY IF EXISTS "oficios events read" ON public.oficios_eventos;
CREATE POLICY "oficios events read" ON public.oficios_eventos
FOR SELECT TO authenticated
USING (public.usuario_pode_acessar_oficio(processo_id));
DROP POLICY IF EXISTS "oficios events insert" ON public.oficios_eventos;
CREATE POLICY "oficios events insert" ON public.oficios_eventos
FOR INSERT TO authenticated
WITH CHECK (user_id=auth.uid() AND public.usuario_pode_acessar_oficio(processo_id));

DROP POLICY IF EXISTS "oficios authorized senders read" ON public.oficios_remetentes_autorizados;
CREATE POLICY "oficios authorized senders read" ON public.oficios_remetentes_autorizados
FOR SELECT TO authenticated
USING (public.usuario_ativo(auth.uid()) AND public.usuario_pode_acessar_modulo('oficios'));
DROP POLICY IF EXISTS "oficios authorized senders admin" ON public.oficios_remetentes_autorizados;
CREATE POLICY "oficios authorized senders admin" ON public.oficios_remetentes_autorizados
FOR ALL TO authenticated
USING (public.usuario_ativo(auth.uid()) AND public.has_role(auth.uid(),'admin'::public.app_role))
WITH CHECK (public.usuario_ativo(auth.uid()) AND public.has_role(auth.uid(),'admin'::public.app_role));

CREATE OR REPLACE FUNCTION public.oficios_atualizar_metadados()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
  NEW.updated_at := now();
  NEW.updated_by := auth.uid();
  IF TG_OP='UPDATE' AND NEW.status='respondido' AND OLD.status IS DISTINCT FROM NEW.status THEN
    NEW.respondido_em := now();
    NEW.respondido_por := auth.uid();
  ELSIF NEW.status <> 'respondido' THEN
    NEW.respondido_em := NULL;
    NEW.respondido_por := NULL;
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS trg_oficios_atualizar_metadados ON public.oficios_processos;
CREATE TRIGGER trg_oficios_atualizar_metadados
BEFORE UPDATE ON public.oficios_processos
FOR EACH ROW EXECUTE FUNCTION public.oficios_atualizar_metadados();

CREATE OR REPLACE FUNCTION public.oficios_registrar_criacao()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
  INSERT INTO public.oficios_eventos(processo_id,tipo,descricao,dados,user_id)
  VALUES (NEW.id,'criacao','Processo cadastrado',jsonb_build_object('origem',CASE WHEN NEW.email_uid IS NULL THEN 'manual' ELSE 'email' END),auth.uid());
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS trg_oficios_registrar_criacao ON public.oficios_processos;
CREATE TRIGGER trg_oficios_registrar_criacao
AFTER INSERT ON public.oficios_processos
FOR EACH ROW EXECUTE FUNCTION public.oficios_registrar_criacao();

-- O bucket já existe como privado no projeto. As políticas limitam o acesso
-- aos arquivos que estiverem sob a pasta oficios/{id-do-processo}/...
DROP POLICY IF EXISTS "oficios storage read" ON storage.objects;
CREATE POLICY "oficios storage read" ON storage.objects
FOR SELECT TO authenticated
USING (bucket_id='anexos' AND public.usuario_pode_acessar_arquivo_oficio(name));
DROP POLICY IF EXISTS "oficios storage insert" ON storage.objects;
CREATE POLICY "oficios storage insert" ON storage.objects
FOR INSERT TO authenticated
WITH CHECK (bucket_id='anexos' AND public.usuario_pode_acessar_arquivo_oficio(name));
DROP POLICY IF EXISTS "oficios storage update" ON storage.objects;
CREATE POLICY "oficios storage update" ON storage.objects
FOR UPDATE TO authenticated
USING (bucket_id='anexos' AND public.usuario_pode_acessar_arquivo_oficio(name))
WITH CHECK (bucket_id='anexos' AND public.usuario_pode_acessar_arquivo_oficio(name));
DROP POLICY IF EXISTS "oficios storage delete" ON storage.objects;
CREATE POLICY "oficios storage delete" ON storage.objects
FOR DELETE TO authenticated
USING (bucket_id='anexos' AND public.usuario_pode_acessar_arquivo_oficio(name));

COMMENT ON TABLE public.oficios_processos IS
  'Controle de ofícios recebidos com prazo, resposta, reiteração e arquivamento calculado após 15 dias do registro de resposta.';
COMMENT ON COLUMN public.oficios_processos.respondido_em IS
  'Data/hora registrada automaticamente quando o status muda para respondido; arquivar após 15 dias sem apagar o registro.';
COMMENT ON TABLE public.oficios_remetentes_autorizados IS
  'Remetentes conhecidos para classificação futura da importação automática da caixa institucional.';

COMMIT;