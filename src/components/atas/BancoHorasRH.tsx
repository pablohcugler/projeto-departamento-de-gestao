import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, Clock3, History, Plus, Search, Wallet, WalletCards } from "lucide-react";
import { peopleDatabase as supabase } from "@/lib/people-database";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Badge } from "@/components/ui/badge";
import { toast } from "sonner";

type ServidorBanco = {
  id: string;
  nome_completo: string;
  matricula: string | null;
  funcao: string;
  setor_id: string;
  ativo: boolean;
};

type MovimentoBanco = {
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

type SaldoServidor = { devedoras: number; compensacao: number };

const tempo = (minutos: number) => {
  const absoluto = Math.abs(minutos);
  return `${String(Math.floor(absoluto / 60)).padStart(2, "0")}h ${String(absoluto % 60).padStart(2, "0")}min`;
};

const calcularSaldoLiquido = (saldo: SaldoServidor) => saldo.devedoras - saldo.compensacao;
const descreverSaldo = (minutos: number) =>
  minutos > 0 ? `Ainda deve ${tempo(minutos)}` :
    minutos < 0 ? `Saldo positivo ${tempo(minutos)}` :
      "Saldo quitado";

const movimentoTitulo = (movimento: MovimentoBanco) => {
  switch (movimento.tipo_movimento) {
    case "lancamento_manual_divida": return "Registro do saldo inicial devedoras";
    case "lancamento_manual_compensacao": return "Saldo inicial de horas disponíveis";
    case "reposicao": return "Reposição aceita";
    case "horas_a_compensar": return "Horas a compensar aceitas";
  }
};

const valorMovimento = (minutos: number) => `${minutos > 0 ? "+" : "−"}${tempo(minutos)}`;

export function BancoHorasRH({
  setorId,
  setorNome,
  onVoltar,
}: {
  setorId: string;
  setorNome: string;
  onVoltar: () => void;
}) {
  const qc = useQueryClient();
  const [busca, setBusca] = useState("");
  const [servidorExtratoId, setServidorExtratoId] = useState<string | null>(null);
  const [dialogLancamento, setDialogLancamento] = useState(false);
  const [servidorLancamentoId, setServidorLancamentoId] = useState("");
  const [categoria, setCategoria] = useState<"devedoras" | "compensacao">("compensacao");
  const [horas, setHoras] = useState("0");
  const [minutos, setMinutos] = useState("0");
  const [observacao, setObservacao] = useState("");
  const [salvando, setSalvando] = useState(false);

  const servidoresQ = useQuery({
    queryKey: ["rh-banco-horas-servidores", setorId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("gestao_rh_servidores")
        .select("id,nome_completo,matricula,funcao,setor_id,ativo")
        .eq("setor_id", setorId)
        .eq("ativo", true)
        .order("nome_completo");
      if (error) throw error;
      return data as ServidorBanco[];
    },
  });

  const movimentosQ = useQuery({
    queryKey: ["rh-banco-horas-movimentos", setorId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("gestao_rh_banco_horas_movimentos")
        .select("*")
        .eq("setor_id", setorId)
        .order("created_at", { ascending: false });
      if (error) throw error;
      return data as MovimentoBanco[];
    },
  });

  const servidores = servidoresQ.data ?? [];
  const movimentos = movimentosQ.data ?? [];
  const saldos = useMemo(() => {
    const resultado = new Map<string, SaldoServidor>();
    for (const movimento of movimentos) {
      const atual = resultado.get(movimento.servidor_id) ?? { devedoras: 0, compensacao: 0 };
      if (movimento.categoria === "devedoras") atual.devedoras += movimento.minutos;
      else atual.compensacao += movimento.minutos;
      resultado.set(movimento.servidor_id, atual);
    }
    return resultado;
  }, [movimentos]);

  const servidoresComSaldo = useMemo(() => {
    const termo = busca.trim().toLocaleLowerCase("pt-BR");
    return servidores.filter((servidor) => {
      const saldo = saldos.get(servidor.id) ?? { devedoras: 0, compensacao: 0 };
      const possuiSaldo = calcularSaldoLiquido(saldo) !== 0;
      const corresponde = !termo || [servidor.nome_completo, servidor.matricula ?? "", servidor.funcao]
        .some((valor) => valor.toLocaleLowerCase("pt-BR").includes(termo));
      return possuiSaldo && corresponde;
    });
  }, [servidores, saldos, busca]);

  const totalDevedor = [...saldos.values()].reduce((total, saldo) => total + Math.max(0, calcularSaldoLiquido(saldo)), 0);
  const totalSaldoPositivo = [...saldos.values()].reduce((total, saldo) => total + Math.max(0, -calcularSaldoLiquido(saldo)), 0);
  const servidorExtrato = servidores.find((servidor) => servidor.id === servidorExtratoId) ?? null;

  const extrato = useMemo(() => {
    if (!servidorExtratoId) return [];
    let saldoDevedor = 0;
    let saldoCompensacao = 0;
    return movimentos
      .filter((movimento) => movimento.servidor_id === servidorExtratoId)
      .slice()
      .sort((a, b) => a.created_at.localeCompare(b.created_at))
      .map((movimento) => {
        if (movimento.categoria === "devedoras") saldoDevedor += movimento.minutos;
        else saldoCompensacao += movimento.minutos;
        return { ...movimento, saldoDevedor, saldoCompensacao, saldoLiquidoMinutos: saldoDevedor - saldoCompensacao };
      })
      .reverse();
  }, [movimentos, servidorExtratoId]);

  function abrirLancamento() {
    setServidorLancamentoId(servidores[0]?.id ?? "");
    setCategoria("compensacao");
    setHoras("0");
    setMinutos("0");
    setObservacao("");
    setDialogLancamento(true);
  }

  async function salvarLancamento() {
    const quantidadeHoras = Number(horas);
    const quantidadeMinutos = Number(minutos);
    if (!servidorLancamentoId) return void toast.error("Selecione o servidor.");
    if (!Number.isInteger(quantidadeHoras) || quantidadeHoras < 0 || !Number.isInteger(quantidadeMinutos) || quantidadeMinutos < 0 || quantidadeMinutos > 59 || quantidadeHoras * 60 + quantidadeMinutos <= 0) {
      return void toast.error("Informe uma quantidade válida de horas e minutos.");
    }
    if (observacao.trim().length < 5) return void toast.error("Informe uma observação com pelo menos 5 caracteres.");

    setSalvando(true);
    try {
      const { error } = await supabase.rpc("gestao_rh_banco_horas_lancar_manual", {
        p_servidor_id: servidorLancamentoId,
        p_categoria: categoria,
        p_horas: quantidadeHoras,
        p_minutos: quantidadeMinutos,
        p_observacao: observacao.trim(),
      });
      if (error) throw error;
      toast.success("Lançamento registrado no extrato do servidor.");
      setDialogLancamento(false);
      await qc.invalidateQueries({ queryKey: ["rh-banco-horas-movimentos", setorId] });
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Não foi possível registrar o lançamento.");
    } finally {
      setSalvando(false);
    }
  }

  const carregando = servidoresQ.isLoading || movimentosQ.isLoading;
  const erro = servidoresQ.error ?? movimentosQ.error;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-2">
          <Button variant="ghost" onClick={onVoltar} className="-ml-3"><ArrowLeft className="h-4 w-4"/> Voltar às intercorrências</Button>
          <div className="app-eyebrow">RECURSOS HUMANOS · CONTROLE DE HORAS</div>
          <h2 className="text-2xl font-semibold tracking-tight">Banco de horas · {setorNome}</h2>
          <p className="text-sm text-muted-foreground">Consulte saldos, registre créditos manuais e acompanhe o extrato individual de cada servidor.</p>
        </div>
        <Button onClick={abrirLancamento} disabled={servidores.length === 0}><Plus className="h-4 w-4"/> Registrar saldo inicial</Button>
      </div>

      {carregando ? (
        <div className="rounded-xl border p-8 text-center text-sm text-muted-foreground">Carregando saldos e movimentações...</div>
      ) : erro ? (
        <div className="rounded-xl border border-destructive/30 p-5 text-sm text-destructive">
          Não foi possível carregar o banco de horas. Verifique se o SQL do banco de horas já foi aplicado no Supabase local.
          <p className="mt-2 text-xs">{erro instanceof Error ? erro.message : ""}</p>
        </div>
      ) : (
        <>
          <div className="grid gap-3 sm:grid-cols-3">
            <div className="rounded-xl border border-border/60 bg-card px-4 py-3">
              <p className="text-xs font-medium text-muted-foreground">Servidores com saldo líquido</p>
              <p className="mt-1 text-2xl font-semibold tabular-nums">{servidoresComSaldo.length}</p>
            </div>
            <div className="rounded-xl border border-rose-200/70 bg-rose-50/60 px-4 py-3 dark:border-rose-900/60 dark:bg-rose-950/20">
              <p className="text-xs font-medium text-rose-800 dark:text-rose-300">Total ainda devido após compensações</p>
              <p className="mt-1 text-2xl font-semibold tabular-nums text-rose-900 dark:text-rose-200">{tempo(totalDevedor)}</p>
            </div>
            <div className="rounded-xl border border-emerald-200/70 bg-emerald-50/60 px-4 py-3 dark:border-emerald-900/60 dark:bg-emerald-950/20">
              <p className="text-xs font-medium text-emerald-800 dark:text-emerald-300">Total de saldo positivo</p>
              <p className="mt-1 text-2xl font-semibold tabular-nums text-emerald-900 dark:text-emerald-200">{tempo(totalSaldoPositivo)}</p>
            </div>
          </div>

          <section className="overflow-hidden rounded-2xl border border-border/60 bg-card shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border/60 px-5 py-4">
              <div><h3 className="text-sm font-semibold">Saldo líquido por servidor</h3><p className="mt-0.5 text-xs text-muted-foreground">O saldo positivo em compensações é abatido das horas devedoras.</p></div>
              <div className="relative w-full sm:max-w-xs">
                <Search className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground"/>
                <Input value={busca} onChange={(event) => setBusca(event.target.value)} placeholder="Buscar servidor..." className="h-9 pl-9"/>
              </div>
            </div>
            {servidoresComSaldo.length === 0 ? (
              <div className="px-6 py-14 text-center">
                <WalletCards className="mx-auto h-8 w-8 text-muted-foreground/60"/>
                <p className="mt-3 text-sm font-medium">Nenhum servidor com saldo registrado</p>
                <p className="mt-1 text-xs text-muted-foreground">Use “Lançar horas manualmente” para informar o saldo inicial do servidor.</p>
              </div>
            ) : (
              <div className="divide-y divide-border/60">
                {servidoresComSaldo.map((servidor) => {
                  const saldo = saldos.get(servidor.id) ?? { devedoras: 0, compensacao: 0 };
                  const saldoLiquido = calcularSaldoLiquido(saldo);
                  return (
                    <button
                      type="button"
                      key={servidor.id}
                      onClick={() => setServidorExtratoId(servidor.id)}
                      className="grid w-full grid-cols-1 items-center gap-2 px-4 py-3 text-left transition-colors hover:bg-muted/30 sm:grid-cols-[minmax(0,1.2fr)_minmax(10rem,0.8fr)_minmax(12rem,1fr)_auto] sm:px-5"
                    >
                      <span className="min-w-0">
                        <span className="block truncate text-sm font-semibold">{servidor.nome_completo}</span>
                        <span className="mt-0.5 block text-xs text-muted-foreground">{servidor.funcao}{servidor.matricula ? " · Matrícula " + servidor.matricula : ""}</span>
                      </span>
                      <span>
                        <span className="block text-[11px] text-muted-foreground">Saldo líquido</span>
                        <span className={saldoLiquido > 0 ? "text-sm font-semibold tabular-nums text-rose-700 dark:text-rose-300" : "text-sm font-semibold tabular-nums text-emerald-700 dark:text-emerald-300"}>{descreverSaldo(saldoLiquido)}</span>
                      </span>
                      <span className="text-xs leading-relaxed text-muted-foreground">
                        Devedoras: {tempo(saldo.devedoras)} · Compensações: {tempo(saldo.compensacao)}
                      </span>
                      <span className="text-xs font-semibold text-primary">Ver extrato →</span>
                    </button>
                  );
                })}
              </div>
            )}
          </section>
        </>
      )}

      <Dialog open={dialogLancamento} onOpenChange={setDialogLancamento}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-xl">
          <DialogHeader><DialogTitle>Lançamento manual de horas</DialogTitle></DialogHeader>
          <div className="space-y-4">
            <div className="space-y-1.5">
              <Label>Servidor *</Label>
              <select className="h-11 w-full rounded-md border border-input bg-background px-3 text-sm" value={servidorLancamentoId} onChange={(event) => setServidorLancamentoId(event.target.value)}>
                <option value="">Selecione o servidor</option>
                {servidores.map((servidor) => <option key={servidor.id} value={servidor.id}>{servidor.nome_completo}</option>)}
              </select>
            </div>
            <div className="space-y-2">
              <Label>Situação do saldo inicial *</Label>
              <div className="grid gap-2 sm:grid-cols-2">
                <Button
                  type="button"
                  variant={categoria === "devedoras" ? "default" : "outline"}
                  className={categoria === "devedoras" ? "h-auto min-h-11 whitespace-normal py-2" : "h-auto min-h-11 whitespace-normal py-2"}
                  onClick={() => setCategoria("devedoras")}
                  aria-pressed={categoria === "devedoras"}
                >
                  <Clock3 className="h-4 w-4 shrink-0"/> Tem horas devendo
                </Button>
                <Button
                  type="button"
                  variant={categoria === "compensacao" ? "default" : "outline"}
                  className="h-auto min-h-11 whitespace-normal py-2"
                  onClick={() => setCategoria("compensacao")}
                  aria-pressed={categoria === "compensacao"}
                >
                  <Wallet className="h-4 w-4 shrink-0"/> Tem horas sobrando
                </Button>
              </div>
              <p className="text-xs text-muted-foreground">
                Informe o saldo que o servidor já possui no início do controle: horas que ainda precisa repor ou horas disponíveis para compensação futura.
              </p>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5"><Label>Horas *</Label><Input type="number" min="0" step="1" value={horas} onChange={(event) => setHoras(event.target.value)}/></div>
              <div className="space-y-1.5"><Label>Minutos *</Label><Input type="number" min="0" max="59" step="1" value={minutos} onChange={(event) => setMinutos(event.target.value)}/></div>
            </div>
            <p className="text-xs text-muted-foreground">Exemplo: 01 hora e 25 minutos. Este saldo será registrado como ponto de partida no extrato individual e não poderá ser apagado pela tela.</p>
            <div className="space-y-1.5"><Label>Observação / justificativa *</Label><Textarea rows={3} maxLength={1000} value={observacao} onChange={(event) => setObservacao(event.target.value)} placeholder="Informe a origem do saldo inicial ou a referência do levantamento..."/></div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDialogLancamento(false)} disabled={salvando}>Cancelar</Button>
            <Button onClick={() => void salvarLancamento()} disabled={salvando}>{salvando ? "Registrando..." : "Salvar saldo inicial"}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={!!servidorExtratoId} onOpenChange={(open) => !open && setServidorExtratoId(null)}>
        <DialogContent className="max-h-[90vh] overflow-y-auto rounded-2xl sm:max-w-3xl">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2"><History className="h-4 w-4"/> Extrato individual de horas</DialogTitle>
          </DialogHeader>
          {servidorExtrato && (() => {
            const saldo = saldos.get(servidorExtrato.id) ?? { devedoras: 0, compensacao: 0 };
            return (
              <div className="space-y-4">
                <div>
                  <p className="font-semibold">{servidorExtrato.nome_completo}</p>
                  <p className="text-xs text-muted-foreground">{servidorExtrato.funcao}{servidorExtrato.matricula ? " · Matrícula " + servidorExtrato.matricula : ""}</p>
                </div>
                <div className="grid gap-2 sm:grid-cols-3">
                  <div className={calcularSaldoLiquido(saldo) > 0 ? "rounded-xl border border-rose-200/70 bg-rose-50/60 p-3 dark:border-rose-900/60 dark:bg-rose-950/20" : "rounded-xl border border-emerald-200/70 bg-emerald-50/60 p-3 dark:border-emerald-900/60 dark:bg-emerald-950/20"}>
                    <p className="text-xs text-muted-foreground">Saldo líquido</p>
                    <p className={calcularSaldoLiquido(saldo) > 0 ? "mt-1 text-xl font-semibold tabular-nums text-rose-900 dark:text-rose-200" : "mt-1 text-xl font-semibold tabular-nums text-emerald-900 dark:text-emerald-200"}>{descreverSaldo(calcularSaldoLiquido(saldo))}</p>
                  </div>
                  <div className="rounded-xl border border-rose-200/70 bg-rose-50/60 p-3 dark:border-rose-900/60 dark:bg-rose-950/20"><p className="text-xs text-rose-800 dark:text-rose-300">Horas devedoras</p><p className="mt-1 text-xl font-semibold tabular-nums text-rose-900 dark:text-rose-200">{tempo(saldo.devedoras)}</p></div>
                  <div className="rounded-xl border border-emerald-200/70 bg-emerald-50/60 p-3 dark:border-emerald-900/60 dark:bg-emerald-950/20"><p className="text-xs text-emerald-800 dark:text-emerald-300">Horas para compensação</p><p className="mt-1 text-xl font-semibold tabular-nums text-emerald-900 dark:text-emerald-200">{tempo(saldo.compensacao)}</p></div>
                </div>
                <div className="overflow-hidden rounded-xl border border-border/60">
                  <div className="border-b border-border/60 px-4 py-3"><p className="text-sm font-semibold">Movimentações</p><p className="text-xs text-muted-foreground">Extrato cronológico com saldo após cada lançamento.</p></div>
                  {extrato.length === 0 ? <p className="px-4 py-8 text-center text-xs text-muted-foreground">Nenhuma movimentação registrada.</p> : (
                    <div className="divide-y divide-border/60">
                      {extrato.map((movimento) => (
                        <div key={movimento.id} className="grid gap-2 px-4 py-3 sm:grid-cols-[minmax(0,1fr)_auto]">
                          <div className="min-w-0">
                            <p className="text-sm font-medium">{movimentoTitulo(movimento)}</p>
                            <p className="mt-0.5 text-xs text-muted-foreground">{new Date(movimento.created_at).toLocaleString("pt-BR")}</p>
                            <p className="mt-1 text-xs text-muted-foreground">{movimento.observacao}</p>
                          </div>
                          <div className="text-left sm:text-right">
                            <Badge variant="outline" className={movimento.categoria === "devedoras" ? "border-rose-200 text-rose-800 dark:border-rose-900 dark:text-rose-300" : "border-emerald-200 text-emerald-800 dark:border-emerald-900 dark:text-emerald-300"}>{movimento.categoria === "devedoras" ? "Horas devedoras" : "Compensação"}</Badge>
                            <p className={movimento.minutos < 0 ? "mt-1 text-sm font-semibold text-emerald-700 dark:text-emerald-300" : "mt-1 text-sm font-semibold text-foreground"}>{valorMovimento(movimento.minutos)}</p>
                            <p className="mt-0.5 text-[10px] text-muted-foreground">Devedoras: {tempo(movimento.saldoDevedor)} · Compensação: {tempo(movimento.saldoCompensacao)}</p>
                            <p className={movimento.saldoLiquidoMinutos > 0 ? "mt-0.5 text-[10px] font-medium text-rose-700 dark:text-rose-300" : "mt-0.5 text-[10px] font-medium text-emerald-700 dark:text-emerald-300"}>Saldo líquido após movimento: {descreverSaldo(movimento.saldoLiquidoMinutos)}</p>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            );
          })()}
        </DialogContent>
      </Dialog>
    </div>
  );
}
