-- Identifica usuários que exercem a chefia imediata do setor.
-- Essa permissão é independente do perfil de administrador do sistema.
ALTER TABLE public.user_profiles
  ADD COLUMN IF NOT EXISTS chefe_setor boolean NOT NULL DEFAULT false;

COMMENT ON COLUMN public.user_profiles.chefe_setor IS
  'Indica se o usuário é chefe responsável pelo setor e pode autorizar uso excepcional de Abonada.';
