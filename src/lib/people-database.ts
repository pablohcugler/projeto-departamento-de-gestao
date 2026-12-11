import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { supabase } from "@/integrations/supabase/client";

// Supplemental types for checked-in people-management migrations. This does
// not create tables or imply that the migrations have run in this environment.
type Table<Row, Required extends keyof Row = never> = {
  Row: Row;
  Insert: Pick<Row, Required> & Partial<Omit<Row, Required>>;
  Update: Partial<Row>;
  Relationships: [];
};
type Audit = { created_at: string; updated_at: string; created_by: string | null };
type FeriasServidor = Audit & {
  id: string; nome: string; matricula: string | null; cargo: string | null;
  cbo: string | null; regime_juridico: "CLT" | "Estatutário" | null;
  setor_id: string; motorista: boolean; condutor_id: string | null;
  data_admissao: string | null; periodo_aquisitivo_inicio: string | null;
  ultimo_gozo_inicio: string | null; ultimo_gozo_fim: string | null;
  ativo: boolean; observacoes: string | null;
};
type FeriasRegistro = Audit & {
  id: string; servidor_id: string; periodo_aquisitivo_inicio: string | null;
  periodo_aquisitivo_fim: string | null; dias_direito: number;
  inicio: string; fim: string; dias_gozo: number; dias_abono_pecuniario: number;
  adiantamento_13o: boolean; status: string; observacoes: string | null;
};
type FeriasRegra = {
  regime_juridico: "CLT" | "Estatutário"; meses_periodo_aquisitivo: number;
  dias_direito_padrao: number; permitir_parcelamento: boolean; maximo_parcelas: number;
  minimo_dias_parcela: number; permitir_abono_pecuniario: boolean; dias_abono_maximo: number;
  permitir_adiantamento_13o: boolean; dias_alerta_vencimento: number;
  regras_adicionais: string | null; updated_at: string; updated_by: string | null;
};
type RhServidor = Audit & {
  id: string; nome_completo: string; cpf: string; matricula: string | null;
  data_admissao: string; funcao: string; setor_id: string; ativo: boolean;
  updated_by: string | null;
};
type RhRegistro = {
  id: string; servidor_id: string; setor_id: string; competencia: string;
  tipo: "Esquecimento" | "Reposição" | "Horas a compensar";
  data_referencia: string; horario: string | null; hora_entrada: string | null;
  hora_saida: string | null; justificativa: string; minutos_calculados: number;
  natureza_horas: string; status_conferencia: "Pendente de conferência" | "Conferido" | "Não aceito";
  justificativa_nao_aceite: string | null; conferido_por: string | null;
  conferido_em: string | null; servidor_comunicado: boolean;
  servidor_comunicado_em: string | null; created_at: string; updated_at: string;
};
type RhCompetencia = {
  setor_id: string; competencia: string; encerrada: boolean;
  encerrada_por: string | null; encerrada_em: string | null;
};
type RhBancoHorasMovimento = {
  id: string;
  servidor_id: string;
  setor_id: string;
  categoria: "devedoras" | "compensacao";
  tipo_movimento: "lancamento_manual_divida" | "lancamento_manual_compensacao" | "reposicao" | "horas_a_compensar";
  minutos: number;
  observacao: string;
  intercorrencia_id: string | null;
  created_by: string | null;
  created_at: string;
};
type PeopleDatabase = Omit<Database, "public"> & {
  public: Omit<Database["public"], "Tables" | "Functions"> & {
    Tables: Database["public"]["Tables"] & {
      gestao_ferias_servidores: Table<FeriasServidor, "nome" | "setor_id">;
      gestao_ferias_registros: Table<FeriasRegistro, "servidor_id" | "inicio" | "fim">;
      gestao_ferias_regras_regime: Table<FeriasRegra, "regime_juridico">;
      gestao_rh_servidores: Table<RhServidor, "nome_completo" | "cpf" | "data_admissao" | "funcao" | "setor_id">;
      gestao_rh_intercorrencias_externas: Table<RhRegistro>;
      gestao_rh_competencias: Table<RhCompetencia, "setor_id" | "competencia">;
      gestao_rh_banco_horas_movimentos: Table<RhBancoHorasMovimento, "servidor_id" | "setor_id" | "categoria" | "tipo_movimento" | "minutos" | "observacao">;
    };
    Functions: Database["public"]["Functions"] & {
      gestao_rh_conferir_intercorrencia: {
        Args: { p_registro_id: string; p_aceita: boolean; p_justificativa?: string | null };
        Returns: undefined;
      };
      gestao_rh_marcar_servidor_comunicado: { Args: { p_registro_id: string }; Returns: undefined };
      gestao_rh_encerrar_competencia: { Args: { p_competencia: string }; Returns: undefined };
      gestao_rh_banco_horas_lancar_manual: {
        Args: { p_servidor_id: string; p_categoria: "devedoras" | "compensacao"; p_horas: number; p_minutos: number; p_observacao: string };
        Returns: string;
      };
    };
  };
};

// Reuse the generated client's session, transport and RLS; never create a
// second authentication client or modify generated definitions by hand.
export const peopleDatabase = supabase as unknown as SupabaseClient<PeopleDatabase>;