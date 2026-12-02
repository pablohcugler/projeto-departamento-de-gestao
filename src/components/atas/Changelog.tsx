import { useState } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Badge } from "@/components/ui/badge";
import { ChevronDown, ChevronUp, History, PackageCheck } from "lucide-react";
import { HISTORICO_ATUALIZACOES, VERSAO_SISTEMA } from "@/lib/release-notes";

export function ChangelogDialog({ aberto, onFechar }: { aberto: boolean; onFechar: () => void }) {
  const [versoesExpandidas, setVersoesExpandidas] = useState<Set<string>>(() => new Set());

  function alternarVersao(versao: string) {
    setVersoesExpandidas((atuais) => {
      const proximas = new Set(atuais);
      if (proximas.has(versao)) proximas.delete(versao);
      else proximas.add(versao);
      return proximas;
    });
  }

  const atualizacaoAtual = HISTORICO_ATUALIZACOES[0];
  const versoesAnteriores = HISTORICO_ATUALIZACOES.slice(1);

  return (
    <Dialog open={aberto} onOpenChange={(open) => !open && onFechar()}>
      <DialogContent className="max-h-[85vh] max-w-2xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <History className="h-5 w-5" /> Novidades da versão
          </DialogTitle>
        </DialogHeader>

        <div className="flex items-center justify-between rounded-lg border bg-muted/30 p-3">
          <div>
            <div className="text-xs text-muted-foreground">Versão atual do sistema</div>
            <div className="text-lg font-semibold tabular-nums">{VERSAO_SISTEMA}</div>
          </div>
          <Badge><PackageCheck className="mr-1 h-3.5 w-3.5" /> Atualizado</Badge>
        </div>

        {atualizacaoAtual && (
          <article className="relative rounded-xl border p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="font-semibold">{atualizacaoAtual.titulo}</div>
              <div className="flex items-center gap-2">
                <Badge variant="secondary">Atual</Badge>
                <Badge variant="outline">v{atualizacaoAtual.versao}</Badge>
              </div>
            </div>
            <div className="mt-1 text-xs text-muted-foreground">{atualizacaoAtual.data}</div>
            <p className="mt-3 text-sm">{atualizacaoAtual.descricao}</p>
            <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-muted-foreground">
              {atualizacaoAtual.itens.map((item) => <li key={item}>{item}</li>)}
            </ul>
          </article>
        )}

        {versoesAnteriores.length > 0 && (
          <section className="space-y-2" aria-label="Versões anteriores">
            <div className="px-1 text-xs font-medium uppercase tracking-wide text-muted-foreground">
              Versões anteriores
            </div>
            {versoesAnteriores.map((nota) => {
              const expandida = versoesExpandidas.has(nota.versao);
              const conteudoId = "novidade-versao-" + nota.versao.replace(/\./g, "-");

              return (
                <article key={nota.versao} className="overflow-hidden rounded-lg border">
                  <button
                    type="button"
                    className="flex w-full items-center justify-between gap-3 px-3 py-3 text-left transition-colors hover:bg-muted/50"
                    onClick={() => alternarVersao(nota.versao)}
                    aria-expanded={expandida}
                    aria-controls={conteudoId}
                  >
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-medium">{nota.titulo}</span>
                      <span className="mt-1 block text-xs text-muted-foreground">
                        {nota.data} <span className="px-1">·</span> v{nota.versao}
                      </span>
                    </span>
                    {expandida
                      ? <ChevronUp className="h-4 w-4 shrink-0 text-muted-foreground" />
                      : <ChevronDown className="h-4 w-4 shrink-0 text-muted-foreground" />}
                  </button>

                  <div id={conteudoId} hidden={!expandida} className="border-t px-3 pb-3 pt-3">
                    <p className="text-sm">{nota.descricao}</p>
                    <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-muted-foreground">
                      {nota.itens.map((item) => <li key={item}>{item}</li>)}
                    </ul>
                  </div>
                </article>
              );
            })}
          </section>
        )}
      </DialogContent>
    </Dialog>
  );
}
