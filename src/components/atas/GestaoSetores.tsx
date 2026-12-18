import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { toast } from "sonner";
import { Plus, Pencil, Power, Building2, CornerDownRight, X, Save } from "lucide-react";

type Setor = { id: string; nome: string; parent_id: string | null; ativo: boolean; acesso_global: boolean };
type TipoCadastro = "tronco" | "subsetor";

export function GestaoSetores() {
  const qc = useQueryClient();
  const [tipo, setTipo] = useState<TipoCadastro>("tronco");
  const [nome, setNome] = useState("");
  const [paiId, setPaiId] = useState("");
  const [editandoId, setEditandoId] = useState<string | null>(null);
  const [editNome, setEditNome] = useState("");
  const [editPaiId, setEditPaiId] = useState("");
  const [subsetoresSelecionados, setSubsetoresSelecionados] = useState<string[]>([]);
  const [salvando, setSalvando] = useState(false);

  const q = useQuery({
    queryKey: ["gestao-setores-hierarquia"],
    queryFn: async () => {
      const { data, error } = await supabase.from("setores").select("id,nome,parent_id,ativo,acesso_global").order("nome");
      if (error) throw error;
      return (data ?? []) as Setor[];
    },
  });
  const setores = q.data ?? [];
  const troncos = useMemo(() => setores.filter(s => !s.parent_id), [setores]);
  const subsetores = (id: string) => setores.filter(s => s.parent_id === id);

  function iniciarEdicao(setor: Setor) {
    setEditandoId(setor.id);
    setEditNome(setor.nome);
    setEditPaiId(setor.parent_id ?? "");
    setSubsetoresSelecionados(setor.parent_id ? [] : setores.filter(s => s.parent_id === setor.id).map(s => s.id));
  }
  function cancelarEdicao() {
    setEditandoId(null); setEditNome(""); setEditPaiId(""); setSubsetoresSelecionados([]);
  }
  async function atualizarListas() {
    await Promise.all([
      qc.invalidateQueries({ queryKey: ["gestao-setores-hierarquia"] }),
      qc.invalidateQueries({ queryKey: ["setores-administracao"] }),
      qc.invalidateQueries({ queryKey: ["setor-usuario-painel"] }),
      qc.invalidateQueries({ queryKey: ["setores-permitidos-usuario"] }),
    ]);
  }
  async function criarSetor() {
    const nomeLimpo = nome.trim();
    if (!nomeLimpo) { toast.error("Informe o nome do setor."); return; }
    if (tipo === "subsetor" && !paiId) { toast.error("Selecione o setor tronco ao qual o subsetor ficará vinculado."); return; }
    if (setores.some(s => s.nome.trim().toLocaleLowerCase("pt-BR") === nomeLimpo.toLocaleLowerCase("pt-BR") && s.parent_id === (tipo === "tronco" ? null : paiId))) {
      toast.error("Já existe um setor com esse nome nessa hierarquia."); return;
    }
    setSalvando(true);
    try {
      const { error } = await supabase.from("setores").insert({ nome: nomeLimpo, parent_id: tipo === "tronco" ? null : paiId, ativo: true });
      if (error) throw error;
      setNome("");
      toast.success(tipo === "tronco" ? "Setor tronco criado." : "Subsetor criado e vinculado ao setor tronco.");
      await atualizarListas();
    } catch (e) { const detalhe = e && typeof e === "object" && "message" in e ? String((e as { message?: unknown }).message ?? "") : ""; toast.error(detalhe || "Não foi possível criar o setor."); }
    finally { setSalvando(false); }
  }
  async function salvarEdicao(setor: Setor) {
    const nomeLimpo = editNome.trim();
    if (!nomeLimpo) { toast.error("Informe o nome do setor."); return; }
    if (editPaiId === setor.id) { toast.error("Um setor não pode ser vinculado a ele mesmo."); return; }
    if (editPaiId && setores.some(s => s.id === editPaiId && s.parent_id)) {
      toast.error("Selecione um setor tronco. Não é permitido criar hierarquia circular ou níveis adicionais."); return;
    }
    if (setores.some(s => s.id !== setor.id && s.nome.trim().toLocaleLowerCase("pt-BR") === nomeLimpo.toLocaleLowerCase("pt-BR") && s.parent_id === (editPaiId || null))) {
      toast.error("Já existe um setor com esse nome nessa hierarquia."); return;
    }
    setSalvando(true);
    try {
      if (!setor.parent_id) {
        const disponiveis = setores.filter(s => !s.parent_id && s.id !== setor.id);
        const vinculadosAtuais = setores.filter(s => s.parent_id === setor.id);
        const { error: erroNome } = await supabase.from("setores").update({ nome: nomeLimpo }).eq("id", setor.id);
        if (erroNome) throw erroNome;
        const idsParaVincular = new Set(subsetoresSelecionados);
        for (const candidato of disponiveis) {
          if (idsParaVincular.has(candidato.id)) {
            const { error } = await supabase.from("setores").update({ parent_id: setor.id }).eq("id", candidato.id);
            if (error) throw error;
          }
        }
        for (const filho of vinculadosAtuais) {
          if (!idsParaVincular.has(filho.id)) {
            const { error } = await supabase.from("setores").update({ parent_id: null }).eq("id", filho.id);
            if (error) throw error;
          }
        }
      } else {
        const { error } = await supabase.from("setores").update({ nome: nomeLimpo, parent_id: editPaiId || null }).eq("id", setor.id);
        if (error) throw error;
      }
      cancelarEdicao();
      toast.success("Setor atualizado.");
      await atualizarListas();
    } catch (e) { const detalhe = e && typeof e === "object" && "message" in e ? String((e as { message?: unknown }).message ?? "") : ""; toast.error(detalhe || "Não foi possível atualizar o setor."); }
    finally { setSalvando(false); }
  }
  async function alternar(setor: Setor) {
    if (setor.ativo && subsetores(setor.id).some(s => s.ativo)) {
      toast.error("Desative primeiro os subsetores ativos vinculados a este setor tronco."); return;
    }
    setSalvando(true);
    try {
      const { error } = await supabase.from("setores").update({ ativo: !setor.ativo }).eq("id", setor.id);
      if (error) throw error;
      toast.success(setor.ativo ? "Setor desativado. O histórico foi preservado." : "Setor reativado.");
      await atualizarListas();
    } catch (e) { const detalhe = e && typeof e === "object" && "message" in e ? String((e as { message?: unknown }).message ?? "") : ""; toast.error(detalhe || "Não foi possível alterar a situação do setor."); }
    finally { setSalvando(false); }
  }

  const formularioEdicao = (setor: Setor) => <div className="mt-3 space-y-3 rounded-lg bg-muted/40 p-3">
    <div className="grid gap-2 sm:grid-cols-[1fr_auto] sm:items-end"><div className="space-y-1"><Label>Nome</Label><Input value={editNome} onChange={e => setEditNome(e.target.value)} /></div><div className="flex gap-2"><Button size="sm" onClick={() => void salvarEdicao(setor)} disabled={salvando}><Save className="mr-1 h-4 w-4"/>Salvar</Button><Button size="sm" variant="outline" onClick={cancelarEdicao} disabled={salvando}><X className="h-4 w-4"/></Button></div></div>
    {setor.parent_id ? <div className="space-y-1"><Label>Vinculado ao setor tronco</Label><select className="h-10 w-full rounded-md border bg-background px-3 text-sm" value={editPaiId} onChange={e => setEditPaiId(e.target.value)}><option value="">Nenhum — tornar setor tronco</option>{troncos.filter(t => t.id !== setor.id).map(t => <option key={t.id} value={t.id}>{t.nome}</option>)}</select></div> : <div className="space-y-2"><div><Label>Subsetores vinculados</Label><p className="text-xs text-muted-foreground">Marque os setores que devem ficar vinculados a este tronco. Os demais permanecerão sem vínculo.</p></div><div className="grid gap-2 sm:grid-cols-2">{setores.filter(s => s.id !== setor.id && (!s.parent_id || s.parent_id === setor.id)).map(candidato => <label key={candidato.id} className="flex cursor-pointer items-center gap-2 rounded-md border bg-background p-2 text-sm"><input type="checkbox" className="h-4 w-4" checked={subsetoresSelecionados.includes(candidato.id)} onChange={e => setSubsetoresSelecionados(atual => e.target.checked ? [...atual, candidato.id] : atual.filter(id => id !== candidato.id))}/><span>{candidato.nome}</span>{!candidato.parent_id && <span className="ml-auto text-xs text-muted-foreground">Sem vínculo</span>}</label>)}</div>{setores.filter(s => s.id !== setor.id && (!s.parent_id || s.parent_id === setor.id)).length === 0 && <p className="text-sm text-muted-foreground">Não há setores disponíveis para vincular.</p>}</div>}
  </div>

  return <section className="space-y-5 rounded-2xl border bg-card p-4 sm:p-5">
    <div><h3 className="text-lg font-semibold">Gestão de Setores</h3><p className="text-sm text-muted-foreground">Cadastre setores troncos, vincule subsetores e edite a estrutura organizacional existente.</p></div>

    <div className="space-y-3 rounded-xl border p-3 sm:p-4">
      <div className="flex flex-wrap gap-2">
        <Button type="button" size="sm" variant={tipo === "tronco" ? "default" : "outline"} onClick={() => setTipo("tronco")}><Building2 className="mr-1 h-4 w-4"/>Criar setor tronco</Button>
        <Button type="button" size="sm" variant={tipo === "subsetor" ? "default" : "outline"} onClick={() => setTipo("subsetor")}><CornerDownRight className="mr-1 h-4 w-4"/>Criar subsetor</Button>
      </div>
      <div className="grid gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
        <div className="space-y-1.5"><Label>{tipo === "tronco" ? "Nome do setor tronco" : "Nome do subsetor"}</Label><Input value={nome} onChange={e => setNome(e.target.value)} placeholder={tipo === "tronco" ? "Ex.: Secretaria de Saúde" : "Ex.: Atenção Básica"} /></div>
        {tipo === "subsetor" ? <div className="space-y-1.5"><Label>Setor tronco *</Label><select className="h-10 w-full rounded-md border bg-background px-3 text-sm" value={paiId} onChange={e => setPaiId(e.target.value)}><option value="">Selecione o setor tronco</option>{troncos.filter(t => t.ativo).map(t => <option key={t.id} value={t.id}>{t.nome}</option>)}</select></div> : <div className="hidden sm:block text-sm text-muted-foreground">Será criado como setor principal, sem vínculo superior.</div>}
        <Button onClick={() => void criarSetor()} disabled={salvando}><Plus className="mr-1 h-4 w-4"/>Criar</Button>
      </div>
    </div>

    {q.isLoading ? <p className="text-sm text-muted-foreground">Carregando estrutura de setores...</p> : q.isError ? <p className="text-sm text-destructive">Não foi possível carregar os setores. {(q.error as Error)?.message}</p> : troncos.length === 0 ? <div className="rounded-xl border border-dashed p-8 text-center text-sm text-muted-foreground">Nenhum setor tronco cadastrado. Crie o primeiro acima.</div> :
      <div className="space-y-3">
        <div className="flex items-center justify-between"><h4 className="font-semibold">Estrutura organizacional</h4><span className="text-xs text-muted-foreground">{troncos.length} setor(es) tronco · {setores.filter(s=>s.parent_id).length} subsetor(es)</span></div>
        {troncos.map(tronco => <div key={tronco.id} className="rounded-xl border p-3 sm:p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex min-w-0 items-center gap-2"><Building2 className="h-5 w-5 shrink-0 text-primary"/><div><div className="font-semibold">{tronco.nome}</div><div className="text-xs text-muted-foreground">Setor tronco · {tronco.ativo ? "Ativo" : "Inativo"}</div></div></div>
            <div className="flex gap-2"><Button size="sm" variant="outline" onClick={() => iniciarEdicao(tronco)}><Pencil className="mr-1 h-3.5 w-3.5"/>Editar tronco</Button><Button size="sm" variant="outline" onClick={() => void alternar(tronco)} disabled={salvando}><Power className="mr-1 h-3.5 w-3.5"/>{tronco.ativo ? "Desativar" : "Reativar"}</Button></div>
          </div>
          {editandoId === tronco.id && formularioEdicao(tronco)}
          <div className="mt-3 space-y-2 border-l-2 border-muted pl-4">
            {subsetores(tronco.id).length === 0 ? <p className="py-2 text-sm text-muted-foreground">Nenhum subsetor vinculado.</p> : subsetores(tronco.id).map(sub => <div key={sub.id} className="rounded-lg bg-muted/20 p-3">
              <div className="flex flex-wrap items-center justify-between gap-2"><div className="flex min-w-0 items-center gap-2"><CornerDownRight className="h-4 w-4 shrink-0 text-muted-foreground"/><div><div className="text-sm font-medium">{sub.nome}</div><div className="text-xs text-muted-foreground">Subsetor · {sub.ativo ? "Ativo" : "Inativo"}</div></div></div><div className="flex gap-2"><Button size="sm" variant="outline" onClick={() => iniciarEdicao(sub)}><Pencil className="mr-1 h-3.5 w-3.5"/>Editar</Button><Button size="sm" variant="outline" onClick={() => void alternar(sub)} disabled={salvando}><Power className="mr-1 h-3.5 w-3.5"/>{sub.ativo ? "Desativar" : "Reativar"}</Button></div></div>
              {editandoId === sub.id && formularioEdicao(sub)}
            </div>)}
          </div>
        </div>)}
      </div>}
  </section>;
}
