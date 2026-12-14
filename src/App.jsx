import React, { useState, useMemo, useEffect, useCallback } from "react";
import {
  Upload, Smartphone, Activity, Radio, RotateCcw,
  Play, Pause, AlertTriangle, ChevronRight, ChevronDown, Plus, CheckCircle2, Loader2, Contact, Trash2, Pencil, Zap, RefreshCw, Globe, Copy, Check, MessageCircle
} from "lucide-react";
import { supabase } from "./lib/supabaseClient";

const FONTS = (
  <style>{`
    @import url('https://fonts.googleapis.com/css2?family=Space+Grotesk:wght@400;500;600;700&family=Inter:wght@400;500;600&family=JetBrains+Mono:wght@400;500;600&display=swap');
    .zap-display { font-family: 'Space Grotesk', sans-serif; }
    .zap-body { font-family: 'Inter', system-ui, sans-serif; }
    .zap-mono { font-family: 'JetBrains Mono', monospace; }
    @keyframes zap-pulse { 0%,100% { opacity: 1; } 50% { opacity: 0.35; } }
    .zap-live { animation: zap-pulse 1.6s ease-in-out infinite; }
    @keyframes zap-spin { to { transform: rotate(360deg); } }
    .zap-spin { animation: zap-spin 0.8s linear infinite; }
  `}</style>
);

const C = {
  bg: "#0A0C0E", panel: "#12151A", line: "rgba(255,255,255,0.07)",
  ativo: "#35C48A", aquecendo: "#8A93A3", cheio: "#5E7A93", banido: "#A85C56", pausado: "#6B7280",
  text: "#ECEEF2", sub: "#8A93A3",
};

const STATUS_STYLE = {
  ativo:     { color: C.ativo,     label: "ativo" },
  aquecendo: { color: C.aquecendo, label: "aquecendo" },
  revalidando: { color: C.banido, label: "desconectado" },
  cheio:     { color: C.ativo,     label: "finalizado" },
  banido:    { color: C.banido,    label: "banido" },
  pausado:   { color: C.pausado,   label: "pausado" },
};

// ---------- data layer ----------

function useZapData() {
  const [nichos, setNichos] = useState([]);
  const [numeros, setNumeros] = useState([]);
  const [cobertura, setCobertura] = useState([]);
  const [fluxosCob, setFluxosCob] = useState([]);
  const [diarias, setDiarias] = useState([]);
  const [chips, setChips] = useState([]);
  const [proxies, setProxies] = useState([]);
  const [loading, setLoading] = useState(true);
  const [erro, setErro] = useState(null);

  const carregar = useCallback(async (silencioso = false) => {
    if (!silencioso) setLoading(true);
    if (!silencioso) setErro(null);
    try {
      const [n, num, cov, dia, chp, prx, flx] = await Promise.all([
        supabase.from("zap_nichos").select("id, nome").order("nome"),
        supabase.from("zap_vw_numeros").select("*").order("instancia"),
        supabase.from("zap_vw_nichos_cobertura").select("*"),
        supabase.from("zap_vw_entradas_diarias").select("*").order("dia", { ascending: true }),
        supabase.from("zap_chips").select("*, zap_numeros(instancia, status)").order("criado_em"),
        supabase.from("zap_proxies").select("*").order("nome"),
        supabase.from("zap_vw_fluxos_cobertura").select("*"),
      ]);
      if (n.error) throw n.error;
      if (num.error) throw num.error;
      if (cov.error) throw cov.error;
      if (dia.error) throw dia.error;
      if (chp.error) throw chp.error;
      if (prx.error) throw prx.error;
      if (flx.error) throw flx.error;
      setFluxosCob(flx.data ?? []);
      setProxies(prx.data ?? []);
      setNichos(n.data ?? []);
      setNumeros(num.data ?? []);
      setCobertura(cov.data ?? []);
      setDiarias(dia.data ?? []);
      setChips(chp.data ?? []);
    } catch (e) {
      if (!silencioso) setErro(e.message ?? String(e));
    } finally {
      if (!silencioso) setLoading(false);
    }
  }, []);

  useEffect(() => { carregar(); }, [carregar]);

  // atualiza sozinho a cada 20s (sem piscar nem sair da tela), só com a aba visível
  useEffect(() => {
    const t = setInterval(() => {
      if (document.visibilityState === "visible") carregar(true);
    }, 20000);
    return () => clearInterval(t);
  }, [carregar]);

  return { nichos, numeros, cobertura, fluxosCob, diarias, chips, proxies, loading, erro, recarregar: () => carregar() };
}

// ---------- ui bits ----------

function Led({ color, live = false, title }) {
  return <span title={title} className={`inline-block h-[7px] w-[7px] rounded-full ${live ? "zap-live" : ""}`} style={{ background: color, boxShadow: `0 0 6px ${color}99` }} />;
}

function EditableLimite({ numero, campo, onChanged }) {
  const [editando, setEditando] = useState(false);
  const [valor, setValor] = useState(numero[campo]);
  const [salvando, setSalvando] = useState(false);

  const salvar = async () => {
    const novo = Number(valor);
    if (!novo || novo === numero[campo]) { setEditando(false); return; }
    setSalvando(true);

    let patch = { [campo]: novo };
    // limite do dia (rampa): editar define o ritmo de hoje e a rampa (+10/semana) recomeça daqui
    if (campo === "limite_hoje") {
      patch = {
        rampa_base: novo,
        rampa_inicio: new Date().toISOString(),
        limite_entradas_dia: Math.max(numero.limite_entradas_dia ?? 50, novo),
      };
    }
    // reflete "cheio" na hora, sem esperar o próximo tick do cron — só mexe em
    // status automático (ativo/aquecendo/cheio), nunca em banido/pausado (manuais)
    if (campo === "limite_grupos" && ["ativo", "aquecendo", "cheio"].includes(numero.status)) {
      if (numero.entrou >= novo) patch.status = "cheio";
      else if (numero.status === "cheio") patch.status = "ativo";
    }

    const { error } = await supabase.from("zap_numeros").update(patch).eq("id", numero.id);
    setSalvando(false);
    setEditando(false);
    if (!error) onChanged();
  };

  if (editando) {
    return (
      <input
        autoFocus
        type="number"
        min={1}
        value={valor}
        onChange={(e) => setValor(e.target.value)}
        onBlur={salvar}
        onKeyDown={(e) => e.key === "Enter" && salvar()}
        disabled={salvando}
        className="w-16 px-1.5 py-0.5 rounded-[3px] zap-mono text-[11px] outline-none"
        style={{ background: "rgba(0,0,0,0.4)", border: `1px solid ${C.ativo}`, color: C.text }}
      />
    );
  }
  return (
    <button onClick={() => setEditando(true)} className="zap-mono underline decoration-dotted" style={{ color: C.sub, textUnderlineOffset: 2 }} title="clique para editar">
      {numero[campo].toLocaleString("pt-BR")}
    </button>
  );
}

function Dosimeter({ value, max }) {
  const segments = 20;
  const filled = Math.round((value / Math.max(max, 1)) * segments);
  return (
    <div className="flex gap-[2px]">
      {Array.from({ length: segments }).map((_, i) => (
        <div key={i} className="h-3 w-[4px] rounded-[1px]" style={{ background: i < filled ? C.ativo : "rgba(255,255,255,0.09)" }} />
      ))}
    </div>
  );
}

function StatusPill({ status }) {
  const s = STATUS_STYLE[status] ?? STATUS_STYLE.pausado;
  return (
    <span className="inline-flex items-center gap-1.5 px-2 py-[3px] rounded-[3px] text-[11px] tracking-wide zap-mono uppercase" style={{ color: s.color }}>
      <Led color={s.color} live={status === "ativo"} />
      {s.label}
    </span>
  );
}

function ConexaoLiveBadge({ instancia }) {
  const [estado, setEstado] = useState(null); // null = checando, 'open', ou outra coisa

  useEffect(() => {
    let vivo = true;
    supabase.functions.invoke("zap-evolution", { body: { action: "status", instanceName: instancia } })
      .then(({ data, error }) => {
        if (!vivo) return;
        setEstado(error || data?.error ? "erro" : data.state);
      });
    return () => { vivo = false; };
  }, [instancia]);

  if (estado === null) return <span className="text-[10px] zap-mono" style={{ color: C.sub }}>checando…</span>;
  if (estado === "open") {
    return <span className="inline-flex items-center gap-1 text-[10px] zap-mono uppercase" style={{ color: C.ativo }}><Led color={C.ativo} /> conectado</span>;
  }
  return <span className="inline-flex items-center gap-1 text-[10px] zap-mono uppercase" style={{ color: C.banido }}><Led color={C.banido} /> desconectado</span>;
}

function StatusEditor({ numero, onChanged }) {
  const [salvando, setSalvando] = useState(false);
  const mudar = async (e) => {
    const novoStatus = e.target.value;
    if (novoStatus === numero.status) return;
    setSalvando(true);
    const patch = { status: novoStatus };
    // mudar pra ativo/aquecendo libera a entrada na hora (zera o bloqueio);
    // pausar segura a entrada de verdade até alguém reativar
    if (novoStatus === "ativo" || novoStatus === "aquecendo") patch.proxima_tentativa = null;
    if (novoStatus === "pausado") patch.proxima_tentativa = new Date(Date.now() + 30 * 24 * 3600 * 1000).toISOString();
    const { error } = await supabase.from("zap_numeros").update(patch).eq("id", numero.id);
    setSalvando(false);
    if (!error) onChanged();
  };
  const cor = STATUS_STYLE[numero.status]?.color ?? C.pausado;
  return (
    <div>
      <select
        value={numero.status}
        onChange={mudar}
        disabled={salvando}
        className="zap-mono text-[11px] uppercase tracking-wide rounded-[3px] pl-1.5 pr-1 py-1 outline-none cursor-pointer"
        style={{ color: cor, background: "transparent", border: `1px solid ${cor}55`, opacity: salvando ? 0.5 : 1 }}
      >
        {Object.keys(STATUS_STYLE).map((s) => (
          <option key={s} value={s} style={{ background: C.panel, color: C.text }}>{STATUS_STYLE[s].label}</option>
        ))}
      </select>
      <div className="mt-1">
        <ConexaoLiveBadge instancia={numero.instancia} />
      </div>
    </div>
  );
}

function NichoTag({ nicho }) {
  return (
    <span className="px-1.5 py-[2px] rounded-[3px] text-[10px] zap-mono uppercase tracking-wide" style={{ background: "rgba(255,255,255,0.06)", color: C.sub }}>
      {nicho}
    </span>
  );
}

function Spinner({ label }) {
  return (
    <div className="flex items-center gap-2 py-10 justify-center" style={{ color: C.sub }}>
      <Loader2 size={14} className="zap-spin" />
      <span className="text-[12px] zap-body">{label ?? "Carregando..."}</span>
    </div>
  );
}

function ErroAviso({ mensagem }) {
  return (
    <div className="flex items-center gap-2 px-4 py-3 rounded-[4px] text-[12px] zap-body mb-4" style={{ color: C.banido, background: "rgba(225,88,80,0.08)", border: `1px solid ${C.banido}33` }}>
      <AlertTriangle size={13} /> {mensagem}
    </div>
  );
}

function EmptyState({ titulo, sub }) {
  return (
    <div className="py-12 text-center">
      <div className="text-[13px] zap-body mb-1" style={{ color: C.text }}>{titulo}</div>
      <div className="text-[12px] zap-body" style={{ color: C.sub }}>{sub}</div>
    </div>
  );
}

function CoverageStrip({ numeros, cobertura, loading }) {
  const total = numeros.reduce((a, n) => a + n.entrou, 0);
  const catalogoTotal = cobertura.reduce((a, c) => a + c.total_grupos, 0);
  const descartadosTotal = cobertura.reduce((a, c) => a + (c.grupos_descartados ?? 0), 0);
  const cadastradosTotal = cobertura.reduce((a, c) => a + (c.total_cadastrados ?? c.total_grupos), 0);
  const pct = catalogoTotal > 0 ? total / catalogoTotal : 0;
  const ticks = 25;
  return (
    <div className="rounded-[6px] px-6 py-5 mb-8" style={{ background: C.panel, border: `1px solid ${C.line}` }}>
      <div className="flex items-end justify-between mb-4">
        <div>
          <div className="text-[10px] zap-mono uppercase tracking-[0.16em] mb-1.5" style={{ color: C.sub }}>Cobertura do catálogo</div>
          {loading ? (
            <div className="text-[13px] zap-mono" style={{ color: C.sub }}>carregando...</div>
          ) : (
            <div className="flex items-baseline gap-2">
              <span className="zap-display text-[32px] leading-none font-semibold zap-mono tabular-nums" style={{ color: C.text }}>{total.toLocaleString("pt-BR")}</span>
              <span className="text-[15px] zap-mono" style={{ color: C.sub }}>/ {catalogoTotal.toLocaleString("pt-BR")} grupos aproveitáveis</span>
            </div>
          )}
          {!loading && descartadosTotal > 0 && (
            <div className="text-[11px] zap-body mt-1.5" style={{ color: C.sub }}>
              {descartadosTotal.toLocaleString("pt-BR")} descartados de {cadastradosTotal.toLocaleString("pt-BR")} cadastrados (cheios, fechados ou com erro)
            </div>
          )}
        </div>
        <div className="flex gap-1.5">
          {numeros.map((n) => (
            <div key={n.id} title={`${n.instancia} · ${n.nicho} · ${STATUS_STYLE[n.status]?.label ?? n.status}`} className="w-[10px] h-6 rounded-[2px]" style={{ background: STATUS_STYLE[n.status]?.color ?? C.pausado, opacity: 1 }} />
          ))}
        </div>
      </div>
      <div className="relative h-[6px] rounded-full overflow-hidden" style={{ background: "rgba(255,255,255,0.06)" }}>
        <div className="absolute inset-y-0 left-0 rounded-full" style={{ width: `${pct * 100}%`, background: C.ativo }} />
        <div className="absolute inset-0 flex justify-between px-[1px]">
          {Array.from({ length: ticks }).map((_, i) => <div key={i} className="w-px h-full" style={{ background: "rgba(10,12,14,0.5)" }} />)}
        </div>
      </div>
    </div>
  );
}

function Nav({ tab, setTab }) {
  const items = [
    { id: "chips", label: "Cadastro de números", icon: Contact, n: "01" },
    { id: "importar", label: "Importar grupos", icon: Upload, n: "02" },
    { id: "numeros", label: "Progresso de entrada", icon: Activity, n: "03" },
    { id: "operacao", label: "Operação", icon: Radio, n: "04" },
    { id: "proxies", label: "Proxies", icon: Globe, n: "05" },
    { id: "mensagens", label: "Mensagens recebidas", icon: MessageCircle, n: "06" },
  ];
  return (
    <div className="w-[236px] shrink-0 pr-5" style={{ borderRight: `1px solid ${C.line}` }}>
      <div className="mb-9 pl-1">
        <div className="zap-mono text-[10px] tracking-[0.2em] uppercase" style={{ color: C.sub }}>Torre de controle</div>
        <div className="zap-display text-[16px] font-medium mt-1" style={{ color: C.text }}>Máquina de Dinheiro</div>
      </div>
      <nav className="flex flex-col gap-1">
        {items.map((it) => {
          const Icon = it.icon;
          const active = tab === it.id;
          return (
            <button key={it.id} onClick={() => setTab(it.id)} className="flex items-center gap-3 px-2 py-2.5 rounded-[4px] text-left transition-colors" style={{ background: active ? "rgba(255,255,255,0.05)" : "transparent", color: active ? C.text : C.sub }}>
              <span className="zap-mono text-[10px]" style={{ color: active ? C.ativo : "rgba(255,255,255,0.2)" }}>{it.n}</span>
              <Icon size={14} strokeWidth={1.75} />
              <span className="text-[13px] zap-body flex-1">{it.label}</span>
              {active && <ChevronRight size={12} style={{ color: C.sub }} />}
            </button>
          );
        })}
      </nav>
    </div>
  );
}

function Card({ children, className = "" }) {
  return <div className={`rounded-[6px] ${className}`} style={{ background: "rgba(255,255,255,0.015)", border: `1px solid ${C.line}` }}>{children}</div>;
}

function Header({ title, sub }) {
  return (
    <div className="mb-6">
      <h1 className="zap-display text-[17px] font-medium mb-1" style={{ color: C.text }}>{title}</h1>
      <p className="text-[13px] zap-body" style={{ color: C.sub }}>{sub}</p>
    </div>
  );
}

// ---------- Importar ----------

function NichoSelector({ nichos, value, onChange, onCriado }) {
  const [criandoNovo, setCriandoNovo] = useState(false);
  const [novoNicho, setNovoNicho] = useState("");
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState(null);

  const criar = async () => {
    const nome = novoNicho.trim().toUpperCase();
    if (!nome) return;
    setSalvando(true);
    setErro(null);
    const { data, error } = await supabase.from("zap_nichos").insert({ nome }).select().single();
    setSalvando(false);
    if (error) {
      setErro(error.code === "23505" ? "esse nicho já existe" : error.message);
      return;
    }
    onCriado(data);
    onChange(data.id);
    setCriandoNovo(false);
    setNovoNicho("");
  };

  if (criandoNovo) {
    return (
      <div>
        <div className="flex items-center gap-2">
          <input
            autoFocus
            value={novoNicho}
            onChange={(e) => setNovoNicho(e.target.value.toUpperCase())}
            onKeyDown={(e) => e.key === "Enter" && criar()}
            placeholder="ex: FR, ES, MX..."
            className="px-3 py-2 rounded-[4px] text-[13px] zap-mono outline-none w-32"
            style={{ background: "rgba(0,0,0,0.3)", border: `1px solid ${C.ativo}55`, color: C.text }}
          />
          <button onClick={criar} disabled={salvando} className="text-[12px] px-2.5 py-2 rounded-[4px] zap-body" style={{ background: C.ativo, color: "#06110B", opacity: salvando ? 0.6 : 1 }}>
            {salvando ? "criando..." : "Criar"}
          </button>
          <button onClick={() => { setCriandoNovo(false); setErro(null); }} className="text-[12px]" style={{ color: C.sub }}>cancelar</button>
        </div>
        {erro && <div className="text-[11px] mt-1.5" style={{ color: C.banido }}>{erro}</div>}
      </div>
    );
  }

  return (
    <div className="flex items-center gap-2 flex-wrap">
      {nichos.length === 0 && (
        <span className="text-[12px] zap-body" style={{ color: C.sub }}>nenhum nicho criado ainda</span>
      )}
      {nichos.map((n) => (
        <button
          key={n.id}
          onClick={() => onChange(n.id)}
          className="px-3 py-2 rounded-[4px] text-[12px] zap-mono uppercase transition-colors"
          style={{
            border: `1px solid ${value === n.id ? C.ativo : C.line}`,
            background: value === n.id ? "rgba(53,196,138,0.1)" : "transparent",
            color: value === n.id ? C.ativo : C.sub,
          }}
        >
          {value === n.id && <CheckCircle2 size={11} className="inline mr-1 -mt-0.5" />}
          {n.nome}
        </button>
      ))}
      <button onClick={() => setCriandoNovo(true)} className="flex items-center gap-1 px-3 py-2 rounded-[4px] text-[12px] zap-body transition-colors" style={{ border: `1px dashed ${C.line}`, color: C.sub }}>
        <Plus size={12} /> novo nicho
      </button>
    </div>
  );
}

function ImportarTab({ nichos, onDadosMudaram }) {
  const [links, setLinks] = useState("");
  const [nichoId, setNichoId] = useState(null);
  const [importando, setImportando] = useState(false);
  const [resultado, setResultado] = useState(null);
  const [erro, setErro] = useState(null);
  const count = links.split("\n").map((l) => l.trim()).filter(Boolean).length;

  const importar = async () => {
    const linkList = [...new Set(links.split("\n").map((l) => l.trim()).filter(Boolean))];
    if (!nichoId || linkList.length === 0) return;
    setImportando(true);
    setErro(null);
    setResultado(null);
    const rows = linkList.map((link_convite) => ({ link_convite, nicho_id: nichoId }));
    const { data, error } = await supabase
      .from("zap_grupos")
      .upsert(rows, { onConflict: "link_convite", ignoreDuplicates: true })
      .select("id");
    setImportando(false);
    if (error) {
      setErro(error.message);
      return;
    }
    const novos = data.length;
    const repetidos = linkList.length - novos;
    setResultado({ novos, repetidos });
    setLinks("");
    onDadosMudaram();
  };

  return (
    <div className="max-w-[680px]">
      <Header title="Importar grupos" sub="Cole os links de convite (um por linha) ou envie a planilha exportada. Duplicados são ignorados." />
      <Card className="p-5 mb-4">
        <div className="mb-5">
          <div className="text-[12px] zap-body mb-2.5" style={{ color: C.text }}>
            Nicho desses grupos <span style={{ color: C.sub }}>— obrigatório</span>
          </div>
          <NichoSelector nichos={nichos} value={nichoId} onChange={setNichoId} onCriado={onDadosMudaram} />
          {!nichoId && (
            <div className="text-[11px] mt-2 flex items-center gap-1.5" style={{ color: C.aquecendo }}>
              <AlertTriangle size={11} /> selecione um nicho existente ou crie um novo antes de importar
            </div>
          )}
        </div>

        <textarea
          value={links}
          onChange={(e) => setLinks(e.target.value)}
          placeholder="https://chat.whatsapp.com/..."
          className="w-full h-32 rounded-[4px] px-3 py-2 text-[12px] zap-mono outline-none resize-none"
          style={{ background: "rgba(0,0,0,0.3)", border: `1px solid ${C.line}`, color: C.text }}
        />
        <div className="flex items-center justify-between mt-4">
          <span className="text-[12px] zap-mono" style={{ color: C.sub }}>{count} {count === 1 ? "link detectado" : "links detectados"}</span>
          <button
            onClick={importar}
            disabled={!nichoId || count === 0 || importando}
            className="px-4 py-2 text-[13px] rounded-[4px] font-medium zap-body transition-opacity"
            style={{ background: C.ativo, color: "#06110B", opacity: !nichoId || count === 0 || importando ? 0.35 : 1, cursor: !nichoId || count === 0 || importando ? "not-allowed" : "pointer" }}
          >
            {importando ? "importando..." : "Importar para o catálogo"}
          </button>
        </div>
        {erro && <ErroAviso mensagem={erro} />}
        {resultado !== null && (
          <div className="mt-3 space-y-1">
            <div className="text-[12px] flex items-center gap-1.5" style={{ color: C.ativo }}>
              <CheckCircle2 size={13} /> {resultado.novos} {resultado.novos === 1 ? "grupo novo importado" : "grupos novos importados"}
            </div>
            {resultado.repetidos > 0 && (
              <div className="text-[12px] flex items-center gap-1.5" style={{ color: C.sub }}>
                <AlertTriangle size={12} /> {resultado.repetidos} já {resultado.repetidos === 1 ? "estava" : "estavam"} no catálogo — ignorado{resultado.repetidos === 1 ? "" : "s"}
              </div>
            )}
          </div>
        )}
      </Card>
    </div>
  );
}

// ---------- Números ----------

function DeletarNumeroButton({ numero, onDeletado }) {
  const [confirmando, setConfirmando] = useState(false);
  const [deletando, setDeletando] = useState(false);

  const deletar = async () => {
    setDeletando(true);
    // só tira da operação: a instância no Evolution (e a conexão do WhatsApp) fica intacta
    await supabase.from("zap_entradas").delete().eq("numero_id", numero.id);
    await supabase.from("zap_numeros").delete().eq("id", numero.id);
    setDeletando(false);
    onDeletado();
  };

  if (confirmando) {
    return (
      <div className="flex items-center gap-1.5 justify-end">
        <span className="text-[11px]" style={{ color: C.sub }}>
          tira da operação (o WhatsApp continua conectado) e os {numero.entrou} grupos voltam pra "sem número"
        </span>
        <button onClick={deletar} disabled={deletando} className="px-2 py-1 text-[11px] rounded-[4px] zap-body" style={{ background: C.banido, color: "#fff", opacity: deletando ? 0.6 : 1 }}>
          {deletando ? "..." : "confirmar"}
        </button>
        <button onClick={() => setConfirmando(false)} className="text-[11px]" style={{ color: C.sub }}>cancelar</button>
      </div>
    );
  }

  return (
    <button
      onClick={() => setConfirmando(true)}
      className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-[11px] rounded-[4px] zap-body"
      style={{ border: `1px solid ${C.line}`, color: C.sub }}
    >
      <RotateCcw size={12} strokeWidth={2} style={{ transform: "rotate(180deg)" }} />
      Deletar número
    </button>
  );
}

function horaBrasilia(iso) {
  return new Date(iso).toLocaleString("pt-BR", {
    timeZone: "America/Sao_Paulo",
    day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit",
  }) + " (Brasília)";
}

function LogsNumeroButton({ numero }) {
  const [aberto, setAberto] = useState(false);
  const [linhas, setLinhas] = useState(null);

  const abrir = async () => {
    setAberto(true);
    const [entradas, bloqueios] = await Promise.all([
      supabase.from("zap_entradas").select("id, grupo_id, status, data_entrada, created_at").eq("numero_id", numero.id).order("created_at", { ascending: false }).limit(30),
      supabase.from("zap_rate_limit_log").select("id, grupo_id, created_at").eq("numero_id", numero.id).order("created_at", { ascending: false }).limit(30),
    ]);

    const idsG = [...new Set([...(entradas.data ?? []), ...(bloqueios.data ?? [])].map((x) => x.grupo_id))];
    let nomesG = {};
    if (idsG.length) {
      const { data: gs } = await supabase.from("zap_grupos").select("id, nome").in("id", idsG);
      nomesG = Object.fromEntries((gs ?? []).map((g) => [g.id, g.nome]));
    }
    const combinado = [
      ...(entradas.data ?? []).map((e) => ({
        id: `e${e.id}`,
        quando: e.data_entrada ?? e.created_at,
        grupo: e.grupo_id,
        nome: nomesG[e.grupo_id],
        tipo: e.status === "entrou" || e.status === "aguardando_aprovacao" ? "entrou" : "erro",
        cor: e.status === "entrou" || e.status === "aguardando_aprovacao" ? C.ativo : C.banido,
      })),
      ...(bloqueios.data ?? []).map((b) => ({
        id: `b${b.id}`,
        quando: b.created_at,
        grupo: b.grupo_id,
        nome: nomesG[b.grupo_id],
        tipo: "bloqueio (rate-overlimit)",
        cor: C.banido,
      })),
    ].sort((a, b) => new Date(b.quando) - new Date(a.quando)).slice(0, 40);

    setLinhas(combinado);
  };

  return (
    <>
      <button onClick={abrir} className="px-2.5 py-1.5 text-[11px] rounded-[4px] zap-body" style={{ border: `1px solid ${C.line}`, color: C.sub }}>
        logs
      </button>
      {aberto && (
        <div className="fixed inset-0 z-50 flex items-center justify-center px-4" style={{ background: "rgba(0,0,0,0.6)" }} onClick={() => setAberto(false)}>
          <div onClick={(e) => e.stopPropagation()} className="w-full max-w-[480px] rounded-[6px] p-5" style={{ background: C.panel, border: `1px solid ${C.line}` }}>
            <div className="flex items-center justify-between mb-3">
              <div className="text-[13px] zap-mono" style={{ color: C.text }}>{numero.instancia} · log completo</div>
              <button onClick={() => setAberto(false)} className="text-[12px]" style={{ color: C.sub }}>fechar</button>
            </div>

            {linhas === null ? (
              <div className="text-[12px] zap-body" style={{ color: C.sub }}>carregando...</div>
            ) : linhas.length === 0 ? (
              <div className="text-[12px] zap-body" style={{ color: C.sub }}>nenhum registro ainda</div>
            ) : (
              <div className="flex flex-col gap-1 max-h-[420px] overflow-y-auto">
                {linhas.map((l) => (
                  <div key={l.id} className="flex items-center justify-between text-[11px] zap-mono py-0.5">
                    <span className="truncate" style={{ color: l.cor }}>{l.nome || `grupo #${l.grupo}`} · {l.tipo}</span>
                    <span style={{ color: C.sub }} className="shrink-0 ml-3">{horaBrasilia(l.quando)}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </>
  );
}

// Fluxos por categoria (sub-nichos): os grupos continuam 100% no nicho de origem; o número do fluxo
// só entra em grupos dessa categoria e só envia os anúncios criados pra ela.
const FLUXOS = [
  { nome: "BR - MG", nichoNome: "BR", categoria: "Classificados MG" },
];

function NichoBlock({ nicho, numeros, totalCatalogo, onRecarregar, cobertosExtra = 0 }) {
  const [aberto, setAberto] = useState(true);
  const cobertos = numeros.reduce((a, n) => a + n.entrou, 0) + cobertosExtra;
  const semNumero = Math.max(totalCatalogo - cobertos, 0);
  // conta simples: quantos números o nicho precisa no total (catálogo ÷ limite
  // padrão, arredondado pra cima) menos quantos já existem — conta todos os
  // números, seja qual for o status (pausado é temporário, não perde a vaga).
  const LIMITE_PADRAO_NOVO_NUMERO = 800;
  const numerosNecessarios = Math.ceil(totalCatalogo / LIMITE_PADRAO_NOVO_NUMERO);
  const numerosASugerir = Math.max(numerosNecessarios - numeros.length, 0);

  return (
    <Card className="mb-4 overflow-hidden">
      <button onClick={() => setAberto((a) => !a)} className="w-full flex items-center justify-between px-4 py-3.5" style={{ borderBottom: aberto ? `1px solid ${C.line}` : "none" }}>
        <div className="flex items-center gap-3">
          <ChevronDown size={14} style={{ color: C.sub, transform: aberto ? "none" : "rotate(-90deg)" }} />
          <span className="zap-display text-[14px] font-medium" style={{ color: C.text }}>{nicho}</span>
          <span className="text-[11px] zap-mono" style={{ color: C.sub }}>{numeros.length} números</span>
        </div>
        <div className="flex items-center gap-5 text-[12px] zap-mono">
          <span style={{ color: C.sub }}>
            cobertos <span style={{ color: C.text }}>{cobertos.toLocaleString("pt-BR")}</span> / {totalCatalogo.toLocaleString("pt-BR")}
          </span>
          <span style={{ color: semNumero > 0 ? C.aquecendo : C.sub }}>
            sem número <span className="font-semibold">{semNumero.toLocaleString("pt-BR")}</span>
          </span>
          {numerosASugerir > 0 ? (
            <span className="flex items-center gap-1.5 px-2 py-1 rounded-[3px]" style={{ color: C.banido, border: `1px solid ${C.banido}44` }}>
              <AlertTriangle size={11} /> comprar +{numerosASugerir} número{numerosASugerir > 1 ? "s" : ""}
            </span>
          ) : (
            <span className="flex items-center gap-1.5 px-2 py-1 rounded-[3px]" style={{ color: C.sub, border: `1px solid ${C.line}` }}>
              <CheckCircle2 size={11} /> capacidade atual cobre o resto
            </span>
          )}
        </div>
      </button>

      {aberto && (
        numeros.length === 0 ? (
          <div className="px-4 py-6 text-[12px] zap-body" style={{ color: C.sub }}>Nenhum número cadastrado neste nicho ainda.</div>
        ) : (
          <table className="w-full text-[13px]">
            <thead>
              <tr className="text-left zap-mono text-[10px] uppercase tracking-wide" style={{ color: C.sub }}>
                <th className="px-4 py-3 font-normal">Instância</th>
                <th className="px-4 py-3 font-normal">Status</th>
                <th className="px-4 py-3 font-normal">Grupos</th>
                <th className="px-4 py-3 font-normal">Ritmo hoje</th>
                <th className="px-4 py-3 font-normal"></th>
              </tr>
            </thead>
            <tbody>
              {numeros.map((n) => (
                <React.Fragment key={n.id}>
                  <tr style={{ borderTop: `1px solid ${C.line}` }}>
                    <td className="px-4 py-3 zap-mono" style={{ color: C.text }}>{n.instancia}</td>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-2">
                        <StatusEditor numero={n} onChanged={onRecarregar} />
                        {n.status === "pausado" && (
                          <button
                            title={n.envia_pausado ? "Enviando mensagens mesmo com a entrada pausada (clique pra desligar)" : "Enviar mensagens mesmo com a entrada pausada"}
                            onClick={async () => {
                              await supabase.from("zap_numeros").update({ envia_pausado: !n.envia_pausado }).eq("id", n.id);
                              onRecarregar();
                            }}
                            className="zap-mono text-[10px] px-2 py-1 rounded-full border"
                            style={{ borderColor: n.envia_pausado ? C.ativo : C.line, color: n.envia_pausado ? C.ativo : C.sub }}
                          >
                            {n.envia_pausado ? "● envia" : "envia"}
                          </button>
                        )}
                      </div>
                    </td>
                    <td className="px-4 py-3 zap-mono" style={{ color: C.text }}>
                      {n.entrou.toLocaleString("pt-BR")}<span style={{ color: C.sub }}> / </span>
                      <EditableLimite numero={n} campo="limite_grupos" onChanged={onRecarregar} />
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-2">
                        <Dosimeter value={n.hoje} max={n.limite_hoje ?? n.limite_entradas_dia} />
                        <span className="zap-mono text-[11px]" style={{ color: C.sub }}>
                          {n.hoje}/<EditableLimite numero={n} campo="limite_hoje" onChanged={onRecarregar} />
                        </span>
                      </div>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        <LogsNumeroButton numero={n} />
                        <DeletarNumeroButton numero={n} onDeletado={onRecarregar} />
                      </div>
                    </td>
                  </tr>
                </React.Fragment>
              ))}
            </tbody>
          </table>
        )
      )}
    </Card>
  );
}

function RecuperarNumeroForm({ numeroPerdido, onFeito, onFechar }) {
  const [instancia, setInstancia] = useState("");
  const [conectando, setConectando] = useState(false);
  const [cancelando, setCancelando] = useState(false);
  const [erro, setErro] = useState(null);
  const [metodo, setMetodo] = useState("qr");
  const [telefone, setTelefone] = useState("");

  const iniciarConexao = () => {
    if (!instancia.trim()) return;
    if (metodo === "codigo" && !telefone.trim()) return;
    setErro(null);
    setConectando(true);
  };

  const cancelarConexao = async () => {
    setCancelando(true);
    await supabase.functions.invoke("zap-evolution", { body: { action: "delete", instanceName: instancia.trim() } });
    setCancelando(false);
    setConectando(false);
  };

  const salvarAposConectar = async () => {
    const nome = instancia.trim();
    try {
      const { data: novoNumero, error: e1 } = await supabase
        .from("zap_numeros")
        .insert({ instancia: nome, nicho_id: numeroPerdido.nicho_id, status: "ativo" })
        .select()
        .single();
      if (e1) throw e1;

      const { data: gruposDoPerdido, error: e2 } = await supabase
        .from("zap_entradas")
        .select("grupo_id")
        .eq("numero_id", numeroPerdido.id)
        .in("status", ["entrou", "aguardando_aprovacao"]);
      if (e2) throw e2;

      if (gruposDoPerdido.length > 0) {
        const rows = gruposDoPerdido.map((g) => ({ grupo_id: g.grupo_id, numero_id: novoNumero.id, status: "pendente" }));
        const { error: e3 } = await supabase.from("zap_entradas").insert(rows);
        if (e3) throw e3;
      }

      onFeito(gruposDoPerdido.length);
    } catch (e) {
      setErro(e.code === "23505" ? "essa instância já existe" : e.message ?? String(e));
    }
  };

  if (conectando) {
    return (
      <tr>
        <td colSpan={5} className="px-4 py-3" style={{ borderTop: `1px solid ${C.line}`, background: "rgba(225,88,80,0.04)" }}>
          <div className="text-[12px] mb-1" style={{ color: C.text }}>
            Conectando <span className="zap-mono">{instancia.trim()}</span> · {numeroPerdido.entrou} grupos ficam pendentes só depois de conectar
          </div>
          <QrConector
            instanceName={instancia.trim()}
            phoneNumber={metodo === "codigo" ? telefone.trim() : null}
            onConectado={salvarAposConectar}
          />
          <button onClick={cancelarConexao} disabled={cancelando} className="text-[12px] mt-1" style={{ color: C.sub }}>
            {cancelando ? "cancelando..." : "cancelar"}
          </button>
          {erro && <div className="text-[11px] mt-2" style={{ color: C.banido }}>{erro}</div>}
        </td>
      </tr>
    );
  }

  return (
    <tr>
      <td colSpan={5} className="px-4 py-3" style={{ borderTop: `1px solid ${C.line}`, background: "rgba(225,88,80,0.04)" }}>
        <div className="text-[12px] mb-2.5" style={{ color: C.sub }}>
          Recuperando <span className="zap-mono" style={{ color: C.text }}>{numeroPerdido.instancia}</span> — os{" "}
          <span style={{ color: C.text }}>{numeroPerdido.entrou}</span> grupos onde ele já tinha entrado vão ficar
          marcados como <span className="zap-mono">pendente</span> pro número novo, não o catálogo inteiro.
        </div>
        <MetodoConexao metodo={metodo} setMetodo={setMetodo} telefone={telefone} setTelefone={setTelefone} />
        <div className="flex items-center gap-2">
          <input
            autoFocus
            value={instancia}
            onChange={(e) => setInstancia(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && iniciarConexao()}
            placeholder="nome do número novo (ex: zap-08)"
            className="px-3 py-2 rounded-[4px] text-[12px] zap-mono outline-none flex-1 max-w-[240px]"
            style={{ background: "rgba(0,0,0,0.3)", border: `1px solid ${C.line}`, color: C.text }}
          />
          <button onClick={iniciarConexao} disabled={!instancia.trim() || (metodo === "codigo" && !telefone.trim())} className="px-3 py-2 text-[12px] rounded-[4px] zap-body" style={{ background: C.ativo, color: "#06110B" }}>
            Conectar
          </button>
          <button onClick={onFechar} className="text-[12px]" style={{ color: C.sub }}>cancelar</button>
        </div>
        {erro && <div className="text-[11px] mt-2" style={{ color: C.banido }}>{erro}</div>}
      </td>
    </tr>
  );
}

function QrConector({ instanceName, phoneNumber, onConectado, acao = "create", proxyId }) {
  const [qr, setQr] = useState(null);
  const [qrRaw, setQrRaw] = useState(null);
  const [pairingCode, setPairingCode] = useState(null);
  const [status, setStatus] = useState("gerando"); // gerando | aguardando | conectado | erro
  const [erro, setErro] = useState(null);
  const [copiado, setCopiado] = useState(false);

  const copiarCodigo = async () => {
    try {
      await navigator.clipboard.writeText(pairingCode);
    } catch {
      // fallback pra navegador que bloqueia a área de transferência
      const el = document.createElement("textarea");
      el.value = pairingCode;
      document.body.appendChild(el);
      el.select();
      document.execCommand("copy");
      document.body.removeChild(el);
    }
    setCopiado(true);
    setTimeout(() => setCopiado(false), 1800);
  };

  useEffect(() => {
    let cancelado = false;
    let poll = null;

    const iniciar = async () => {
      const { data, error } = await supabase.functions.invoke("zap-evolution", {
        // "connect" cria a instância se não existir, aplica o proxy escolhido (null = sem proxy) e devolve QR/código
        body: { action: acao, instanceName, phoneNumber: phoneNumber || undefined, ...(acao === "connect" ? { proxyId: proxyId ?? null } : {}) },
      });
      if (cancelado) return;
      if (error || data?.error) {
        setErro(data?.error ?? error.message);
        setStatus("erro");
        return;
      }
      if (data?.state === "open") {
        setStatus("conectado");
        onConectado();
        return;
      }
      setQr(data.qrcode);
      setQrRaw(data.qrRaw);
      setPairingCode(data.pairingCode);
      setStatus("aguardando");

      poll = setInterval(async () => {
        const { data: s, error: e2 } = await supabase.functions.invoke("zap-evolution", {
          body: { action: "status", instanceName },
        });
        if (cancelado) return;
        if (e2 || s?.error) return;
        if (s.state === "open") {
          clearInterval(poll);
          setStatus("conectado");
          onConectado();
        }
      }, 4000);
    };

    iniciar();
    return () => { cancelado = true; if (poll) clearInterval(poll); };
  }, [instanceName, phoneNumber, proxyId]);

  if (status === "erro") return <ErroAviso mensagem={`Erro ao conectar no Evolution: ${erro}`} />;
  if (status === "conectado") {
    return (
      <div className="flex items-center gap-2 text-[12px]" style={{ color: C.ativo }}>
        <CheckCircle2 size={14} /> Conectado! Número ativo.
      </div>
    );
  }
  const qrImgSrc = qr
    ? (qr.startsWith("data:") ? qr : `data:image/png;base64,${qr}`)
    : qrRaw
      ? `https://api.qrserver.com/v1/create-qr-code/?size=200x200&data=${encodeURIComponent(qrRaw)}`
      : null;

  return (
    <div className="flex flex-col items-center gap-2 py-3">
      {status === "gerando" && <Spinner label={phoneNumber ? "Gerando código..." : "Gerando QR code..."} />}
      {status === "aguardando" && pairingCode && (
        <>
          <div className="flex items-center gap-2">
            <div className="zap-mono text-[24px] tracking-[0.15em] px-4 py-2 rounded-[4px] select-all" style={{ background: "rgba(255,255,255,0.06)", color: C.text }}>
              {pairingCode}
            </div>
            <button
              onClick={copiarCodigo}
              title="copiar código"
              className="p-2 rounded-[4px]"
              style={{ border: `1px solid ${copiado ? C.ativo : C.line}`, color: copiado ? C.ativo : C.sub }}
            >
              {copiado ? <Check size={15} /> : <Copy size={15} />}
            </button>
          </div>
        </>
      )}
      {status === "aguardando" && !pairingCode && qrImgSrc && (
        <>
          <img
            src={qrImgSrc}
            alt="QR code do WhatsApp"
            className="rounded-[4px]"
            style={{ width: 200, height: 200, border: `1px solid ${C.line}`, background: "#fff" }}
          />
          <span className="text-[11px] zap-body" style={{ color: C.sub }}>Escaneie no WhatsApp do celular · verificando a cada 4s</span>
        </>
      )}
      {status === "aguardando" && !pairingCode && !qrImgSrc && (
        <ErroAviso mensagem="Instância criada, mas o Evolution não devolveu QR/código. Confira o painel do Evolution direto." />
      )}
    </div>
  );
}

function MetodoConexao({ metodo, setMetodo, telefone, setTelefone }) {
  return (
    <div className="mb-3">
      <div className="flex gap-2 mb-2">
        <button
          onClick={() => setMetodo("qr")}
          className="px-3 py-1.5 rounded-[4px] text-[11px] zap-mono uppercase"
          style={{ border: `1px solid ${metodo === "qr" ? C.ativo : C.line}`, background: metodo === "qr" ? "rgba(53,196,138,0.1)" : "transparent", color: metodo === "qr" ? C.ativo : C.sub }}
        >
          QR code
        </button>
        <button
          onClick={() => setMetodo("codigo")}
          className="px-3 py-1.5 rounded-[4px] text-[11px] zap-mono uppercase"
          style={{ border: `1px solid ${metodo === "codigo" ? C.ativo : C.line}`, background: metodo === "codigo" ? "rgba(53,196,138,0.1)" : "transparent", color: metodo === "codigo" ? C.ativo : C.sub }}
        >
          Código (Whatsapp no PC)
        </button>
      </div>
      {metodo === "codigo" && (
        <input
          value={telefone}
          onChange={(e) => setTelefone(e.target.value)}
          placeholder="número com DDI, ex: 5511999999999"
          className="px-3 py-2 rounded-[4px] text-[12px] zap-mono outline-none w-full"
          style={{ background: "rgba(0,0,0,0.3)", border: `1px solid ${C.line}`, color: C.text }}
        />
      )}
    </div>
  );
}

function PuxarNumeroForm({ chips, nichos, fluxos = [], onCriado, onFechar }) {
  const candidatos = chips.filter((c) => !c.zap_numero_id && c.nome);
  const [checando, setChecando] = useState(true);
  const [disponiveis, setDisponiveis] = useState([]);
  const [chipId, setChipId] = useState(null);
  const [destino, setDestino] = useState(nichos[0] ? `n:${nichos[0].id}` : "");
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState(null);

  useEffect(() => {
    let vivo = true;
    (async () => {
      setChecando(true);
      const resultados = await Promise.all(
        candidatos.map(async (c) => {
          const { data, error } = await supabase.functions.invoke("zap-evolution", {
            body: { action: "status", instanceName: c.nome },
          });
          const conectado = !error && !data?.error && data?.state === "open";
          return conectado ? c : null;
        })
      );
      if (!vivo) return;
      const abertos = resultados.filter(Boolean);
      setDisponiveis(abertos);
      setChipId(abertos[0]?.id ?? null);
      setChecando(false);
    })();
    return () => { vivo = false; };
  }, [chips.map((c) => c.id).join(",")]);

  const puxar = async () => {
    const chip = disponiveis.find((c) => c.id === chipId);
    if (!chip || !destino) return;
    const fluxo = destino.startsWith("f:") ? fluxos[Number(destino.slice(2))] : null;
    const nichoId = fluxo ? fluxo.nichoId : Number(destino.slice(2));
    setSalvando(true);
    setErro(null);
    const { data: novoNumero, error: e1 } = await supabase
      .from("zap_numeros")
      .insert({ instancia: chip.nome, nicho_id: nichoId, status: "aquecendo", ...(fluxo ? { filtro_categoria: fluxo.categoria } : {}) })
      .select()
      .single();
    if (e1) {
      setSalvando(false);
      setErro(e1.code === "23505" ? "já existe uma instância com esse nome" : e1.message);
      return;
    }
    const { error: e2 } = await supabase.from("zap_chips").update({ zap_numero_id: novoNumero.id }).eq("id", chip.id);
    setSalvando(false);
    if (e2) {
      setErro(e2.message);
      return;
    }
    onCriado();
    onFechar();
  };

  if (checando) {
    return (
      <Card className="p-4 mb-4">
        <div className="text-[12px]" style={{ color: C.sub }}>Checando quais chips estão conectados...</div>
      </Card>
    );
  }

  if (disponiveis.length === 0) {
    return (
      <Card className="p-4 mb-4">
        <div className="text-[12px]" style={{ color: C.sub }}>
          Nenhum chip conectado disponível pra puxar — todos já estão em uso, desconectados, ou você ainda não cadastrou nenhum.
          Vá em <span style={{ color: C.text }}>Cadastro de números</span> pra conectar um chip primeiro.
        </div>
        <button onClick={onFechar} className="text-[12px] mt-2" style={{ color: C.sub }}>fechar</button>
      </Card>
    );
  }

  return (
    <Card className="p-4 mb-4">
      <div className="flex items-center gap-3 flex-wrap">
        <select
          value={chipId ?? ""}
          onChange={(e) => setChipId(Number(e.target.value))}
          className="px-3 py-2 rounded-[4px] text-[12px] zap-mono outline-none flex-1 min-w-[160px]"
          style={{ background: "rgba(0,0,0,0.3)", border: `1px solid ${C.line}`, color: C.text }}
        >
          {disponiveis.map((c) => <option key={c.id} value={c.id} style={{ background: C.panel, color: C.text }}>{c.nome} · {c.numero}</option>)}
        </select>
        <select
          value={destino}
          onChange={(e) => setDestino(e.target.value)}
          className="px-3 py-2 rounded-[4px] text-[12px] zap-mono outline-none"
          style={{ background: "rgba(0,0,0,0.3)", border: `1px solid ${C.line}`, color: C.text }}
        >
          {nichos.map((n) => <option key={n.id} value={`n:${n.id}`} style={{ background: C.panel, color: C.text }}>{n.nome}</option>)}
          {fluxos.map((f, i) => <option key={f.nome} value={`f:${i}`} style={{ background: C.panel, color: C.text }}>{f.nome}</option>)}
        </select>
        <button onClick={puxar} disabled={salvando || !chipId || !destino} className="px-3 py-2 text-[12px] rounded-[4px] zap-body" style={{ background: C.ativo, color: "#06110B", opacity: salvando ? 0.6 : 1 }}>
          {salvando ? "puxando..." : "Puxar número"}
        </button>
        <button onClick={onFechar} className="text-[12px]" style={{ color: C.sub }}>cancelar</button>
      </div>
      <div className="text-[11px] mt-2" style={{ color: C.sub }}>
        A conexão (QR/código) já deve estar feita no Cadastro de números — aqui só entra pro sistema de grupos.
      </div>
      {erro && <div className="text-[11px] mt-2" style={{ color: C.banido }}>{erro}</div>}
    </Card>
  );
}

function NumerosTab({ nichos, numeros, cobertura, fluxosCob, chips, loading, onRecarregar }) {
  const [criando, setCriando] = useState(false);

  const porNicho = useMemo(() => {
    const grupos = {};
    numeros.filter((n) => !n.filtro_categoria).forEach((n) => { (grupos[n.nicho] ||= []).push(n); });
    return grupos;
  }, [numeros]);

  const totalPorNicho = useMemo(() => {
    const m = {};
    cobertura.forEach((c) => { m[c.nome] = c.total_grupos; });
    return m;
  }, [cobertura]);

  // números de fluxo (com filtro de categoria) não aparecem no bloco do nicho, mas contam como cobertos dele
  const cobertosDeFluxo = useMemo(() => {
    const m = {};
    numeros.filter((n) => n.filtro_categoria).forEach((n) => { m[n.nicho] = (m[n.nicho] ?? 0) + n.entrou; });
    return m;
  }, [numeros]);

  const blocosFluxo = FLUXOS.map((f) => {
    const nicho = nichos.find((n) => n.nome === f.nichoNome);
    const cob = fluxosCob.find((c) => c.nicho_id === nicho?.id && c.categoria === f.categoria);
    return {
      ...f,
      nichoId: nicho?.id,
      total: cob?.total_grupos ?? 0,
      numeros: numeros.filter((n) => n.nicho === f.nichoNome && n.filtro_categoria === f.categoria),
    };
  }).filter((f) => f.nichoId);

  const nichosComNumero = Object.keys(porNicho);
  const nichosSemNumero = nichos.filter((n) => !nichosComNumero.includes(n.nome));

  return (
    <div>
      <div className="flex items-center justify-between mb-6">
        <Header title="Progresso de entrada" sub={`${numeros.length} números cadastrados · limite de 800 grupos e 100 entradas/dia cada, por nicho`} />
        <button onClick={() => setCriando((c) => !c)} disabled={nichos.length === 0} className="px-3 py-2 text-[12px] rounded-[4px] zap-body transition-colors shrink-0" style={{ border: `1px solid ${C.line}`, color: C.sub, opacity: nichos.length === 0 ? 0.4 : 1 }}>
          + Puxar número do cadastro
        </button>
      </div>

      {criando && <PuxarNumeroForm chips={chips} nichos={nichos} fluxos={blocosFluxo} onCriado={onRecarregar} onFechar={() => setCriando(false)} />}

      {loading ? (
        <Spinner />
      ) : nichos.length === 0 ? (
        <EmptyState titulo="Nenhum nicho criado ainda" sub="Crie um nicho na aba Importar grupos antes de cadastrar números." />
      ) : (
        <>
          {nichosComNumero.map((nicho) => (
            <NichoBlock key={nicho} nicho={nicho} numeros={porNicho[nicho]} totalCatalogo={totalPorNicho[nicho] ?? 0} cobertosExtra={cobertosDeFluxo[nicho] ?? 0} onRecarregar={onRecarregar} />
          ))}
          {nichosSemNumero.map((n) => (
            <NichoBlock key={n.id} nicho={n.nome} numeros={[]} totalCatalogo={totalPorNicho[n.nome] ?? 0} cobertosExtra={cobertosDeFluxo[n.nome] ?? 0} onRecarregar={onRecarregar} />
          ))}
          {blocosFluxo.map((f) => (
            <NichoBlock key={f.nome} nicho={f.nome} numeros={f.numeros} totalCatalogo={f.total} onRecarregar={onRecarregar} />
          ))}
        </>
      )}
    </div>
  );
}

// ---------- Cadastro de números (inventário de chips) ----------

function semanaAquecimento(iniciadoEm) {
  const dias = (Date.now() - new Date(iniciadoEm).getTime()) / (24 * 60 * 60 * 1000);
  return Math.min(Math.floor(dias / 7) + 1, 4);
}

function idadeTexto(criadoEm) {
  const criado = new Date(criadoEm + "T00:00:00");
  const hoje = new Date();
  let meses = (hoje.getFullYear() - criado.getFullYear()) * 12 + (hoje.getMonth() - criado.getMonth());
  let dias = hoje.getDate() - criado.getDate();
  if (dias < 0) {
    meses -= 1;
    const diaAnterior = new Date(hoje.getFullYear(), hoje.getMonth(), 0).getDate();
    dias += diaAnterior;
  }
  if (meses <= 0 && dias === 0) return "hoje";
  const partes = [];
  if (meses > 0) partes.push(`${meses}m`);
  partes.push(`${dias}d`);
  return partes.join(" ");
}

function NovoChipForm({ onCriado, onFechar }) {
  const [numero, setNumero] = useState("");
  const [nome, setNome] = useState("");
  const [local, setLocal] = useState("");
  const [criadoEm, setCriadoEm] = useState(() => new Date().toISOString().slice(0, 10));
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState(null);

  const salvar = async () => {
    if (!numero.trim()) return;
    setSalvando(true);
    setErro(null);
    const { error } = await supabase.from("zap_chips").insert({
      numero: numero.trim(),
      nome: nome.trim() || null,
      local: local.trim() || null,
      criado_em: criadoEm,
    });
    setSalvando(false);
    if (error) {
      setErro(error.code === "23505" ? "esse número já está cadastrado" : error.message);
      return;
    }
    onCriado();
    onFechar();
  };

  return (
    <Card className="p-4 mb-4">
      <div className="grid grid-cols-2 gap-3 mb-3">
        <input value={numero} onChange={(e) => setNumero(e.target.value)} placeholder="número (com DDI)" className="px-3 py-2 rounded-[4px] text-[12px] zap-mono outline-none" style={{ background: "rgba(0,0,0,0.3)", border: `1px solid ${C.line}`, color: C.text }} />
        <input value={nome} onChange={(e) => setNome(e.target.value)} placeholder="nome / apelido" className="px-3 py-2 rounded-[4px] text-[12px] zap-body outline-none" style={{ background: "rgba(0,0,0,0.3)", border: `1px solid ${C.line}`, color: C.text }} />
        <input value={local} onChange={(e) => setLocal(e.target.value)} placeholder="local (tablet, Memu, celular...)" className="px-3 py-2 rounded-[4px] text-[12px] zap-body outline-none" style={{ background: "rgba(0,0,0,0.3)", border: `1px solid ${C.line}`, color: C.text }} />
        <div className="flex items-center gap-2">
          <span className="text-[11px]" style={{ color: C.sub }}>criado em</span>
          <input type="date" value={criadoEm} onChange={(e) => setCriadoEm(e.target.value)} className="px-2 py-2 rounded-[4px] text-[12px] zap-mono outline-none flex-1" style={{ background: "rgba(0,0,0,0.3)", border: `1px solid ${C.line}`, color: C.text }} />
        </div>
      </div>
      <div className="flex items-center gap-2">
        <button onClick={salvar} disabled={salvando || !numero.trim()} className="px-3 py-2 text-[12px] rounded-[4px] zap-body" style={{ background: C.ativo, color: "#06110B", opacity: salvando ? 0.6 : 1 }}>
          {salvando ? "salvando..." : "Salvar"}
        </button>
        <button onClick={onFechar} className="text-[12px]" style={{ color: C.sub }}>cancelar</button>
      </div>
      {erro && <div className="text-[11px] mt-2" style={{ color: C.banido }}>{erro}</div>}
    </Card>
  );
}

// ---------- Proxies: regras e seletor ----------

const MAX_POR_PROXY = 3;

// quantos chips estão usando o proxy (chip com número banido libera a vaga)
function usadosDoProxy(proxyId, chips) {
  return chips.filter((c) => c.proxy_id === proxyId && c.zap_numeros?.status !== "banido").length;
}

function diasParaVencer(data) {
  if (!data) return null;
  return Math.ceil((new Date(data + "T23:59:59").getTime() - Date.now()) / (24 * 60 * 60 * 1000));
}

function ProxySelect({ proxies, chips, value, onChange, chipId }) {
  const chipAtual = chips.find((c) => c.id === chipId);
  return (
    <select
      value={value ?? ""}
      onChange={(e) => onChange(e.target.value ? Number(e.target.value) : null)}
      className="px-3 py-2 rounded-[4px] text-[12px] zap-mono outline-none w-full"
      style={{ background: "rgba(0,0,0,0.3)", border: `1px solid ${C.line}`, color: C.text }}
    >
      <option value="">Sem proxy</option>
      {proxies.map((p) => {
        const usados = usadosDoProxy(p.id, chips);
        const dele = chipAtual?.proxy_id === p.id;
        const cheio = usados >= MAX_POR_PROXY && !dele;
        const dias = diasParaVencer(p.expira_em);
        const vencido = dias !== null && dias < 0;
        return (
          <option key={p.id} value={p.id} disabled={cheio || vencido}>
            {p.nome} · {usados}/{MAX_POR_PROXY}{cheio ? " (cheio)" : ""}{vencido ? " (vencido)" : ""}
          </option>
        );
      })}
    </select>
  );
}

function StatusConexaoChip({ chip, chips = [], proxies = [], onRecarregar }) {
  const [checando, setChecando] = useState(true);
  const [estado, setEstado] = useState(null); // 'open' | outro estado | null
  const [existeNoEvolution, setExisteNoEvolution] = useState(true);
  const [reconectando, setReconectando] = useState(false);
  const [metodo, setMetodo] = useState("qr");
  const [telefone, setTelefone] = useState(() => String(chip.numero ?? "").replace(/\D/g, ""));
  const [proxyId, setProxyId] = useState(chip.proxy_id ?? null);
  const [iniciado, setIniciado] = useState(false);
  const [erroProxy, setErroProxy] = useState(null);
  const [verificando, setVerificando] = useState(false);
  const [ultimaVerificacao, setUltimaVerificacao] = useState(null); // 'atualizado' | 'sem_mudanca' | null

  // pra chip já vinculado, usa o nome real da instância no Evolution
  // (pode ser diferente do nome do chip, ex: "BR Market" vs "BR-Market");
  // pra chip ainda não vinculado, o nome do chip é o que vai virar a instância.
  const instancia = chip.zap_numeros?.instancia || chip.nome;

  const checar = async () => {
    if (!instancia) { setChecando(false); setEstado(null); return; }
    setChecando(true);
    const { data, error } = await supabase.functions.invoke("zap-evolution", {
      body: { action: "status", instanceName: instancia },
    });
    setChecando(false);
    if (error || data?.error) {
      setExisteNoEvolution(false);
      setEstado(null);
      return;
    }
    setExisteNoEvolution(true);
    setEstado(data.state);
  };

  useEffect(() => { checar(); }, [instancia]);

  // botão manual: re-checa o Evolution agora e sincroniza o status do
  // número no Supabase (ativo se conectou, revalidando se não), pra você
  // ver se uma conexão feita direto no Evolution já refletiu no sistema.
  const verificarAgora = async () => {
    if (!instancia) return;
    setVerificando(true);
    setUltimaVerificacao(null);
    const { data, error } = await supabase.functions.invoke("zap-evolution", {
      body: { action: "status", instanceName: instancia },
    });
    if (error || data?.error) {
      setExisteNoEvolution(false);
      setEstado(null);
      setVerificando(false);
      setUltimaVerificacao("sem_mudanca");
      return;
    }
    setExisteNoEvolution(true);
    const novoEstado = data.state;
    setEstado(novoEstado);

    if (chip.zap_numero_id) {
      const statusAtual = chip.zap_numeros?.status;
      if (novoEstado === "open" && (statusAtual === "revalidando" || statusAtual === "aquecendo")) {
        await supabase.from("zap_numeros").update({ status: "ativo" }).eq("id", chip.zap_numero_id);
        setUltimaVerificacao("atualizado");
      } else if (novoEstado !== "open" && (statusAtual === "ativo" || statusAtual === "cheio")) {
        await supabase.from("zap_numeros").update({ status: "revalidando" }).eq("id", chip.zap_numero_id);
        setUltimaVerificacao("atualizado");
      } else {
        setUltimaVerificacao("sem_mudanca");
      }
    } else {
      setUltimaVerificacao("sem_mudanca");
    }

    setVerificando(false);
    onRecarregar();
  };

  const botaoVerificar = (
    <button
      onClick={verificarAgora}
      disabled={verificando || !instancia}
      className="p-1.5 rounded-[4px] shrink-0"
      style={{ color: ultimaVerificacao === "atualizado" ? C.ativo : C.sub, opacity: verificando ? 0.5 : 1 }}
      title={
        ultimaVerificacao === "atualizado"
          ? "conexão atualizada"
          : ultimaVerificacao === "sem_mudanca"
          ? "verificado — sem mudança"
          : "verificar conexão agora"
      }
    >
      <RefreshCw size={13} className={verificando ? "zap-spin" : ""} />
    </button>
  );

  const fecharModal = () => {
    setReconectando(false);
    setIniciado(false);
    setErroProxy(null);
  };

  // escolhe o proxy (a trava de 3 por proxy é conferida no banco) e só então gera o QR/código
  const iniciarConexao = async () => {
    setErroProxy(null);
    if (metodo === "codigo" && !telefone.trim()) return;
    if ((chip.proxy_id ?? null) !== proxyId) {
      const { error } = await supabase.from("zap_chips").update({ proxy_id: proxyId }).eq("id", chip.id);
      if (error) {
        setErroProxy(String(error.message).includes("limite_proxy") ? "Esse proxy já tem 3 números. Escolha outro." : error.message);
        return;
      }
    }
    setIniciado(true);
  };

  const modal = reconectando && (
    <div className="fixed inset-0 z-50 flex items-center justify-center px-4" style={{ background: "rgba(0,0,0,0.6)" }} onClick={fecharModal}>
      <div onClick={(e) => e.stopPropagation()} className="w-full max-w-[360px] rounded-[6px] p-5" style={{ background: C.panel, border: `1px solid ${C.line}` }}>
        <div className="text-[13px] zap-mono mb-3" style={{ color: C.text }}>{instancia} · conectar</div>
        {!iniciado ? (
          <>
            <MetodoConexao metodo={metodo} setMetodo={setMetodo} telefone={telefone} setTelefone={setTelefone} />
            <div className="text-[11px] mb-1.5 zap-mono uppercase" style={{ color: C.sub }}>Proxy</div>
            <div className="mb-3">
              <ProxySelect proxies={proxies} chips={chips} value={proxyId} onChange={setProxyId} chipId={chip.id} />
              {proxies.length === 0 && (
                <div className="text-[11px] mt-1" style={{ color: C.sub }}>Nenhum proxy cadastrado ainda (aba Proxies).</div>
              )}
            </div>
            <button
              onClick={iniciarConexao}
              disabled={metodo === "codigo" && !telefone.trim()}
              className="px-3 py-2 text-[12px] rounded-[4px] zap-body"
              style={{ background: C.ativo, color: "#06110B" }}
            >
              {metodo === "codigo" ? "Gerar código" : "Gerar QR code"}
            </button>
            {erroProxy && <div className="text-[11px] mt-2" style={{ color: C.banido }}>{erroProxy}</div>}
          </>
        ) : (
          <QrConector
            acao="connect"
            instanceName={instancia}
            phoneNumber={metodo === "codigo" ? telefone.trim() : null}
            proxyId={proxyId}
            onConectado={async () => {
              if (chip.zap_numero_id) {
                // número pausado/banido de propósito continua como está ao reconectar
                await supabase.from("zap_numeros").update({ status: "ativo" }).eq("id", chip.zap_numero_id).in("status", ["revalidando", "aquecendo", "ativo", "cheio"]);
              }
              fecharModal();
              checar();
              onRecarregar();
            }}
          />
        )}
        <button onClick={fecharModal} className="text-[11px] mt-2 block" style={{ color: C.sub }}>cancelar</button>
      </div>
    </div>
  );

  if (!instancia || checando) {
    return (
      <span className="inline-flex items-center gap-1">
        <Led color={C.pausado} title={!instancia ? "defina um nome pra poder conectar" : "checando..."} />
        {instancia && botaoVerificar}
      </span>
    );
  }

  if (estado === "open") {
    return (
      <span className="inline-flex items-center gap-1">
        <Led color={C.ativo} title="conectado" />
        {botaoVerificar}
      </span>
    );
  }

  // chip que nunca conectou precisa "amadurecer" 7 dias (contando a idade
  // cadastrada) antes de poder conectar pela primeira vez. Reconexão de um
  // chip que já existiu no Evolution antes não passa por essa trava de novo.
  const idadeDias = (Date.now() - new Date(chip.criado_em + "T00:00:00").getTime()) / (24 * 60 * 60 * 1000);
  const faltamDias = Math.ceil(7 - idadeDias);
  if (!existeNoEvolution && faltamDias > 0) {
    return (
      <span className="inline-flex items-center gap-1">
        <Led color={C.pausado} title={`amadurecendo — faltam ${faltamDias} ${faltamDias === 1 ? "dia" : "dias"} pra poder conectar`} />
        {botaoVerificar}
      </span>
    );
  }

  return (
    <>
      <span className="inline-flex items-center gap-1">
        <button onClick={() => setReconectando(true)} className="p-1.5 rounded-[4px]" title={existeNoEvolution ? "desconectado · clique pra reconectar" : "não conectado · clique pra conectar"}>
          <Led color={C.banido} />
        </button>
        {botaoVerificar}
      </span>
      {modal}
    </>
  );
}

// troca (ou tira) o proxy de um chip que já existe no Evolution
function ProxyChipButton({ chip, chips, proxies, onRecarregar }) {
  const [aberto, setAberto] = useState(false);
  const [proxyId, setProxyId] = useState(chip.proxy_id ?? null);
  const [salvando, setSalvando] = useState(false);
  const [msg, setMsg] = useState(null);
  const instancia = chip.zap_numeros?.instancia || chip.nome;
  const atual = proxies.find((p) => p.id === chip.proxy_id);

  if (!instancia) return null;

  const aplicar = async () => {
    setSalvando(true);
    setMsg(null);
    if ((chip.proxy_id ?? null) !== proxyId) {
      const { error } = await supabase.from("zap_chips").update({ proxy_id: proxyId }).eq("id", chip.id);
      if (error) {
        setMsg(String(error.message).includes("limite_proxy") ? "Esse proxy já tem 3 números. Escolha outro." : error.message);
        setSalvando(false);
        return;
      }
    }
    const { data, error } = await supabase.functions.invoke("zap-evolution", {
      body: { action: "proxy_aplicar", instanceName: instancia, proxyId },
    });
    setSalvando(false);
    if (error || data?.error) {
      setMsg(`Salvo no sistema, mas não aplicou no Evolution: ${data?.error ?? error.message}`);
      onRecarregar();
      return;
    }
    setAberto(false);
    onRecarregar();
  };

  return (
    <>
      <button
        onClick={() => { setProxyId(chip.proxy_id ?? null); setMsg(null); setAberto(true); }}
        className="p-1.5 rounded-[4px]"
        style={{ color: atual ? C.ativo : C.sub }}
        title={atual ? `proxy: ${atual.nome}` : "sem proxy · clique pra escolher"}
      >
        <Globe size={13} />
      </button>
      {aberto && (
        <div className="fixed inset-0 z-50 flex items-center justify-center px-4" style={{ background: "rgba(0,0,0,0.6)" }} onClick={() => setAberto(false)}>
          <div onClick={(e) => e.stopPropagation()} className="w-full max-w-[360px] rounded-[6px] p-5 text-left" style={{ background: C.panel, border: `1px solid ${C.line}` }}>
            <div className="text-[13px] zap-mono mb-3" style={{ color: C.text }}>{instancia} · proxy</div>
            <ProxySelect proxies={proxies} chips={chips} value={proxyId} onChange={setProxyId} chipId={chip.id} />
            <div className="text-[11px] mt-2 mb-3" style={{ color: C.sub }}>Aplica na hora no Evolution. Eu não sei se trocar o proxy de uma conta conectada derruba a sessão.</div>
            <div className="flex items-center gap-3">
              <button onClick={aplicar} disabled={salvando} className="px-3 py-2 text-[12px] rounded-[4px] zap-body" style={{ background: C.ativo, color: "#06110B", opacity: salvando ? 0.6 : 1 }}>
                {salvando ? "aplicando..." : "Aplicar"}
              </button>
              <button onClick={() => setAberto(false)} className="text-[12px]" style={{ color: C.sub }}>cancelar</button>
            </div>
            {msg && <div className="text-[11px] mt-2" style={{ color: C.banido }}>{msg}</div>}
          </div>
        </div>
      )}
    </>
  );
}

function ChipRow({ chip, chips = [], proxies = [], onRecarregar }) {
  const [editando, setEditando] = useState(false);
  const [numero, setNumero] = useState(chip.numero);
  const [nome, setNome] = useState(chip.nome ?? "");
  const [local, setLocal] = useState(chip.local ?? "");
  const [criadoEm, setCriadoEm] = useState(chip.criado_em);
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState(null);
  const [aquecendoAcao, setAquecendoAcao] = useState(false);

  const salvar = async () => {
    if (!numero.trim()) return;
    setSalvando(true);
    setErro(null);
    const { error } = await supabase
      .from("zap_chips")
      .update({ numero: numero.trim(), nome: nome.trim() || null, local: local.trim() || null, criado_em: criadoEm })
      .eq("id", chip.id);
    setSalvando(false);
    if (error) {
      setErro(error.code === "23505" ? "esse número já está cadastrado" : error.message);
      return;
    }
    setEditando(false);
    onRecarregar();
  };

  const deletar = async () => {
    await supabase.from("zap_chips").delete().eq("id", chip.id);
    onRecarregar();
  };

  const trocarParaAquecer = async () => {
    setAquecendoAcao(true);
    await supabase.from("zap_chips").update({
      aquecimento_iniciado_em: new Date().toISOString(),
      aquecimento_concluido: false,
    }).eq("id", chip.id);
    setAquecendoAcao(false);
    onRecarregar();
  };

  if (editando) {
    return (
      <tr style={{ borderTop: `1px solid ${C.line}`, background: "rgba(255,255,255,0.02)" }}>
        <td className="px-3 py-2.5"><input value={nome} onChange={(e) => setNome(e.target.value)} placeholder="nome" className="w-full px-2 py-1.5 rounded-[4px] text-[12px] zap-body outline-none" style={{ background: "rgba(0,0,0,0.3)", border: `1px solid ${C.line}`, color: C.text }} /></td>
        <td className="px-3 py-2.5"><input value={numero} onChange={(e) => setNumero(e.target.value)} placeholder="número" className="w-full px-2 py-1.5 rounded-[4px] text-[12px] zap-mono outline-none" style={{ background: "rgba(0,0,0,0.3)", border: `1px solid ${C.line}`, color: C.text }} /></td>
        <td className="px-3 py-2.5"><input value={local} onChange={(e) => setLocal(e.target.value)} placeholder="local" className="w-full px-2 py-1.5 rounded-[4px] text-[12px] zap-body outline-none" style={{ background: "rgba(0,0,0,0.3)", border: `1px solid ${C.line}`, color: C.text }} /></td>
        <td className="px-3 py-2.5"><input type="date" value={criadoEm} onChange={(e) => setCriadoEm(e.target.value)} className="w-full px-2 py-1.5 rounded-[4px] text-[12px] zap-mono outline-none" style={{ background: "rgba(0,0,0,0.3)", border: `1px solid ${C.line}`, color: C.text }} /></td>
        <td className="px-3 py-2.5" colSpan={2}>
          <div className="flex items-center gap-2">
            <button onClick={salvar} disabled={salvando || !numero.trim()} className="px-2.5 py-1.5 text-[11px] rounded-[4px] zap-body" style={{ background: C.ativo, color: "#06110B", opacity: salvando ? 0.6 : 1 }}>
              {salvando ? "..." : "salvar"}
            </button>
            <button onClick={() => setEditando(false)} className="text-[11px]" style={{ color: C.sub }}>cancelar</button>
            {erro && <span className="text-[11px]" style={{ color: C.banido }}>{erro}</span>}
          </div>
        </td>
      </tr>
    );
  }

  return (
    <tr style={{ borderTop: `1px solid ${C.line}` }}>
      <td className="px-3 py-2.5 zap-body" style={{ color: C.text }}>{chip.nome || <span style={{ color: C.sub }}>—</span>}</td>
      <td className="px-3 py-2.5 zap-mono" style={{ color: C.text }}>{chip.numero}</td>
      <td className="px-3 py-2.5 zap-body" style={{ color: C.sub }}>
        {chip.local || "—"}
        {chip.proxy_id && (
          <div className="zap-mono text-[10px] mt-0.5 truncate" style={{ color: C.ativo }} title="proxy">
            {proxies.find((p) => p.id === chip.proxy_id)?.nome ?? "proxy"}
          </div>
        )}
      </td>
      <td className="px-3 py-2.5 zap-mono" style={{ color: C.sub }}>{idadeTexto(chip.criado_em)}</td>
      <td className="px-3 py-2.5">
        <div>
          {chip.zap_numeros && chip.zap_numeros.status !== "banido" ? (
            <span className="inline-flex items-center gap-1.5 text-[11px] zap-mono uppercase" style={{ color: C.ativo }}>
              <Led color={C.ativo} /> em uso
            </span>
          ) : chip.aquecimento_concluido ? (
            <span className="inline-flex items-center gap-1.5 text-[11px] zap-mono uppercase" style={{ color: C.ativo }}>
              <Led color={C.ativo} /> pronto
            </span>
          ) : chip.aquecimento_iniciado_em ? (
            <span className="inline-flex items-center gap-1.5 text-[11px] zap-mono uppercase" style={{ color: C.aquecendo }}>
              <Led color={C.aquecendo} /> aquecendo · {new Date(chip.aquecimento_iniciado_em).toLocaleDateString("pt-BR")}
            </span>
          ) : (
            <span className="inline-flex items-center gap-1.5 text-[11px] zap-mono uppercase" style={{ color: C.sub }}>
              <Led color={C.pausado} /> aguardando
            </span>
          )}
        </div>
      </td>
      <td className="px-3 py-2.5 text-right whitespace-nowrap">
        <div className="inline-flex items-center gap-2">
          <StatusConexaoChip chip={chip} chips={chips} proxies={proxies} onRecarregar={onRecarregar} />
          <ProxyChipButton chip={chip} chips={chips} proxies={proxies} onRecarregar={onRecarregar} />
          <button onClick={trocarParaAquecer} disabled={aquecendoAcao} className="p-1.5 rounded-[4px]" style={{ color: C.aquecendo }} title="trocar para aquecer">
            <Zap size={13} />
          </button>
          <button onClick={() => setEditando(true)} className="p-1.5 rounded-[4px]" style={{ color: C.sub }} title="editar chip">
            <Pencil size={13} />
          </button>
          <button onClick={deletar} className="p-1.5 rounded-[4px]" style={{ color: C.sub }} title="deletar chip">
            <Trash2 size={13} />
          </button>
        </div>
      </td>
    </tr>
  );
}

function ChipsTab({ chips, proxies = [], loading, onRecarregar }) {
  const [criando, setCriando] = useState(false);

  const disponiveis = chips.filter((c) => !c.zap_numeros || c.zap_numeros.status === "banido");
  const emUso = chips.filter((c) => c.zap_numeros && c.zap_numeros.status !== "banido");

  return (
    <div>
      <div className="flex items-center justify-between mb-6">
        <Header title="Cadastro de números" sub={`${chips.length} chips cadastrados · ${disponiveis.length} disponíveis pra usar agora`} />
        <button onClick={() => setCriando((c) => !c)} className="px-3 py-2 text-[12px] rounded-[4px] zap-body transition-colors shrink-0" style={{ border: `1px solid ${C.line}`, color: C.sub }}>
          + Cadastrar chip
        </button>
      </div>

      {criando && <NovoChipForm onCriado={onRecarregar} onFechar={() => setCriando(false)} />}

      {loading ? (
        <Spinner />
      ) : chips.length === 0 ? (
        <EmptyState titulo="Nenhum chip cadastrado" sub="Cadastre seus números aqui pra ter um inventário de reserva." />
      ) : (
        <Card className="max-w-[820px]">
          <table className="w-full text-[13px] table-fixed">
            <thead>
              <tr className="text-left zap-mono text-[10px] uppercase tracking-wide" style={{ color: C.sub }}>
                <th className="px-3 py-2.5 font-normal w-[15%]">Nome</th>
                <th className="px-3 py-2.5 font-normal w-[14%]">Número</th>
                <th className="px-3 py-2.5 font-normal w-[14%]">Local / proxy</th>
                <th className="px-3 py-2.5 font-normal w-[7%]">Idade</th>
                <th className="px-3 py-2.5 font-normal w-[24%]">Uso</th>
                <th className="px-3 py-2.5 font-normal w-[26%]"></th>
              </tr>
            </thead>
            <tbody>
              {[...emUso, ...disponiveis].map((c) => (
                <ChipRow key={c.id} chip={c} chips={chips} proxies={proxies} onRecarregar={onRecarregar} />
              ))}
            </tbody>
          </table>
        </Card>
      )}
    </div>
  );
}

// ---------- Proxies ----------

const inputProxyStyle = { background: "rgba(0,0,0,0.3)", border: `1px solid ${C.line}`, color: C.text };

function ProxyForm({ proxy, onSalvo, onFechar }) {
  const editando = !!proxy;
  const [nome, setNome] = useState(proxy?.nome ?? "");
  const [host, setHost] = useState(proxy?.host ?? "");
  const [portaHttp, setPortaHttp] = useState(proxy?.porta_http ?? "");
  const [portaSocks, setPortaSocks] = useState(proxy?.porta_socks ?? "");
  const [usuario, setUsuario] = useState("");
  const [senha, setSenha] = useState("");
  const [expiraEm, setExpiraEm] = useState(proxy?.expira_em ?? "");
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState(null);

  const pronto = nome.trim() && host.trim() && (portaHttp || portaSocks) && (editando || (usuario.trim() && senha.trim()));

  const salvar = async () => {
    if (!pronto) return;
    setSalvando(true);
    setErro(null);
    // usuário e senha vão direto pro servidor; o navegador nunca lê de volta
    const { data, error } = await supabase.functions.invoke("zap-evolution", {
      body: {
        action: "proxy_salvar",
        id: proxy?.id,
        nome: nome.trim(),
        host: host.trim(),
        porta_http: portaHttp ? Number(portaHttp) : null,
        porta_socks: portaSocks ? Number(portaSocks) : null,
        usuario: usuario.trim(),
        senha: senha.trim(),
        expira_em: expiraEm || null,
      },
    });
    setSalvando(false);
    if (error || data?.error) {
      setErro(data?.error ?? error.message);
      return;
    }
    onSalvo();
    onFechar();
  };

  return (
    <Card className="p-4 mb-4">
      <div className="grid grid-cols-2 gap-3 mb-3">
        <input value={nome} onChange={(e) => setNome(e.target.value)} placeholder="nome (ex: Geonix BR 1)" className="px-3 py-2 rounded-[4px] text-[12px] zap-body outline-none" style={inputProxyStyle} />
        <input value={host} onChange={(e) => setHost(e.target.value)} placeholder="IP (ex: 205.186.92.118)" className="px-3 py-2 rounded-[4px] text-[12px] zap-mono outline-none" style={inputProxyStyle} />
        <input value={portaHttp} onChange={(e) => setPortaHttp(e.target.value.replace(/\D/g, ""))} placeholder="porta HTTP(s)" className="px-3 py-2 rounded-[4px] text-[12px] zap-mono outline-none" style={inputProxyStyle} />
        <input value={portaSocks} onChange={(e) => setPortaSocks(e.target.value.replace(/\D/g, ""))} placeholder="porta SOCKS5 (a que o sistema usa)" className="px-3 py-2 rounded-[4px] text-[12px] zap-mono outline-none" style={inputProxyStyle} />
        <input value={usuario} onChange={(e) => setUsuario(e.target.value)} placeholder={editando ? "usuário (vazio = manter)" : "usuário"} autoComplete="off" className="px-3 py-2 rounded-[4px] text-[12px] zap-mono outline-none" style={inputProxyStyle} />
        <input type="password" value={senha} onChange={(e) => setSenha(e.target.value)} placeholder={editando ? "senha (vazio = manter)" : "senha"} autoComplete="new-password" className="px-3 py-2 rounded-[4px] text-[12px] zap-mono outline-none" style={inputProxyStyle} />
        <div className="flex items-center gap-2 col-span-2">
          <span className="text-[11px]" style={{ color: C.sub }}>vence em</span>
          <input type="date" value={expiraEm ?? ""} onChange={(e) => setExpiraEm(e.target.value)} className="px-2 py-2 rounded-[4px] text-[12px] zap-mono outline-none" style={inputProxyStyle} />
        </div>
      </div>
      <div className="flex items-center gap-2">
        <button onClick={salvar} disabled={salvando || !pronto} className="px-3 py-2 text-[12px] rounded-[4px] zap-body" style={{ background: C.ativo, color: "#06110B", opacity: salvando || !pronto ? 0.6 : 1 }}>
          {salvando ? "salvando..." : editando ? "Salvar alterações" : "Salvar proxy"}
        </button>
        <button onClick={onFechar} className="text-[12px]" style={{ color: C.sub }}>cancelar</button>
      </div>
      {erro && <div className="text-[11px] mt-2" style={{ color: C.banido }}>{erro}</div>}
    </Card>
  );
}

// data de vencimento editável direto na linha (renovou? é só trocar a data)
function ValidadeProxy({ proxy, onSalvo }) {
  const [data, setData] = useState(proxy.expira_em ?? "");
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState(null);
  useEffect(() => { setData(proxy.expira_em ?? ""); }, [proxy.expira_em]);

  const dias = diasParaVencer(data || null);
  const cor = dias === null ? C.sub : dias < 0 ? C.banido : dias <= 7 ? "#D9A441" : C.ativo;
  const texto = dias === null ? "sem data" : dias < 0 ? `vencido há ${-dias} ${-dias === 1 ? "dia" : "dias"}` : dias === 0 ? "vence hoje" : `faltam ${dias} ${dias === 1 ? "dia" : "dias"}`;

  const salvar = async (novaData) => {
    setData(novaData);
    if (!novaData) return;
    setSalvando(true);
    setErro(null);
    const { error } = await supabase.from("zap_proxies").update({ expira_em: novaData }).eq("id", proxy.id);
    setSalvando(false);
    if (error) { setErro(error.message); return; }
    onSalvo();
  };

  return (
    <div>
      <input
        type="date"
        value={data}
        onChange={(e) => salvar(e.target.value)}
        className="px-2 py-1 rounded-[4px] text-[11px] zap-mono outline-none"
        style={{ ...inputProxyStyle, opacity: salvando ? 0.6 : 1 }}
        title="trocou a data? salva sozinho"
      />
      <div className="zap-mono text-[10px] mt-1" style={{ color: cor }}>{texto}</div>
      {erro && <div className="text-[10px]" style={{ color: C.banido }}>{erro}</div>}
    </div>
  );
}

function ProxyRow({ proxy, chips, onRecarregar }) {
  const [editando, setEditando] = useState(false);
  const [confirmando, setConfirmando] = useState(false);
  const usados = chips.filter((c) => c.proxy_id === proxy.id && c.zap_numeros?.status !== "banido");

  const apagar = async () => {
    await supabase.from("zap_proxies").delete().eq("id", proxy.id);
    onRecarregar();
  };

  if (editando) {
    return (
      <tr>
        <td colSpan={5} className="px-3 py-3" style={{ borderTop: `1px solid ${C.line}` }}>
          <ProxyForm proxy={proxy} onSalvo={onRecarregar} onFechar={() => setEditando(false)} />
        </td>
      </tr>
    );
  }

  return (
    <tr style={{ borderTop: `1px solid ${C.line}` }}>
      <td className="px-3 py-2.5 zap-body" style={{ color: C.text }}>{proxy.nome}</td>
      <td className="px-3 py-2.5 zap-mono text-[11px]" style={{ color: C.sub }}>
        {proxy.host}
        <div>HTTP {proxy.porta_http ?? "—"} · SOCKS5 {proxy.porta_socks ?? "—"}</div>
      </td>
      <td className="px-3 py-2.5"><ValidadeProxy proxy={proxy} onSalvo={onRecarregar} /></td>
      <td className="px-3 py-2.5">
        <span className="zap-mono text-[12px]" style={{ color: usados.length >= MAX_POR_PROXY ? C.banido : C.text }}>
          {usados.length}/{MAX_POR_PROXY}
        </span>
        <div className="text-[10px] zap-body" style={{ color: C.sub }}>{usados.map((c) => c.nome || c.numero).join(", ") || "livre"}</div>
      </td>
      <td className="px-3 py-2.5 text-right whitespace-nowrap">
        <div className="inline-flex items-center gap-2">
          <button onClick={() => setEditando(true)} className="p-1.5 rounded-[4px]" style={{ color: C.sub }} title="editar proxy">
            <Pencil size={13} />
          </button>
          {confirmando ? (
            <span className="inline-flex items-center gap-2 text-[11px]">
              <button onClick={apagar} style={{ color: C.banido }}>apagar mesmo</button>
              <button onClick={() => setConfirmando(false)} style={{ color: C.sub }}>não</button>
            </span>
          ) : (
            <button onClick={() => setConfirmando(true)} className="p-1.5 rounded-[4px]" style={{ color: C.sub }} title="apagar proxy">
              <Trash2 size={13} />
            </button>
          )}
        </div>
      </td>
    </tr>
  );
}

function ProxiesTab({ proxies, chips, loading, onRecarregar }) {
  const [criando, setCriando] = useState(false);
  const vagas = proxies.reduce((s, p) => s + Math.max(0, MAX_POR_PROXY - usadosDoProxy(p.id, chips)), 0);

  return (
    <div>
      <div className="flex items-center justify-between mb-6">
        <Header title="Proxies" sub={`${proxies.length} cadastrados · ${vagas} vagas livres · máximo de ${MAX_POR_PROXY} números por proxy`} />
        <button onClick={() => setCriando((c) => !c)} className="px-3 py-2 text-[12px] rounded-[4px] zap-body transition-colors shrink-0" style={{ border: `1px solid ${C.line}`, color: C.sub }}>
          + Cadastrar proxy
        </button>
      </div>

      {criando && <ProxyForm onSalvo={onRecarregar} onFechar={() => setCriando(false)} />}

      {loading ? (
        <Spinner />
      ) : proxies.length === 0 ? (
        <EmptyState titulo="Nenhum proxy cadastrado" sub="Cadastre o IP, as portas, o usuário, a senha e a data de vencimento. Depois é só escolher o proxy na hora de conectar o número." />
      ) : (
        <Card className="max-w-[820px]">
          <table className="w-full text-[13px] table-fixed">
            <thead>
              <tr className="text-left zap-mono text-[10px] uppercase tracking-wide" style={{ color: C.sub }}>
                <th className="px-3 py-2.5 font-normal w-[20%]">Nome</th>
                <th className="px-3 py-2.5 font-normal w-[27%]">IP e portas</th>
                <th className="px-3 py-2.5 font-normal w-[20%]">Vencimento</th>
                <th className="px-3 py-2.5 font-normal w-[19%]">Números</th>
                <th className="px-3 py-2.5 font-normal w-[14%]"></th>
              </tr>
            </thead>
            <tbody>
              {proxies.map((p) => (
                <ProxyRow key={p.id} proxy={p} chips={chips} onRecarregar={onRecarregar} />
              ))}
            </tbody>
          </table>
        </Card>
      )}
    </div>
  );
}

// ---------- Operação (ainda mockada — combinado deixar pra depois) ----------

function UploadImagem({ imagemUrl, setImagemUrl }) {
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState(null);

  const paraBase64 = (file) =>
    new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result.split(",")[1]); // remove o prefixo data:...;base64,
      reader.onerror = reject;
      reader.readAsDataURL(file);
    });

  const enviar = async (file) => {
    if (!file) return;
    setEnviando(true);
    setErro(null);
    try {
      const contentBase64 = await paraBase64(file);
      const { data, error } = await supabase.functions.invoke("zap-github-upload", {
        body: { filename: file.name, contentBase64 },
      });
      if (error || data?.error) throw new Error(data?.error ?? error.message);
      setImagemUrl(data.url);
    } catch (e) {
      setErro(e.message ?? String(e));
    } finally {
      setEnviando(false);
    }
  };

  if (imagemUrl) {
    return (
      <div className="flex items-center gap-3 mb-4">
        <img src={imagemUrl} alt="preview" className="rounded-[4px]" style={{ width: 64, height: 64, objectFit: "cover", border: `1px solid ${C.line}` }} />
        <button onClick={() => setImagemUrl("")} className="text-[12px]" style={{ color: C.sub }}>remover imagem</button>
      </div>
    );
  }

  return (
    <div className="mb-4">
      <label className="flex flex-col items-center justify-center gap-1.5 py-5 rounded-[4px] cursor-pointer" style={{ border: `1px dashed ${C.line}` }}>
        <Upload size={16} style={{ color: C.sub }} />
        <span className="text-[12px] zap-body" style={{ color: C.sub }}>{enviando ? "enviando..." : "clique pra escolher uma imagem"}</span>
        <input type="file" accept="image/*" className="hidden" disabled={enviando} onChange={(e) => enviar(e.target.files?.[0])} />
      </label>
      {erro && <div className="text-[11px] mt-1.5" style={{ color: C.banido }}>{erro}</div>}
    </div>
  );
}

async function subirArquivoImagem(file) {
  const contentBase64 = await new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result.split(",")[1]);
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
  const { data, error } = await supabase.functions.invoke("zap-github-upload", { body: { filename: file.name, contentBase64 } });
  if (error || data?.error) throw new Error(data?.error ?? error.message);
  return data.url;
}

// Imagens do anúncio: 1, 2, 3... (a 1 fica em execucoes.imagem_url, as outras em zap_disparo_imagens).
function ImagemDoAnuncio({ exec, onSalvou }) {
  const [extras, setExtras] = useState([]);
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState(null);

  const carregarExtras = async () => {
    const { data } = await supabase.from("zap_disparo_imagens").select("id, url").eq("execucao_id", exec.id).order("id");
    setExtras(data ?? []);
  };
  useEffect(() => { carregarExtras(); }, [exec.id]);

  const tocar = () => supabase.from("zap_disparo_execucoes").update({ atualizado_em: new Date().toISOString() }).eq("id", exec.id);
  const fim = async () => { await carregarExtras(); await tocar(); onSalvou(); };

  const lista = [
    ...(exec.imagem_url ? [{ tipo: "main", url: exec.imagem_url }] : []),
    ...extras.map((x) => ({ tipo: "extra", id: x.id, url: x.url })),
  ];

  const executar = async (fn) => {
    setOcupado(true); setErro(null);
    try { await fn(); } catch (e) { setErro(e.message ?? String(e)); }
    setOcupado(false);
  };

  const adicionar = (file) => executar(async () => {
    if (!file) return;
    const url = await subirArquivoImagem(file);
    if (!exec.imagem_url) await supabase.from("zap_disparo_execucoes").update({ imagem_url: url }).eq("id", exec.id);
    else await supabase.from("zap_disparo_imagens").insert({ execucao_id: exec.id, url });
    await fim();
  });

  const trocar = (item, file) => executar(async () => {
    if (!file) return;
    const url = await subirArquivoImagem(file);
    if (item.tipo === "main") {
      await supabase.from("zap_disparo_execucoes").update({ imagem_url: url }).eq("id", exec.id);
    } else {
      await supabase.from("zap_disparo_imagens").update({ url }).eq("id", item.id);
      await supabase.from("zap_disparo_variantes").update({ imagem_url: url }).eq("execucao_id", exec.id).eq("imagem_url", item.url);
    }
    await fim();
  });

  const excluir = (item, n) => executar(async () => {
    if (!window.confirm(`Excluir a imagem ${n}? As versões que usavam ela passam a usar a imagem 1${lista.length === 1 ? " (ou só texto, já que não sobra nenhuma)" : ""}.`)) return;
    if (item.tipo === "extra") {
      await supabase.from("zap_disparo_variantes").update({ imagem_url: null }).eq("execucao_id", exec.id).eq("imagem_url", item.url);
      await supabase.from("zap_disparo_imagens").delete().eq("id", item.id);
    } else if (extras.length > 0) {
      // a próxima imagem vira a 1
      const prox = extras[0];
      await supabase.from("zap_disparo_variantes").update({ imagem_url: null }).eq("execucao_id", exec.id).eq("imagem_url", prox.url);
      await supabase.from("zap_disparo_execucoes").update({ imagem_url: prox.url }).eq("id", exec.id);
      await supabase.from("zap_disparo_imagens").delete().eq("id", prox.id);
    } else {
      await supabase.from("zap_disparo_execucoes").update({ imagem_url: null }).eq("id", exec.id);
    }
    await fim();
  });

  const mini = { width: 52, height: 52, objectFit: "cover", border: `1px solid ${C.line}` };

  if (lista.length === 0) {
    return (
      <div className="mb-2">
        <UploadImagem imagemUrl="" setImagemUrl={async (u) => { if (!u) return; await supabase.from("zap_disparo_execucoes").update({ imagem_url: u }).eq("id", exec.id); await fim(); }} />
      </div>
    );
  }

  return (
    <div className="mb-2">
      <div className="flex items-start gap-3 flex-wrap">
        {lista.map((item, i) => (
          <div key={item.id ?? "main"} className="flex flex-col items-center gap-1">
            <div className="relative">
              <img src={item.url} alt={`imagem ${i + 1}`} className="rounded-[4px]" style={{ ...mini, opacity: ocupado ? 0.5 : 1 }} />
              <button
                onClick={() => excluir(item, i + 1)}
                disabled={ocupado}
                title="Excluir essa imagem"
                className="absolute -top-1.5 -right-1.5 w-4 h-4 rounded-full flex items-center justify-center text-[10px] leading-none"
                style={{ background: C.panel, border: `1px solid ${C.line}`, color: C.banido }}
              >×</button>
            </div>
            <span className="text-[10px] zap-mono" style={{ color: C.sub }}>{i + 1}</span>
            <label className="text-[10px] zap-mono cursor-pointer" style={{ color: C.ativo }}>
              trocar
              <input type="file" accept="image/*" className="hidden" disabled={ocupado} onChange={(e) => { trocar(item, e.target.files?.[0]); e.target.value = ""; }} />
            </label>
          </div>
        ))}
        <label className="text-[11px] zap-mono px-3 py-4 rounded-[4px] cursor-pointer" style={{ border: `1px dashed ${C.line}`, color: C.ativo }}>
          {ocupado ? "enviando…" : "+ imagem"}
          <input type="file" accept="image/*" className="hidden" disabled={ocupado} onChange={(e) => { adicionar(e.target.files?.[0]); e.target.value = ""; }} />
        </label>
      </div>
      {erro && <div className="text-[11px] mt-1.5" style={{ color: C.banido }}>{erro}</div>}
    </div>
  );
}

function TesteGrupoButton({ execucaoId }) {
  const [estado, setEstado] = useState(null); // null | "enviando" | texto
  const testar = async () => {
    setEstado("enviando");
    const { data, error } = await supabase.functions.invoke("zap-disparo-teste", { body: { execucao_id: execucaoId } });
    if (error || data?.error) setEstado(`erro: ${data?.error ?? error.message}`);
    else setEstado(`${data.enviados}/${data.total} enviadas por ${data.chip}${data.falhas?.length ? " · falhas: " + data.falhas.join(",") : ""}`);
    setTimeout(() => setEstado(null), 12000);
  };
  return (
    <span className="inline-flex items-center gap-2">
      <button
        onClick={testar}
        disabled={estado === "enviando"}
        title="Envia todas as versões do anúncio pro grupo 'TikTok teste' (não conta no disparo)"
        className="px-2.5 py-1.5 text-[11px] rounded-[4px] zap-body"
        style={{ border: `1px solid ${C.line}`, color: C.sub, opacity: estado === "enviando" ? 0.5 : 1 }}
      >
        {estado === "enviando" ? "enviando…" : "testar no grupo"}
      </button>
      {estado && estado !== "enviando" && <span className="text-[10px] zap-mono" style={{ color: C.sub }}>{estado}</span>}
    </span>
  );
}

function OperacaoTab({ nichos }) {
  const [execucoes, setExecucoes] = useState([]);
  const [loading, setLoading] = useState(true);
  const [criando, setCriando] = useState(false);
  const [nichoId, setNichoId] = useState(nichos[0]?.id ?? null);
  const [titulo, setTitulo] = useState("");
  const [abertos, setAbertos] = useState({}); // execucao_id -> versões visíveis
  const [variantes, setVariantes] = useState([""]);
  const [imagemUrl, setImagemUrl] = useState("");
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState(null);
  const [distribuicoes, setDistribuicoes] = useState({});

  const carregar = async (silencioso = false) => {
    if (!silencioso) setLoading(true);
    const { data } = await supabase
      .from("zap_disparo_execucoes")
      .select("*, zap_nichos(nome)")
      .neq("status", "concluido")
      .order("iniciado_em", { ascending: false });
    setExecucoes(data ?? []);
    if (!silencioso) setLoading(false);

    // busca a distribuição de envios por variante, pra cada execução
    const dist = {};
    for (const exec of data ?? []) {
      const { data: linhas } = await supabase
        .from("zap_disparo_log")
        .select("variante_id, zap_disparo_variantes(texto)")
        .eq("execucao_id", exec.id)
        .eq("status", "enviado")
        .not("variante_id", "is", null);
      const contagem = {};
      (linhas ?? []).forEach((l) => {
        const chave = l.zap_disparo_variantes?.texto?.slice(0, 24) ?? `#${l.variante_id}`;
        contagem[chave] = (contagem[chave] ?? 0) + 1;
      });
      dist[exec.id] = contagem;
    }
    setDistribuicoes(dist);
  };

  useEffect(() => { carregar(); }, []);

  // atualiza sozinho a cada 30s, só com a aba visível
  useEffect(() => {
    const t = setInterval(() => {
      if (document.visibilityState === "visible") carregar(true);
    }, 30000);
    return () => clearInterval(t);
  }, []);

  const atualizarVariante = (i, valor) => {
    setVariantes((v) => v.map((x, idx) => (idx === i ? valor : x)));
  };
  const adicionarVariante = () => setVariantes((v) => [...v, ""]);
  const removerVariante = (i) => setVariantes((v) => v.filter((_, idx) => idx !== i));

  const iniciar = async () => {
    const textos = variantes.map((v) => v.trim()).filter(Boolean);
    if (!nichoId || textos.length === 0 || !titulo.trim()) return;
    setSalvando(true);
    setErro(null);
    const { data: exec, error } = await supabase.from("zap_disparo_execucoes").insert({
      titulo: titulo.trim(),
      nicho_id: nichoId,
      mensagem: textos[0],
      imagem_url: imagemUrl.trim() || null,
      status: "em_andamento",
      pausado: false,
    }).select().single();
    if (error) {
      setSalvando(false);
      setErro(error.message);
      return;
    }
    const { error: e2 } = await supabase.from("zap_disparo_variantes").insert(
      textos.map((texto) => ({ execucao_id: exec.id, texto }))
    );
    setSalvando(false);
    if (e2) { setErro(e2.message); return; }
    setTitulo("");
    setVariantes([""]);
    setImagemUrl("");
    setCriando(false);
    carregar();
  };

  const alternarPausa = async (exec) => {
    await supabase.from("zap_disparo_execucoes").update({ pausado: !exec.pausado }).eq("id", exec.id);
    carregar();
  };

  const encerrar = async (exec) => {
    await supabase.from("zap_disparo_execucoes").update({ status: "concluido" }).eq("id", exec.id);
    carregar();
  };

  const [regrasAbertas, setRegrasAbertas] = useState(false);

  return (
    <div className="max-w-[680px]">
      <div className="flex items-center justify-between mb-6">
        <Header title="Operação" sub="Disparo contínuo por nicho — pode ter mais de um anúncio rodando ao mesmo tempo, mesmo no mesmo nicho." />
        <div className="flex items-center gap-2 shrink-0">
          <button onClick={() => setRegrasAbertas(true)} className="px-3 py-2 text-[12px] rounded-[4px] zap-body transition-colors" style={{ border: `1px solid ${C.line}`, color: C.sub }}>
            Regras
          </button>
          <button onClick={() => setCriando((c) => !c)} disabled={nichos.length === 0} className="px-3 py-2 text-[12px] rounded-[4px] zap-body transition-colors" style={{ border: `1px solid ${C.line}`, color: C.sub, opacity: nichos.length === 0 ? 0.4 : 1 }}>
            + Novo anúncio
          </button>
        </div>
      </div>

      {regrasAbertas && (
        <div className="fixed inset-0 z-50 flex items-center justify-center px-4" style={{ background: "rgba(0,0,0,0.6)" }} onClick={() => setRegrasAbertas(false)}>
          <div onClick={(e) => e.stopPropagation()} className="w-full max-w-[520px] rounded-[6px] p-5" style={{ background: C.panel, border: `1px solid ${C.line}`, maxHeight: "85vh", overflowY: "auto" }}>
            <div className="flex items-center justify-between mb-3">
              <div className="text-[10px] zap-mono uppercase tracking-wide" style={{ color: C.sub }}>Regras de segurança do disparo</div>
              <button onClick={() => setRegrasAbertas(false)} className="text-[12px]" style={{ color: C.sub }}>fechar</button>
            </div>
            <ul className="text-[12px] zap-body flex flex-col gap-2" style={{ color: C.sub }}>
              <li>• Delay de <span style={{ color: C.text }}>20 a 40 segundos</span> entre uma mensagem e outra, sempre variando (nunca fixo)</li>
              <li>• Lote de <span style={{ color: C.text }}>10 a 15 mensagens</span>, depois <span style={{ color: C.text }}>pausa de 3 a 5 minutos</span> antes de continuar</li>
              <li>• Cada anúncio tem várias versões, e o sistema <span style={{ color: C.text }}>sorteia uma a cada envio</span>. O farol ao lado de cada versão pausa só ela (apagado = não é enviada, o texto fica guardado). Sempre fica pelo menos 1 versão ativa</li>
              <li>• Cada envio é único: sua versão de texto + emoji/pontuação variados + caractere invisível — nunca duas mensagens idênticas</li>
              <li>• Cada anúncio pertence a <span style={{ color: C.text }}>1 nicho só</span>, mas você pode ter <span style={{ color: C.text }}>vários anúncios simultâneos</span> no mesmo nicho</li>
              <li>• Com vários anúncios no mesmo nicho, o número tem <span style={{ color: C.text }}>um ritmo só</span> (delay e pausas valem pro número inteiro) e <span style={{ color: C.text }}>alterna os anúncios</span>. Todo grupo recebe os dois; o segundo anúncio percorre a lista de trás pra frente pra não chegar junto com o primeiro no mesmo grupo</li>
              <li>• Terminou de mandar em todos os grupos do número? Espera <span style={{ color: C.text }}>de 3 a 5 horas (sorteado a cada ciclo)</span> e começa o próximo ciclo</li>
              <li>• Número <span style={{ color: C.text }}>finalizado</span> (completou o limite de grupos) continua disparando normalmente</li>
              <li>• Grupo <span style={{ color: C.text }}>aguardando aprovação</span> não recebe disparo. A cada <span style={{ color: C.text }}>3 dias</span> o sistema confere se o número já foi aprovado; se foi, o grupo entra no disparo</li>
              <li>• Grupo em que <span style={{ color: C.text }}>só administrador pode enviar</span>: pula nas 2 primeiras vezes; na <span style={{ color: C.text }}>3ª vez o número sai do grupo</span> e o grupo é marcado como inválido (não entra mais). Se o grupo abrir, a contagem zera</li>
              <li>• Mensagens de texto são enviadas <span style={{ color: C.text }}>sem prévia de link</span></li>
            </ul>

            <div className="text-[10px] zap-mono uppercase tracking-wide mt-5 mb-3" style={{ color: C.sub }}>Regras de entrada em grupos</div>
            <ul className="text-[12px] zap-body flex flex-col gap-2" style={{ color: C.sub }}>
              <li>• Intervalo de <span style={{ color: C.text }}>3 a 10 minutos</span> entre uma tentativa de entrada e outra, sempre variando. A cada 10 tentativas, o número descansa <span style={{ color: C.text }}>30 a 45 minutos</span></li>
              <li>• <span style={{ color: C.text }}>Rampa de entradas por dia</span>: 20 na 1ª semana, depois 30, 40 e 50 (+10 por semana, até o teto do número). O número depois da barra mostra o limite real do dia e pode ser editado a qualquer momento — a rampa recomeça a partir do valor que você colocar</li>
              <li>• O dia de entradas começa às <span style={{ color: C.text }}>06:00 (Brasília)</span> e conta pedidos aguardando aprovação também</li>
              <li>• Se o WhatsApp bloquear um número (rate-overlimit), ele para na hora e fica <span style={{ color: C.text }}>pausado por 2 dias</span>. Volta como <span style={{ color: C.text }}>ativo</span> (não aquecendo), na <span style={{ color: C.text }}>metade do ritmo</span> em que estava (mínimo de 10 por dia), e a rampa recomeça dali</li>
              <li>• Pedido de entrada <span style={{ color: C.text }}>sem aprovação há mais de 7 dias</span> sai do número na conferência de 3 em 3 dias e libera a vaga. O grupo <span style={{ color: C.text }}>não é banido</span>: outro número ainda pode tentar entrar nele</li>
              <li>• Número <span style={{ color: C.text }}>finalizado</span> que saiu de grupos (ex.: só admin) abre vaga e volta a entrar em grupos novos até completar o limite de novo</li>
              <li>• Grupo com limite de 1.024 membros, convite inválido ou fechado (só admin) não é tentado de novo</li>
            </ul>
          </div>
        </div>
      )}

      {criando && (
        <Card className="p-5 mb-4">
          <div className="text-[12px] zap-body mb-2" style={{ color: C.sub }}>Título do anúncio</div>
          <input
            value={titulo}
            onChange={(e) => setTitulo(e.target.value)}
            placeholder="ex: Kit 3.700 grupos EUA"
            className="w-full rounded-[4px] px-3 py-2 text-[13px] zap-body outline-none mb-4"
            style={{ background: "rgba(0,0,0,0.3)", border: `1px solid ${C.line}`, color: C.text }}
          />

          <div className="text-[12px] zap-body mb-2" style={{ color: C.sub }}>Nicho deste anúncio</div>
          <div className="flex gap-2 flex-wrap mb-4">
            {nichos.map((n) => (
              <button key={n.id} onClick={() => setNichoId(n.id)} className="px-3 py-1.5 rounded-[4px] text-[12px] zap-mono uppercase" style={{ border: `1px solid ${nichoId === n.id ? C.ativo : C.line}`, background: nichoId === n.id ? "rgba(53,196,138,0.1)" : "transparent", color: nichoId === n.id ? C.ativo : C.sub }}>
                {n.nome}
              </button>
            ))}
          </div>

          <div className="text-[12px] zap-body mb-2" style={{ color: C.sub }}>Versões da mensagem (sorteia uma a cada envio)</div>
          <div className="flex flex-col gap-2 mb-2">
            {variantes.map((v, i) => (
              <div key={i} className="flex items-start gap-2">
                <span className="text-[11px] zap-mono mt-2.5" style={{ color: C.sub }}>{i + 1}.</span>
                <textarea
                  value={v}
                  onChange={(e) => atualizarVariante(i, e.target.value)}
                  placeholder="Texto dessa versão..."
                  className="flex-1 h-16 rounded-[4px] px-3 py-2 text-[13px] zap-body outline-none resize-none"
                  style={{ background: "rgba(0,0,0,0.3)", border: `1px solid ${C.line}`, color: C.text }}
                />
                {variantes.length > 1 && (
                  <button onClick={() => removerVariante(i)} className="p-2 mt-1" style={{ color: C.sub }}>
                    <Trash2 size={13} />
                  </button>
                )}
              </div>
            ))}
          </div>
          <button onClick={adicionarVariante} className="flex items-center gap-1 text-[12px] mb-4" style={{ color: C.ativo }}>
            <Plus size={12} /> adicionar versão
          </button>

          <div className="text-[12px] zap-body mb-2" style={{ color: C.sub }}>Imagem (opcional)</div>
          <UploadImagem imagemUrl={imagemUrl} setImagemUrl={setImagemUrl} />

          <div className="flex items-center gap-2 mt-4">
            <button onClick={iniciar} disabled={salvando || !nichoId || !titulo.trim() || variantes.every((v) => !v.trim())} className="px-4 py-2 text-[13px] rounded-[4px] font-medium zap-body" style={{ background: C.ativo, color: "#06110B", opacity: salvando ? 0.6 : 1 }}>
              {salvando ? "iniciando..." : "Iniciar disparo contínuo"}
            </button>
            <button onClick={() => setCriando(false)} className="text-[12px]" style={{ color: C.sub }}>cancelar</button>
          </div>
          {erro && <div className="text-[11px] mt-2" style={{ color: C.banido }}>{erro}</div>}
        </Card>
      )}

      {loading ? (
        <Spinner />
      ) : execucoes.length === 0 ? (
        <EmptyState titulo="Nenhum anúncio rodando" sub="Clique em “+ Novo anúncio” pra começar um disparo contínuo." />
      ) : (
        <div className="flex flex-col gap-3">
          {execucoes.map((exec) => (
            <Card key={exec.id} className="p-4">
              <div className="flex items-center justify-between mb-2">
                <div className="flex items-center gap-2">
                  <Led color={exec.pausado ? C.pausado : C.ativo} live={!exec.pausado} />
                  <span className="text-[13px] zap-mono uppercase" style={{ color: C.text }}>{exec.zap_nichos?.nome}</span>
                  {exec.imagem_url && <span className="text-[10px] zap-mono px-1.5 py-[2px] rounded-[3px]" style={{ background: "rgba(255,255,255,0.06)", color: C.sub }}>📷 com imagem</span>}
                </div>
                <div className="flex items-center gap-2">
                  <button onClick={() => alternarPausa(exec)} className="px-2.5 py-1.5 text-[11px] rounded-[4px] zap-body" style={{ border: `1px solid ${C.line}`, color: C.sub }}>
                    {exec.pausado ? "retomar" : "pausar"}
                  </button>
                  <TesteGrupoButton execucaoId={exec.id} />
                  <button onClick={() => encerrar(exec)} className="px-2.5 py-1.5 text-[11px] rounded-[4px] zap-body" style={{ border: `1px solid ${C.banido}55`, color: C.banido }}>
                    encerrar
                  </button>
                </div>
              </div>
              <div className="text-[14px] zap-body font-medium mb-1" style={{ color: C.text }}>
                {exec.titulo || (exec.mensagem.length > 40 ? exec.mensagem.slice(0, 40) + "…" : exec.mensagem)}
              </div>
              <button
                onClick={() => setAbertos((a) => ({ ...a, [exec.id]: !a[exec.id] }))}
                className="text-[11px] zap-mono mb-2"
                style={{ color: C.ativo }}
              >
                {abertos[exec.id] ? "ocultar versões" : "ver versões"}
              </button>
              <ImagemDoAnuncio exec={exec} onSalvou={carregar} />
              {abertos[exec.id] && <VersoesAnuncio execucaoId={exec.id} temImagem={!!exec.imagem_url} imagemPrincipal={exec.imagem_url} chave={exec.atualizado_em} onSalvou={carregar} />}
              <div className="flex items-center gap-4 text-[11px] zap-mono mb-2" style={{ color: C.sub }}>
                <span>enviados <span style={{ color: C.text }}>{exec.total_enviados ?? 0}</span></span>
                <span>erros <span style={{ color: C.text }}>{exec.total_erros ?? 0}</span></span>
              </div>
              {distribuicoes[exec.id] && Object.keys(distribuicoes[exec.id]).length > 1 && (
                <div className="flex flex-wrap gap-x-3 gap-y-1 text-[10px] zap-mono pt-2 mb-2" style={{ borderTop: `1px solid ${C.line}`, color: C.sub }}>
                  {Object.entries(distribuicoes[exec.id]).map(([texto, count]) => (
                    <span key={texto}>"{texto}..." <span style={{ color: C.text }}>{count}</span></span>
                  ))}
                </div>
              )}
              <DetalhesPorNumero execucaoId={exec.id} nichoId={exec.nicho_id} categoria={exec.categoria ?? null} />
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}

function VersoesAnuncio({ execucaoId, temImagem, imagemPrincipal, chave, onSalvou }) {
  const [versoes, setVersoes] = useState(null);
  const [extras, setExtras] = useState([]);
  const [editados, setEditados] = useState({}); // variante_id -> texto novo
  const [novas, setNovas] = useState([]); // textos de versões ainda não salvas
  const [ocupado, setOcupado] = useState(null);
  const [erro, setErro] = useState(null);

  const recarregar = async () => {
    const { data } = await supabase
      .from("zap_disparo_variantes")
      .select("id, texto, com_imagem, imagem_url, ativo")
      .eq("execucao_id", execucaoId)
      .order("id");
    setVersoes(data ?? []);
    const { data: ex } = await supabase.from("zap_disparo_imagens").select("id, url").eq("execucao_id", execucaoId).order("id");
    setExtras(ex ?? []);
  };

  useEffect(() => { recarregar(); }, [execucaoId, chave, imagemPrincipal]);

  const salvar = async (v) => {
    const novo = (editados[v.id] ?? "").trim();
    if (!novo) return;
    setOcupado(`v${v.id}`);
    setErro(null);
    const { error } = await supabase.from("zap_disparo_variantes").update({ texto: novo }).eq("id", v.id);
    setOcupado(null);
    if (error) { setErro(error.message); return; }
    setEditados((e) => { const { [v.id]: _, ...resto } = e; return resto; });
    await recarregar();
    onSalvou();
  };

  const apagar = async (v) => {
    if (versoes.length <= 1) return;
    if (!window.confirm("Apagar essa versão?")) return;
    setOcupado(`v${v.id}`);
    setErro(null);
    const { error } = await supabase.from("zap_disparo_variantes").delete().eq("id", v.id);
    setOcupado(null);
    if (error) { setErro(error.message); return; }
    setEditados((e) => { const { [v.id]: _, ...resto } = e; return resto; });
    await recarregar();
    onSalvou();
  };

  // farol da versão: verde = entra no sorteio do disparo; apagado = pausada (o texto fica guardado)
  const alternarAtiva = async (v) => {
    const ativas = versoes.filter((x) => x.ativo !== false).length;
    if (v.ativo !== false && ativas <= 1) {
      setErro("Precisa ficar pelo menos 1 versão ativa. Pra parar o anúncio todo, use o botão pausar do anúncio.");
      return;
    }
    setOcupado(`v${v.id}`);
    setErro(null);
    const { error } = await supabase.from("zap_disparo_variantes").update({ ativo: v.ativo === false }).eq("id", v.id);
    setOcupado(null);
    if (error) { setErro(error.message); return; }
    await recarregar();
    onSalvou();
  };

  const adicionar = async (i) => {
    const texto = (novas[i] ?? "").trim();
    if (!texto) return;
    setOcupado(`n${i}`);
    setErro(null);
    const { error } = await supabase.from("zap_disparo_variantes").insert({ execucao_id: execucaoId, texto });
    setOcupado(null);
    if (error) { setErro(error.message); return; }
    setNovas((n) => n.filter((_, idx) => idx !== i));
    await recarregar();
    onSalvou();
  };

  if (versoes === null) return <div className="mb-2"><Spinner /></div>;

  const estiloCampo = (destaque) => ({
    background: "rgba(0,0,0,0.3)",
    border: `1px solid ${destaque ? C.ativo : C.line}`,
    color: C.text,
  });

  return (
    <div className="flex flex-col gap-2 mb-3">
      {versoes.length === 0 && (
        <div className="text-[11px] zap-body" style={{ color: C.sub }}>Nenhuma versão cadastrada.</div>
      )}
      {versoes.map((v, i) => {
        const mudou = editados[v.id] !== undefined && editados[v.id] !== v.texto;
        const ultima = versoes.length <= 1;
        return (
          <div key={v.id} className="flex items-start gap-2">
            <span className="text-[11px] zap-mono mt-2.5" style={{ color: C.sub }}>{i + 1}.</span>
            <button
              onClick={() => alternarAtiva(v)}
              disabled={ocupado === `v${v.id}`}
              title={v.ativo === false ? "versão pausada (não é enviada) — clique pra ativar" : "versão ativa — clique pra pausar só ela"}
              className="p-1.5 mt-2"
            >
              <Led color={v.ativo === false ? C.pausado : C.ativo} live={v.ativo !== false} />
            </button>
            <textarea
              value={editados[v.id] ?? v.texto}
              onChange={(e) => setEditados((ed) => ({ ...ed, [v.id]: e.target.value }))}
              className="flex-1 h-20 rounded-[4px] px-3 py-2 text-[12px] zap-body outline-none resize-none"
              style={{ ...estiloCampo(mudou), opacity: v.ativo === false ? 0.5 : 1 }}
            />
            {temImagem && (
              <select
                title="Qual imagem essa versão leva (ou só texto)"
                value={v.com_imagem === false ? "txt" : (v.imagem_url && extras.some((x) => x.url === v.imagem_url) ? v.imagem_url : "")}
                onChange={async (e) => {
                  const val = e.target.value;
                  const upd = val === "txt" ? { com_imagem: false } : { com_imagem: true, imagem_url: val || null };
                  await supabase.from("zap_disparo_variantes").update(upd).eq("id", v.id);
                  await recarregar();
                }}
                className="px-1.5 py-1.5 mt-1 text-[11px] rounded-[4px] zap-mono outline-none"
                style={{ background: "rgba(0,0,0,0.3)", border: `1px solid ${v.com_imagem === false ? C.line : C.ativo}`, color: v.com_imagem === false ? C.sub : C.ativo }}
              >
                <option value="txt">só texto</option>
                <option value="">📷 imagem 1</option>
                {extras.map((x, k) => <option key={x.id} value={x.url}>📷 imagem {k + 2}</option>)}
              </select>
            )}
            {mudou && (
              <button
                onClick={() => salvar(v)}
                disabled={ocupado === `v${v.id}` || !editados[v.id].trim()}
                className="px-2.5 py-1.5 mt-1 text-[11px] rounded-[4px] zap-body"
                style={{ background: C.ativo, color: "#06110B", opacity: ocupado === `v${v.id}` ? 0.6 : 1 }}
              >
                {ocupado === `v${v.id}` ? "salvando..." : "salvar"}
              </button>
            )}
            <button
              onClick={() => apagar(v)}
              disabled={ultima || ocupado === `v${v.id}`}
              title={ultima ? "o anúncio precisa de pelo menos 1 versão" : "apagar essa versão"}
              className="p-2 mt-1"
              style={{ color: C.sub, opacity: ultima ? 0.3 : 1 }}
            >
              <Trash2 size={13} />
            </button>
          </div>
        );
      })}

      {novas.map((texto, i) => (
        <div key={`nova-${i}`} className="flex items-start gap-2">
          <span className="text-[11px] zap-mono mt-2.5" style={{ color: C.ativo }}>+</span>
          <textarea
            value={texto}
            onChange={(e) => setNovas((n) => n.map((x, idx) => (idx === i ? e.target.value : x)))}
            placeholder="Texto da nova versão..."
            className="flex-1 h-20 rounded-[4px] px-3 py-2 text-[12px] zap-body outline-none resize-none"
            style={estiloCampo(true)}
          />
          <button
            onClick={() => adicionar(i)}
            disabled={ocupado === `n${i}` || !texto.trim()}
            className="px-2.5 py-1.5 mt-1 text-[11px] rounded-[4px] zap-body"
            style={{ background: C.ativo, color: "#06110B", opacity: ocupado === `n${i}` || !texto.trim() ? 0.5 : 1 }}
          >
            {ocupado === `n${i}` ? "salvando..." : "adicionar"}
          </button>
          <button
            onClick={() => setNovas((n) => n.filter((_, idx) => idx !== i))}
            className="p-2 mt-1 text-[11px]"
            style={{ color: C.sub }}
            title="cancelar"
          >
            ✕
          </button>
        </div>
      ))}

      <button onClick={() => setNovas((n) => [...n, ""])} className="flex items-center gap-1 text-[12px] self-start" style={{ color: C.ativo }}>
        <Plus size={12} /> adicionar versão
      </button>
      {erro && <div className="text-[11px]" style={{ color: C.banido }}>{erro}</div>}
    </div>
  );
}

function situacaoNumeroDisparo(estadoDoAnuncio, numero, conexao) {
  // o ritmo (espera entre mensagens e pausa de lote) é do NÚMERO, não do anúncio
  const estado = estadoDoAnuncio ? { ...estadoDoAnuncio, proxima_acao: numero?.disparo_proxima_acao ?? null, mensagens_no_lote: numero?.disparo_msgs_lote ?? 0 } : estadoDoAnuncio;
  if (!estado) return { label: "ainda não iniciou", cor: C.sub };
  if (estado.pausado) return { label: "pausado (não envia)", cor: C.pausado };
  // número desconectado não envia (o disparo pula o número até reconectar)
  if (conexao && conexao !== "open" && conexao !== "erro") return { label: "desconectado — não está enviando", cor: C.banido };
  if (estado.ciclo_completo) {
    const hora = estado.reinicia_em
      ? new Date(estado.reinicia_em).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo" })
      : null;
    return { label: hora ? `terminou o ciclo ${estado.ciclo ?? 1} — próximo às ${hora}` : `terminou o ciclo ${estado.ciclo ?? 1}`, cor: C.aquecendo };
  }
  if (!estado.proxima_acao) return { label: "pronto pra próxima mensagem", cor: C.ativo };
  const faltaMs = new Date(estado.proxima_acao).getTime() - Date.now();
  if (faltaMs <= 0) return { label: "pronto pra próxima mensagem", cor: C.ativo };
  const faltaMin = Math.ceil(faltaMs / 60000);
  if (estado.mensagens_no_lote === 0) return { label: `em pausa entre lotes — volta em ${faltaMin}min`, cor: C.pausado };
  return { label: `próxima msg em ${faltaMin}min`, cor: C.aquecendo };
}

function HistoricoNumero({ execucaoId, numeroId, onFechar }) {
  const [linhas, setLinhas] = useState(null);

  useEffect(() => {
    supabase
      .from("zap_disparo_log")
      .select("id, grupo_id, status, enviado_em, created_at")
      .eq("execucao_id", execucaoId)
      .eq("numero_id", numeroId)
      .neq("status", "pulado")
      .order("created_at", { ascending: false })
      .limit(10)
      .then(async ({ data }) => {
        const rows = data ?? [];
        const ids = [...new Set(rows.map((r) => r.grupo_id))];
        let nomes = {};
        if (ids.length) {
          const { data: gs } = await supabase.from("zap_grupos").select("id, nome").in("id", ids);
          nomes = Object.fromEntries((gs ?? []).map((g) => [g.id, g.nome]));
        }
        setLinhas(rows.map((r) => ({ ...r, grupo_nome: nomes[r.grupo_id] })));
      });
  }, [execucaoId, numeroId]);

  return (
    <div className="px-3 py-2 rounded-[4px] mt-1.5" style={{ background: "rgba(0,0,0,0.25)" }}>
      <div className="flex items-center justify-between mb-1.5">
        <span className="text-[10px] zap-mono uppercase" style={{ color: C.sub }}>últimos envios</span>
        <button onClick={onFechar} className="text-[10px]" style={{ color: C.sub }}>fechar</button>
      </div>
      {linhas === null ? (
        <span className="text-[11px] zap-body" style={{ color: C.sub }}>carregando...</span>
      ) : linhas.length === 0 ? (
        <span className="text-[11px] zap-body" style={{ color: C.sub }}>nenhum envio ainda</span>
      ) : (
        <div className="flex flex-col gap-1">
          {linhas.map((l) => (
            <div key={l.id} className="flex items-center justify-between text-[11px] zap-mono">
              <span className="truncate" style={{ color: l.status === "enviado" ? C.ativo : C.banido }}>{l.grupo_nome || `grupo #${l.grupo_id}`} · {l.status}</span>
              <span style={{ color: C.sub }}>{tempoRelativo(l.created_at)}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function DetalhesPorNumero({ execucaoId, nichoId, categoria = null }) {
  const [linhas, setLinhas] = useState(null);
  const [historicoAberto, setHistoricoAberto] = useState(null);
  const [conexoes, setConexoes] = useState({}); // instancia -> 'open' | outro estado | 'erro'

  const carregar = async () => {
    const { data: numeros } = await supabase
      .from("zap_numeros")
      .select("id, instancia, status, disparo_proxima_acao, disparo_msgs_lote")
      .eq("nicho_id", nichoId)
      .or("status.eq.ativo,status.eq.cheio,and(status.eq.pausado,envia_pausado.eq.true)")
      // fluxo por categoria: o anúncio só mostra os números do mesmo fluxo (sem categoria = números sem filtro)
      .filter("filtro_categoria", categoria ? "eq" : "is", categoria ?? null);

    const { data: estados } = await supabase
      .from("zap_disparo_estado")
      .select("*")
      .eq("execucao_id", execucaoId);

    const porNumero = {};
    (estados ?? []).forEach((e) => { porNumero[e.numero_id] = e; });

    const combinado = await Promise.all(
      (numeros ?? []).map(async (n) => {
        const { count } = await supabase
          .from("zap_disparo_log")
          .select("id", { count: "exact", head: true })
          .eq("execucao_id", execucaoId)
          .eq("numero_id", n.id)
          .eq("ciclo", porNumero[n.id]?.ciclo ?? 1)
          .eq("status", "enviado");
        const { count: erros } = await supabase
          .from("zap_disparo_log")
          .select("id", { count: "exact", head: true })
          .eq("execucao_id", execucaoId)
          .eq("numero_id", n.id)
          .eq("ciclo", porNumero[n.id]?.ciclo ?? 1)
          .eq("status", "erro");
        const { data: ent } = await supabase
          .from("zap_entradas")
          .select("status, zap_grupos(fechado)")
          .eq("numero_id", n.id)
          .in("status", ["entrou", "aguardando_aprovacao"])
          .limit(5000);
        const total = (ent ?? []).length;
        const pendentes = (ent ?? []).filter((x) => x.status === "aguardando_aprovacao").length;
        const fechados = (ent ?? []).filter((x) => x.status === "entrou" && x.zap_grupos?.fechado).length;
        return { numero: n, estado: porNumero[n.id], enviados: count ?? 0, total, erros: erros ?? 0, pendentes, fechados };
      })
    );
    setLinhas(combinado);
  };

  const alternarPausa = async (numeroId, estado) => {
    const novo = !(estado?.pausado ?? false);
    if (estado) {
      await supabase.from("zap_disparo_estado").update({ pausado: novo }).eq("id", estado.id);
    } else {
      await supabase.from("zap_disparo_estado").insert({ execucao_id: execucaoId, numero_id: numeroId, tamanho_lote: 10, pausado: novo });
    }
    carregar();
  };

  useEffect(() => {
    carregar();
    const intervalo = setInterval(carregar, 20000);
    return () => clearInterval(intervalo);
  }, [execucaoId, nichoId]);

  // conexão real de cada número (consulta ao WhatsApp, 1 vez por número a cada 2 min — não a cada atualização da tela)
  const nomesNumeros = (linhas ?? []).map((l) => l.numero.instancia).join("|");
  useEffect(() => {
    if (!nomesNumeros) return;
    let vivo = true;
    const checar = () => {
      nomesNumeros.split("|").forEach((nome) => {
        supabase.functions.invoke("zap-evolution", { body: { action: "status", instanceName: nome } }).then(({ data, error }) => {
          if (!vivo) return;
          setConexoes((c) => ({ ...c, [nome]: error || data?.error ? "erro" : data?.state ?? "erro" }));
        });
      });
    };
    checar();
    const t = setInterval(checar, 120000);
    return () => { vivo = false; clearInterval(t); };
  }, [nomesNumeros]);

  if (linhas === null) return <div className="text-[11px] zap-mono pt-2" style={{ color: C.sub, borderTop: `1px solid ${C.line}` }}>carregando por número...</div>;
  if (linhas.length === 0) return <div className="text-[11px] zap-body pt-2" style={{ color: C.sub, borderTop: `1px solid ${C.line}` }}>nenhum número ativo nesse nicho</div>;

  return (
    <div className="pt-2" style={{ borderTop: `1px solid ${C.line}` }}>
      {linhas.map(({ numero, estado, enviados, total, erros, pendentes, fechados }) => {
        const sit = situacaoNumeroDisparo(estado, numero, conexoes[numero.instancia]);
        const restante = Math.max(total - enviados - erros - pendentes - fechados, 0);
        return (
          <div key={numero.id}>
            <div className="flex items-center justify-between py-1">
              <div className="flex items-center gap-2">
                <Led color={sit.cor} live={sit.cor === C.ativo} />
                <span className="text-[12px] zap-mono" style={{ color: C.text }}>{numero.instancia}</span>
                <span className="text-[11px] zap-body" style={{ color: C.sub }}>{sit.label}</span>
              </div>
              <div className="flex items-center gap-2">
                <span className="relative group inline-flex items-center gap-3 cursor-default ml-4">
                  <span className="text-[11px] zap-mono" style={{ color: C.sub }}>{enviados}/{total} enviados</span>
                  {total - enviados > 0 && <span className="text-[11px] zap-mono" style={{ color: C.banido }}>{total - enviados}</span>}
                  <span className="hidden group-hover:block absolute right-0 top-full mt-1 z-20 w-64 p-3 rounded-[4px] text-[11px] zap-body" style={{ background: C.bg ?? "#0B0F0D", border: `1px solid ${C.line}`, color: C.text, boxShadow: "0 4px 16px rgba(0,0,0,0.5)" }}>
                    <div className="zap-mono mb-1.5" style={{ color: C.sub }}>{total} grupos neste chip (ciclo {estado?.ciclo ?? 1})</div>
                    <div className="flex justify-between"><span>Enviados</span><span className="zap-mono">{enviados}</span></div>
                    <div className="flex justify-between" style={{ color: erros ? C.banido : C.sub }}><span>Com erro no envio</span><span className="zap-mono">{erros}</span></div>
                    <div className="flex justify-between"><span>Aguardando aprovação</span><span className="zap-mono">{pendentes}</span></div>
                    <div className="flex justify-between"><span>Fechados (só admin manda)</span><span className="zap-mono">{fechados}</span></div>
                    {restante > 0 && <div className="flex justify-between"><span>Ainda a enviar</span><span className="zap-mono">{restante}</span></div>}
                    <div className="mt-2" style={{ color: C.sub }}>Pendentes e fechados não recebem envio: ela ainda não é membro, ou só admin pode mandar.</div>
                  </span>
                </span>
                <button onClick={() => alternarPausa(numero.id, estado)} className="text-[11px]" style={{ color: estado?.pausado ? C.ativo : C.pausado }}>
                  {estado?.pausado ? "retomar" : "pausar"}
                </button>
                <button onClick={() => setHistoricoAberto(historicoAberto === numero.id ? null : numero.id)} className="text-[11px]" style={{ color: C.ativo }}>
                  histórico
                </button>
              </div>
            </div>
            {historicoAberto === numero.id && (
              <HistoricoNumero execucaoId={execucaoId} numeroId={numero.id} onFechar={() => setHistoricoAberto(null)} />
            )}
          </div>
        );
      })}
    </div>
  );
}

// ---------- helpers ----------

function tempoRelativo(iso) {
  const diffMs = Date.now() - new Date(iso).getTime();
  const min = Math.floor(diffMs / 60000);
  if (min < 1) return "agora mesmo";
  if (min < 60) return `há ${min} min`;
  const h = Math.floor(min / 60);
  if (h < 24) return `há ${h}h`;
  return new Date(iso).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
}

function MensagensTab() {
  const [msgs, setMsgs] = useState([]);
  const [carregando, setCarregando] = useState(true);
  const [numero, setNumero] = useState("");
  const [aba, setAba] = useState("nova");

  const carregar = useCallback(async () => {
    const { data } = await supabase.from("zap_mensagens").select("*").order("recebida_em", { ascending: false }).limit(500);
    setMsgs(data ?? []);
    setCarregando(false);
  }, []);

  useEffect(() => {
    carregar();
    const t = setInterval(() => { if (document.visibilityState === "visible") carregar(); }, 10000);
    return () => clearInterval(t);
  }, [carregar]);

  const instancias = useMemo(() => [...new Set(msgs.map((m) => m.instancia))].sort(), [msgs]);
  const doNumero = numero ? msgs.filter((m) => m.instancia === numero) : msgs;
  const cont = (st) => doNumero.filter((m) => m.status === st).length;
  const lista = aba === "todas" ? doNumero : doNumero.filter((m) => m.status === aba);

  const marcar = async (m, status) => {
    setMsgs((arr) => arr.map((x) => (x.id === m.id ? { ...x, status, lida: status !== "nova" } : x)));
    await supabase.from("zap_mensagens").update({ status, lida: status !== "nova" }).eq("id", m.id);
  };
  const marcarTodasVistas = async () => {
    const ids = lista.filter((m) => m.status === "nova").map((m) => m.id);
    if (ids.length === 0) return;
    setMsgs((arr) => arr.map((x) => (ids.includes(x.id) ? { ...x, status: "vista", lida: true } : x)));
    await supabase.from("zap_mensagens").update({ status: "vista", lida: true }).in("id", ids);
  };

  const ABAS = [
    { id: "nova", label: "Novas" },
    { id: "vista", label: "Vistas" },
    { id: "respondida", label: "Respondidas" },
    { id: "todas", label: "Todas" },
  ];
  const btn = { border: `1px solid ${C.line}`, color: C.sub };

  return (
    <div>
      <div className="flex items-center justify-between mb-5 gap-3">
        <Header title="Mensagens recebidas" sub="Só conversas privadas · atualiza sozinho a cada 10s" />
        <select value={numero} onChange={(e) => setNumero(e.target.value)} className="px-2 py-2 text-[12px] rounded-[4px] zap-body shrink-0" style={{ background: C.panel, border: `1px solid ${C.line}`, color: C.text }}>
          <option value="">Todos os números</option>
          {instancias.map((i) => <option key={i} value={i}>{i}</option>)}
        </select>
      </div>

      <div className="flex items-center gap-2 mb-4">
        {ABAS.map((a) => {
          const ativa = aba === a.id;
          const n = a.id === "todas" ? doNumero.length : cont(a.id);
          return (
            <button key={a.id} onClick={() => setAba(a.id)} className="px-3 py-1.5 rounded-[4px] text-[12px] zap-mono uppercase" style={{ border: `1px solid ${ativa ? C.ativo : C.line}`, background: ativa ? "rgba(53,196,138,0.1)" : "transparent", color: ativa ? C.ativo : C.sub }}>
              {a.label} {n}
            </button>
          );
        })}
        {aba === "nova" && cont("nova") > 0 && (
          <button onClick={marcarTodasVistas} className="ml-auto px-3 py-1.5 rounded-[4px] text-[12px] zap-body" style={btn}>Marcar todas como vistas</button>
        )}
      </div>

      {carregando ? (
        <Spinner />
      ) : lista.length === 0 ? (
        <EmptyState titulo={aba === "nova" ? "Nenhuma mensagem nova" : "Nada por aqui"} sub="Quando alguém mandar mensagem no privado de um número, ela aparece aqui." />
      ) : (
        <Card className="max-w-[820px]">
          <div className="flex flex-col">
            {lista.map((m) => (
              <div key={m.id} className="px-4 py-3" style={{ borderBottom: `1px solid ${C.line}`, background: m.status === "nova" ? "rgba(53,196,138,0.05)" : "transparent" }}>
                <div className="flex items-center justify-between gap-3">
                  <div className="text-[13px]" style={{ color: C.text }}>
                    {m.status === "nova" && <span className="inline-block w-1.5 h-1.5 rounded-full mr-2" style={{ background: C.ativo }} />}
                    {m.nome || "Sem nome"} <span className="zap-mono text-[11px]" style={{ color: C.sub }}>+{m.telefone ?? "?"}</span>
                  </div>
                  <div className="zap-mono text-[10px] uppercase shrink-0" style={{ color: C.sub }}>{m.instancia} · {tempoRelativo(m.recebida_em)}</div>
                </div>
                <div className="text-[13px] mt-1 whitespace-pre-wrap break-words" style={{ color: m.texto ? C.text : C.sub }}>{m.texto || `[${m.tipo}]`}</div>
                <div className="flex items-center gap-2 mt-2">
                  {m.status !== "vista" && <button onClick={() => marcar(m, "vista")} className="px-2.5 py-1 text-[11px] rounded-[4px] zap-body" style={btn}>Visto</button>}
                  {m.status !== "respondida" && <button onClick={() => marcar(m, "respondida")} className="px-2.5 py-1 text-[11px] rounded-[4px] zap-body" style={btn}>Respondido</button>}
                  {m.status !== "nova" && <button onClick={() => marcar(m, "nova")} className="px-2.5 py-1 text-[11px] rounded-[4px] zap-body" style={btn}>Voltar p/ nova</button>}
                  {m.status !== "nova" && <span className="zap-mono text-[10px] uppercase" style={{ color: m.status === "respondida" ? C.ativo : C.sub }}>{m.status}</span>}
                </div>
              </div>
            ))}
          </div>
        </Card>
      )}
    </div>
  );
}

export default function App() {
  const [tab, setTab] = useState("chips");
  const { nichos, numeros, cobertura, fluxosCob, diarias, chips, proxies, loading, erro, recarregar } = useZapData();

  const Content = useMemo(() => {
    switch (tab) {
      case "importar":
        return <ImportarTab nichos={nichos} onDadosMudaram={recarregar} />;
      case "chips":
        return <ChipsTab chips={chips} proxies={proxies} loading={loading} onRecarregar={recarregar} />;
      case "proxies":
        return <ProxiesTab proxies={proxies} chips={chips} loading={loading} onRecarregar={recarregar} />;
      case "operacao":
        return <OperacaoTab nichos={nichos} />;
      case "mensagens":
        return <MensagensTab />;
      default:
        return <NumerosTab nichos={nichos} numeros={numeros} cobertura={cobertura} fluxosCob={fluxosCob} chips={chips} loading={loading} onRecarregar={recarregar} />;
    }
  }, [tab, nichos, numeros, cobertura, fluxosCob, diarias, chips, proxies, loading, recarregar]);

  return (
    <div className="min-h-screen w-full zap-body" style={{ background: C.bg, color: C.text }}>
      {FONTS}
      <div className="max-w-[1100px] mx-auto px-6 py-8">
        <CoverageStrip numeros={numeros} cobertura={cobertura} loading={loading} />
        {erro && <ErroAviso mensagem={`Erro ao carregar dados: ${erro}`} />}
        <div className="flex gap-8">
          <Nav tab={tab} setTab={setTab} />
          <div className="flex-1 min-w-0">{Content}</div>
        </div>
      </div>
    </div>
  );
}
