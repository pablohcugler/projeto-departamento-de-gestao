import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { toast } from "sonner";
import { Plus, Pencil, Power } from "lucide-react";

type Setor = { id: string; nome: string; parent_id: string | null; ativo: boolean; acesso_global: boolean };

export function GestaoSetores() {
  const qc = useQueryClient();
  const [nome, setNome] = useState("");
  const [pai, setPai] = useState("");
  const [editando, setEditando] = useState<Setor | null>(null);
  const q = useQuery({
    queryKey: ["gestao-setores-hierarquia"],
    queryFn: async () => {
      const { data, error } = await supabase.from("setores").select("id,nome,parent_id,ativo,acesso_global").order("nome");
      if (error) throw error;
      return data as Setor[];
    },
  });
  const setores = q.data ?? [];
  async function salvar() {
    const nomeFinal = (editando?.nome ?? nome).trim();
    if (!nomeFinal) { toast.error("Informe o nome do setor."); return; }
    try {
      if (editando) {
        const { error } = await supabase.from("setores").update({ nome: nomeFinal, parent_id: editando.parent_id }).eq("id", editando.id);
        if (error) throw error;
      } else {
        const { error } = await supabase.from("setores").insert({ nome: nomeFinal, parent_id: pai || null, ativo: true });
        if (error) throw error;
      }
      setNome(""); setPai(""); setEditando(null);
      await qc.invalidateQueries({ queryKey: ["gestao-setores-hierarquia"] });
      await qc.invalidateQueries({ queryKey: ["setores-administracao"] });
      toast.success(editando ? "Setor atualizado." : "Setor criado.");
    } catch (e) { toast.error(e instanceof Error ? e.message : "Não foi possível salvar o setor."); }
  }
  async function alternar(setor: Setor) {
    try {
      const { error } = await supabase.from("setores").update({ ativo: !setor.ativo }).eq("id", setor.id);
      if (error) throw error;
      await qc.invalidateQueries({ queryKey: ["gestao-setores-hierarquia"] });
      await qc.invalidateQueries({ queryKey: ["setores-administracao"] });
      toast.success(setor.ativo ? "Setor desativado. O histórico foi preservado." : "Setor reativado.");
    } catch (e) { toast.error(e instanceof Error ? e.message : "Não foi possível alterar o setor."); }
  }
  const pais = setores.filter(s => s.ativo && !s.parent_id);
  return <section className="space-y-4 rounded-2xl border bg-card p-4 sm:p-5">
    <div><h3 className="text-lg font-semibold">Gestão de Setores</h3><p className="text-sm text-muted-foreground">Crie setores principais e subsetores, edite a estrutura e desative setores sem apagar o histórico.</p></div>
    <div className="grid gap-3 rounded-xl border p-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
      <div className="space-y-1.5"><Label>Nome do setor</Label><Input value={editando?.nome ?? nome} onChange={e => editando ? setEditando({...editando,nome:e.target.value}) : setNome(e.target.value)} placeholder="Ex.: Secretaria de Saúde" /></div>
      <div className="space-y-1.5"><Label>Setor principal (opcional)</Label><select className="h-10 w-full rounded-md border bg-background px-3 text-sm" value={editando?.parent_id ?? pai} onChange={e => editando ? setEditando({...editando,parent_id:e.target.value || null}) : setPai(e.target.value)}><option value="">Nenhum — setor principal</option>{pais.filter(s=>s.id!==editando?.id).map(s=><option key={s.id} value={s.id}>{s.nome}</option>)}</select></div>
      <div className="flex gap-2"><Button onClick={()=>void salvar()}><Plus className="mr-1 h-4 w-4"/>{editando?"Salvar":"Criar setor"}</Button>{editando&&<Button variant="outline" onClick={()=>setEditando(null)}>Cancelar</Button>}</div>
    </div>
    {q.isLoading ? <p className="text-sm text-muted-foreground">Carregando setores...</p> : q.isError ? <p className="text-sm text-destructive">Não foi possível carregar os setores.</p> :
      <div className="overflow-x-auto rounded-xl border"><table className="w-full min-w-[560px] text-sm"><thead className="bg-muted text-left"><tr><th className="p-3">Setor</th><th className="p-3">Hierarquia</th><th className="p-3">Situação</th><th className="p-3 text-right">Ações</th></tr></thead><tbody>
      {setores.map(s=><tr key={s.id} className="border-t"><td className="p-3 font-medium">{s.nome}</td><td className="p-3 text-muted-foreground">{s.parent_id ? "↳ Subsetor de "+(setores.find(p=>p.id===s.parent_id)?.nome ?? "—") : "Setor principal"}</td><td className="p-3">{s.ativo?"Ativo":"Inativo"}</td><td className="p-3 text-right"><div className="flex justify-end gap-2"><Button size="sm" variant="outline" onClick={()=>setEditando(s)}><Pencil className="h-3.5 w-3.5"/></Button><Button size="sm" variant="outline" onClick={()=>void alternar(s)}><Power className="h-3.5 w-3.5"/></Button></div></td></tr>)}
      </tbody></table></div>}
  </section>;
}
