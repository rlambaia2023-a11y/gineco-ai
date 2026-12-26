import React, { useCallback, useEffect, useState } from "react";
import { base44 } from "@/api/base44Client";
import { Button } from "@/components/ui/button";
import { ShieldCheck, Loader2 } from "lucide-react";

// Auditoria e Uso (26/12/2026): tela só do administrador master.
// Mostra só metadado — quem entrou, quem abriu/criou/editou/excluiu
// qual caso pelo ID interno, consultas à IA por tema genérico e
// cadastros. Nome de paciente, texto de caso e resposta da IA nunca
// aparecem aqui. Quem não é master recebe o aviso do servidor.
const ROTULO_TIPO = {
  login_sucesso: "Login",
  login_falha: "Falha de login",
  logout: "Saída",
  cadastro_criado: "Cadastro criado",
  cadastro_aprovado: "Cadastro aprovado",
  cadastro_recusado: "Cadastro recusado",
  caso_aberto: "Caso aberto",
  caso_criado: "Caso criado",
  caso_editado: "Caso editado",
  caso_excluido: "Caso excluído",
  ia_consulta: "Consulta à IA",
  documento_baixado: "Documento baixado",
};

const quando = (v) => (v ? new Date(v).toLocaleString("pt-BR") : "—");

function Secao({ titulo, children }) {
  return (
    <section className="mt-8">
      <h2 className="text-lg font-semibold text-gray-800">{titulo}</h2>
      <div className="mt-3 space-y-2">{children}</div>
    </section>
  );
}

function Linha({ children }) {
  return (
    <div className="bg-white border border-gray-100 rounded-xl p-3 text-sm text-gray-700 break-all">
      {children}
    </div>
  );
}

export default function Auditoria() {
  const [dias, setDias] = useState(1);
  const [dados, setDados] = useState(null);
  const [erro, setErro] = useState("");

  const carregar = useCallback(async (periodo) => {
    try {
      const data = await base44.admin.auditoria(periodo);
      setDados(data);
      setErro("");
    } catch (err) {
      setErro(err.message || "Não foi possível carregar a auditoria.");
      setDados(null);
    }
  }, []);

  useEffect(() => { carregar(dias); }, [dias, carregar]);

  const t = dados?.totais || {};
  const cartoes = [
    ["Profissionais ativas", t.ativos],
    ["Logins", t.logins],
    ["Falhas de login", t.falhas],
    ["Casos abertos", t.casos_abertos],
    ["Casos criados", t.casos_criados],
    ["Casos editados", t.casos_editados],
    ["Casos excluídos", t.casos_excluidos],
    ["Consultas à IA", t.ia],
    ["Documentos baixados", t.documentos],
    ["Cadastros novos", t.cadastros],
  ];

  return (
    <div className="max-w-4xl mx-auto p-4 md:p-8">
      <h1 className="text-2xl font-bold text-gray-800 flex items-center gap-2">
        <ShieldCheck className="w-6 h-6" /> Auditoria e Uso
      </h1>
      <p className="text-sm text-gray-600 mt-2">
        Só o administrador master vê esta tela. O registro guarda apenas
        metadado: quem, quando e qual registro pelo ID interno. Nome de
        paciente, texto de caso, diagnóstico e resposta da IA nunca
        entram no registro nem aparecem aqui. A auditoria clínica fica
        guardada sem exclusão automática; o prazo de retenção ainda será
        definido.
      </p>

      <div className="flex gap-2 mt-5">
        {[[1, "Hoje"], [7, "7 dias"], [30, "30 dias"]].map(([valor, rotulo]) => (
          <Button
            key={valor}
            size="sm"
            variant={dias === valor ? "default" : "outline"}
            onClick={() => setDias(valor)}
          >
            {rotulo}
          </Button>
        ))}
      </div>

      {erro && (
        <div className="mt-4 p-3 rounded-lg bg-destructive/10 text-destructive text-sm">{erro}</div>
      )}

      {!dados && !erro ? (
        <p className="mt-6 text-gray-600 flex items-center gap-2">
          <Loader2 className="w-4 h-4 animate-spin" /> Carregando auditoria...
        </p>
      ) : dados && (
        <>
          {(dados.avisos || []).length > 0 && (
            <div className="mt-4 p-3 rounded-lg bg-amber-50 border border-amber-200 text-amber-800 text-sm">
              Parte do painel não carregou:{" "}
              {dados.avisos.map((a) => `${a.bloco} (${a.erro})`).join("; ")}
            </div>
          )}

          <div className="grid grid-cols-2 md:grid-cols-5 gap-3 mt-6">
            {cartoes.map(([rotulo, valor]) => (
              <div key={rotulo} className="bg-white border border-gray-100 rounded-xl p-3">
                <p className="text-2xl font-bold text-gray-800">{valor ?? 0}</p>
                <p className="text-xs text-gray-500">{rotulo}</p>
              </div>
            ))}
          </div>

          <Secao titulo="Logins recentes">
            {(dados.logins_recentes || []).length === 0 && <Linha>Nenhum login no período.</Linha>}
            {(dados.logins_recentes || []).map((e, i) => (
              <Linha key={i}>
                {e.email} · {e.papel === "master" ? "administrador master" : "profissional"} ·{" "}
                {quando(e.criado_em)}{e.dispositivo ? ` · ${e.dispositivo}` : ""}
              </Linha>
            ))}
          </Secao>

          <Secao titulo="Falhas de login">
            {(dados.falhas_recentes || []).length === 0 && <Linha>Nenhuma falha no período.</Linha>}
            {(dados.falhas_por_email || []).map((e) => (
              <Linha key={e.email}>
                {e.email}: {e.falhas} falha(s), última em {quando(e.ultima)}
              </Linha>
            ))}
            {(dados.falhas_recentes || []).map((e, i) => (
              <Linha key={`f${i}`}>
                {e.email} · {e.motivo || "motivo não registrado"} · {quando(e.criado_em)}
              </Linha>
            ))}
          </Secao>

          <Secao titulo="Casos (só ID interno, sem nome nem conteúdo)">
            {(dados.casos_recentes || []).length === 0 && <Linha>Nenhum caso movimentado no período.</Linha>}
            {(dados.casos_recentes || []).map((e, i) => (
              <Linha key={i}>
                {ROTULO_TIPO[e.tipo] || e.tipo} · {e.email} · caso {e.caso_id || "—"} · {quando(e.criado_em)}
              </Linha>
            ))}
          </Secao>

          <Secao titulo="Consultas à IA (só tema genérico)">
            {(dados.ia_recentes || []).length === 0 && <Linha>Nenhuma consulta à IA no período.</Linha>}
            {(dados.ia_recentes || []).map((e, i) => (
              <Linha key={i}>
                {e.email} · {e.tema || "tema geral"} · {e.status || "ok"} · {quando(e.criado_em)}
              </Linha>
            ))}
          </Secao>

          <Secao titulo="Documentos baixados">
            {(dados.documentos_recentes || []).length === 0 && <Linha>Nenhum documento baixado no período.</Linha>}
            {(dados.documentos_recentes || []).map((e, i) => (
              <Linha key={i}>
                {e.email} · {e.tipo_documento || "documento"} · {e.arquivo_id || "—"} · {quando(e.criado_em)}
              </Linha>
            ))}
          </Secao>

          <Secao titulo="Cadastros recentes">
            {(dados.cadastros_recentes || []).length === 0 && <Linha>Nenhum cadastro movimentado no período.</Linha>}
            {(dados.cadastros_recentes || []).map((e, i) => (
              <Linha key={i}>
                {ROTULO_TIPO[e.tipo] || e.tipo} · {e.cadastro}
                {e.quem && e.quem !== e.cadastro ? ` · por ${e.quem}` : ""} · {quando(e.criado_em)}
              </Linha>
            ))}
          </Secao>

          <Secao titulo="Aprovadas que nunca entraram">
            {(dados.nunca_entraram || []).length === 0 && <Linha>Nenhuma: todas as aprovadas já entraram.</Linha>}
            {(dados.nunca_entraram || []).map((e) => (
              <Linha key={e.email}>
                {e.email} · cadastro em {quando(e.criado_em)}
              </Linha>
            ))}
          </Secao>

          <Secao titulo="Mais ativas no período">
            {(dados.mais_ativos || []).length === 0 && <Linha>Nenhuma atividade no período.</Linha>}
            {(dados.mais_ativos || []).map((e) => (
              <Linha key={e.email}>
                {e.email} · {e.eventos} evento(s) · {e.logins} login(s) · {e.ia} consulta(s) à IA ·
                último em {quando(e.ultimo)}
              </Linha>
            ))}
          </Secao>

          <Secao titulo="Eventos por tipo">
            {(dados.por_tipo || []).length === 0 && <Linha>Nenhum evento no período.</Linha>}
            {(dados.por_tipo || []).map((e) => (
              <Linha key={e.tipo}>
                {ROTULO_TIPO[e.tipo] || e.tipo}: {e.total}
              </Linha>
            ))}
          </Secao>
        </>
      )}
    </div>
  );
}
