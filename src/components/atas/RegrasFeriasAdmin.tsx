import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { toast } from "sonner";
import { CalendarClock, Save, ShieldCheck } from "lucide-react";

type Regime = "CLT" | "Estatutário";
type Regra = {
  regime_juridico: Regime;
  meses_periodo_aquisitivo: number;
  dias_direito_padrao: number;
  permitir_parcelamento: boolean;
  maximo_parcelas: number;
  minimo_dias_parcela: number;
  permitir_abono_pecuniario: boolean;
  dias_abono_maximo: number;
  permitir_adiantamento_13o: boolean;
  dias_alerta_vencimento: number;
  regras_adicionais: string | null;
};

const PADRAO: Regra = {
  regime_juridico: "CLT", meses_periodo_aquisitivo: 12, dias_direito_padrao: 30,
  permitir_parcelamento: false, maximo_parcelas: 1, minimo_dias_parcela: 1,
  permitir_abono_pecuniario: false, dias_abono_maximo: 10,
  permitir_adiantamento_13o: false, dias_alerta_vencimento: 60, regras_adicionais: "",
};

export function RegrasFeriasAdmin() {
  const qc = useQueryClient();
  const [formularios, setFormularios] = useState<Record<Regime, Regra>>({ CLT: { ...PADRAO }, Estatutário: { ...PADRAO, regime_juridico: "Estatutário" } });
  const [salvando, setSalvando] = useState<Regime | null>(null);
  const regrasQ = useQuery({
    queryKey: ["ferias-regras-regime"],
    queryFn: async () => {
      const { data, error } = await supabase.from("gestao_ferias_regras_regime").select("*").order("regime_juridico");
      if (error) throw error;
      return data as Regra[];
    },
  });
  useEffect(() => {
    if (!regrasQ.data) return;
    setFormularios((atual) => ({
      ...atual,
      ...Object.fromEntries(regrasQ.data.map((regra) => [regra.regime_juridico, { ...regra }])) as Partial<Record<Regime, Regra>>,
    }));
  }, [regrasQ.data]);

  function alterar<K extends keyof Regra>(regime: Regime, campo: K, valor: Regra[K]) {
    setFormularios((atual) => ({ ...atual, [regime]: { ...atual[regime], [campo]: valor } }));
  }

  async function salvar(regime: Regime) {
    const regra = formularios[regime];
    if (regra.meses_periodo_aquisitivo < 1 || regra.meses_periodo_aquisitivo > 36) return toast.error("Informe um prazo aquisitivo entre 1 e 36 meses.");
    if (regra.dias_direito_padrao < 1 || regra.dias_direito_padrao > 60) return toast.error("Informe os dias de direito entre 1 e 60.");
    if (regra.maximo_parcelas < 1 || regra.maximo_parcelas > 12) return toast.error("Informe o limite de parcelas entre 1 e 12.");
    if (regra.minimo_dias_parcela < 1 || regra.minimo_dias_parcela > 60) return toast.error("Informe o mínimo de dias por parcela entre 1 e 60.");
    if (regra.dias_abono_maximo < 0 || regra.dias_abono_maximo > 10) return toast.error("O limite de abono deve estar entre 0 e 10 dias.");
    if (regra.dias_alerta_vencimento < 1 || regra.dias_alerta_vencimento > 365) return toast.error("O alerta de vencimento deve estar entre 1 e 365 dias.");
    if (!regra.permitir_parcelamento && regra.maximo_parcelas !== 1) alterar(regime, "maximo_parcelas", 1);
    setSalvando(regime);
    try {
      const { data: usuario } = await supabase.auth.getUser();
      const { error } = await supabase.from("gestao_ferias_regras_regime").upsert({
        ...regra,
        maximo_parcelas: regra.permitir_parcelamento ? regra.maximo_parcelas : 1,
        updated_at: new Date().toISOString(),
        updated_by: usuario.user?.id ?? null,
      }, { onConflict: "regime_juridico" });
      if (error) throw error;
      await qc.invalidateQueries({ queryKey: ["ferias-regras-regime"] });
      toast.success("Regras do regime " + regime + " atualizadas.");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Não foi possível salvar as regras.");
    } finally {
      setSalvando(null);
    }
  }

  if (regrasQ.isLoading) return <div className="rounded-xl border p-5 text-sm text-muted-foreground">Carregando regras de férias...</div>;
  if (regrasQ.isError) return <div className="rounded-xl border border-destructive/30 p-5 text-sm text-destructive">Não foi possível consultar as regras. Aplique a migração complementar da Gestão de Férias. {regrasQ.error instanceof Error ? regrasQ.error.message : ""}</div>;

  return <section className="space-y-4 rounded-xl border bg-card p-4 sm:p-5">
    <div className="flex items-start gap-3">
      <div className="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-primary/10 text-primary"><CalendarClock className="h-5 w-5" /></div>
      <div><h4 className="font-semibold">Regras da Gestão de Férias por regime jurídico</h4><p className="text-sm text-muted-foreground">Configure os parâmetros utilizados na programação, validação de parcelas, abono e alertas.</p></div>
    </div>
    <div className="rounded-lg border border-amber-400/40 bg-amber-50 p-3 text-xs text-amber-950 dark:bg-amber-950/20 dark:text-amber-100">
      <strong>Importante:</strong> os parâmetros devem ser conferidos e ajustados conforme a legislação aplicável e o Estatuto dos Servidores de Cajati. O sistema executa as regras cadastradas pelo administrador e não substitui a análise jurídica ou de RH.
    </div>
    <div className="grid gap-4 xl:grid-cols-2">
      {(["CLT", "Estatutário"] as Regime[]).map((regime) => {
        const regra = formularios[regime];
        return <div key={regime} className="space-y-4 rounded-xl border p-4">
          <div className="flex items-center justify-between gap-2"><h5 className="text-base font-semibold">{regime}</h5><Badge variant="outline">Parâmetros próprios</Badge></div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1"><Label>Meses do período aquisitivo</Label><Input type="number" min="1" max="36" value={regra.meses_periodo_aquisitivo} onChange={(e) => alterar(regime, "meses_periodo_aquisitivo", Number(e.target.value))} /></div>
            <div className="space-y-1"><Label>Dias de direito padrão</Label><Input type="number" min="1" max="60" value={regra.dias_direito_padrao} onChange={(e) => alterar(regime, "dias_direito_padrao", Number(e.target.value))} /></div>
            <div className="space-y-1"><Label>Mínimo de dias por parcela</Label><Input type="number" min="1" max="60" value={regra.minimo_dias_parcela} onChange={(e) => alterar(regime, "minimo_dias_parcela", Number(e.target.value))} /></div>
            <div className="space-y-1"><Label>Máximo de parcelas</Label><Input type="number" min="1" max="12" value={regra.maximo_parcelas} disabled={!regra.permitir_parcelamento} onChange={(e) => alterar(regime, "maximo_parcelas", Number(e.target.value))} /></div>
            <div className="space-y-1"><Label>Limite de abono pecuniário (dias)</Label><Input type="number" min="0" max="10" value={regra.dias_abono_maximo} disabled={!regra.permitir_abono_pecuniario} onChange={(e) => alterar(regime, "dias_abono_maximo", Number(e.target.value))} /></div>
            <div className="space-y-1"><Label>Alertar antes do vencimento (dias)</Label><Input type="number" min="1" max="365" value={regra.dias_alerta_vencimento} onChange={(e) => alterar(regime, "dias_alerta_vencimento", Number(e.target.value))} /></div>
          </div>
          <div className="space-y-2 rounded-lg bg-muted/30 p-3">
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={regra.permitir_parcelamento} onChange={(e) => alterar(regime, "permitir_parcelamento", e.target.checked)} /> Permitir distribuição/parcelamento das férias</label>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={regra.permitir_abono_pecuniario} onChange={(e) => alterar(regime, "permitir_abono_pecuniario", e.target.checked)} /> Permitir abono pecuniário</label>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={regra.permitir_adiantamento_13o} onChange={(e) => alterar(regime, "permitir_adiantamento_13o", e.target.checked)} /> Permitir solicitação de adiantamento proporcional do 13º</label>
          </div>
          <div className="space-y-1"><Label>Regras adicionais / observações</Label><Textarea rows={3} value={regra.regras_adicionais ?? ""} onChange={(e) => alterar(regime, "regras_adicionais", e.target.value)} placeholder="Registre as condições específicas deste regime..." /></div>
          <div className="flex justify-end"><Button onClick={() => void salvar(regime)} disabled={salvando !== null}><Save className="h-4 w-4" /> {salvando === regime ? "Salvando..." : "Salvar regras de " + regime}</Button></div>
        </div>;
      })}
    </div>
    <p className="flex items-start gap-2 text-xs text-muted-foreground"><ShieldCheck className="mt-0.5 h-4 w-4 shrink-0" /> Somente administradores podem alterar estas regras. Os demais usuários apenas consultam os parâmetros aplicáveis ao regime do servidor.</p>
  </section>;
}
