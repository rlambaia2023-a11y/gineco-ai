import React, { useEffect, useState } from "react";
import { base44 } from "@/api/base44Client";
import { Button } from "@/components/ui/button";
import { UserCheck, Loader2 } from "lucide-react";

// Área do administrador master: aprova ou recusa os cadastros novos.
// Quem não é master recebe o aviso do servidor e não vê a lista.
export default function Aprovacoes() {
  const [usuarios, setUsuarios] = useState(null);
  const [erro, setErro] = useState("");
  const [agindo, setAgindo] = useState("");

  const carregar = async () => {
    try {
      const data = await base44.admin.listarUsuarios();
      setUsuarios(data.usuarios || []);
      setErro("");
    } catch (err) {
      setErro(err.message || "Não foi possível carregar os cadastros.");
      setUsuarios([]);
    }
  };

  useEffect(() => { carregar(); }, []);

  const agir = async (email, aprovar) => {
    setAgindo(email);
    try {
      if (aprovar) await base44.admin.aprovarUsuario(email);
      else await base44.admin.recusarUsuario(email);
      await carregar();
    } catch (err) {
      setErro(err.message || "Não foi possível concluir. Tente de novo.");
    } finally {
      setAgindo("");
    }
  };

  const pendentes = (usuarios || []).filter((u) => u.status === "pendente");
  const demais = (usuarios || []).filter((u) => u.status !== "pendente");
  const rotulo = { aprovado: "Aprovada", pendente: "Aguardando aprovação", recusado: "Recusada" };

  return (
    <div className="max-w-3xl mx-auto p-4 md:p-8">
      <h1 className="text-2xl font-bold text-gray-800 flex items-center gap-2">
        <UserCheck className="w-6 h-6" /> Aprovações de cadastro
      </h1>
      <p className="text-sm text-gray-600 mt-2">
        Cadastro novo só entra depois da aprovação do administrador master.
        Contas antigas, que já entravam, continuam ativas.
      </p>
      {erro && (
        <div className="mt-4 p-3 rounded-lg bg-destructive/10 text-destructive text-sm">{erro}</div>
      )}
      {usuarios === null ? (
        <p className="mt-6 text-gray-600 flex items-center gap-2">
          <Loader2 className="w-4 h-4 animate-spin" /> Carregando cadastros...
        </p>
      ) : (
        <>
          <h2 className="text-lg font-semibold text-gray-800 mt-8">
            Aguardando aprovação ({pendentes.length})
          </h2>
          {pendentes.length === 0 ? (
            <p className="text-sm text-gray-600 mt-2">Nenhum cadastro aguardando aprovação.</p>
          ) : (
            <div className="mt-3 space-y-3">
              {pendentes.map((u) => (
                <div key={u.email} className="flex flex-wrap items-center gap-3 bg-white border border-amber-200 rounded-xl p-4">
                  <div className="flex-1 min-w-0">
                    <p className="font-medium text-gray-800 break-all">{u.email}</p>
                    <p className="text-xs text-gray-500">
                      Cadastro em {u.created_date ? new Date(u.created_date).toLocaleString("pt-BR") : "data não registrada"}
                    </p>
                  </div>
                  <Button onClick={() => agir(u.email, true)} disabled={agindo === u.email}>
                    Aprovar
                  </Button>
                  <Button variant="outline" onClick={() => agir(u.email, false)} disabled={agindo === u.email}>
                    Recusar
                  </Button>
                </div>
              ))}
            </div>
          )}
          <h2 className="text-lg font-semibold text-gray-800 mt-8">Contas ({demais.length})</h2>
          <div className="mt-3 space-y-2">
            {demais.map((u) => (
              <div key={u.email} className="flex flex-wrap items-center gap-3 bg-white border border-gray-100 rounded-xl p-3">
                <p className="flex-1 min-w-0 font-medium text-gray-800 break-all">{u.email}</p>
                <span className="text-xs text-gray-500">
                  {rotulo[u.status] || u.status}{u.admin ? " · administrador master" : ""}
                </span>
                {u.status === "recusado" && (
                  <Button size="sm" variant="outline" onClick={() => agir(u.email, true)} disabled={agindo === u.email}>
                    Aprovar
                  </Button>
                )}
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
