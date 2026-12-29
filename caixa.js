/* Portal do vendedor — aba Caixa: dinheiro em espécie que entrou no dia, para quem cuida do caixa conferir e aprovar.
   Os dados são os próprios lançamentos (coleção "lancamentos", campo dinheiro = true). Campos do caixa:
   caixaStatus: pendente | recebido | diferente · caixaPor, caixaUid, caixaEm, caixaValor, caixaObs · caixaHist (histórico de quem fez o quê).
   A foto grande fica em lancamentos/<código>-FOTO e só é lida quando a pessoa abre. Quem vê: o master (tudo) e quem tem "caixa" no cadastro (só o dinheiro do lugar dele). */
(() => {
  const $ = (s, r) => (r || document).querySelector(s);
  const esc = t => String(t == null ? "" : t).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const pad = n => String(n).padStart(2, "0");
  const brl = n => (Math.round((n || 0) * 100) / 100).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const num = s => { s = String(s || "").replace(/[^\d.,]/g, ""); if (!s) return NaN; if (/,\d{1,2}$/.test(s)) s = s.replace(/\./g, "").replace(",", "."); else if (!/^\d+\.\d{1,2}$/.test(s)) s = s.replace(/[.,]/g, ""); return parseFloat(s) };
  const MOEDAS = { BRL: ["Real", "R$"], ARS: ["Peso argentino", "AR$"], USD: ["Dólar", "US$"], EUR: ["Euro", "€"] };
  const sim = m => (MOEDAS[m] || MOEDAS.BRL)[1];
  const fsx = () => window.firebase && firebase.firestore();
  let simula = null; // "Ver como": mostra o caixa da pessoa, sem gravar nada
  const perfil = () => simula || (window.BRUSH && window.BRUSH.perfil) || {};
  const lugar = () => perfil().master || !["ushuaia", "calafate"].includes(perfil().caixa) ? "" : perfil().caixa;
  const meu = r => !lugar() || r.venda === lugar();
  const uid = () => { try { return firebase.auth().currentUser.uid } catch (e) { return "" } };
  const hora = iso => { const d = new Date(iso); return isNaN(d) ? "" : `${pad(d.getHours())}:${pad(d.getMinutes())}` };
  const nomeSetor = id => ((window.SETORES || []).find(x => x.id === id) || {}).nome || "Agências";
  const hojeIso = () => { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}` };
  const diaBr = iso => iso.split("-").reverse().join("/");
  let DIA = [], PEND = [], offDia = null, filtro = "todos", aberto = null, erro = {}, salvando = null, errLista = "";

  function init(sim) {
    simula = sim || null;
    const w = $("#ptCaixaWrap"); if (!w || w.dataset.ok) return; w.dataset.ok = "1";
    w.innerHTML = `<style>
      .cx-top{display:flex;flex-wrap:wrap;gap:10px;align-items:end;margin-bottom:14px}.cx-top label{display:grid;gap:4px;font-size:12px;color:var(--muted)}
      .cx-f{display:flex;gap:6px;flex-wrap:wrap}.cx-f button{font:inherit;font-size:13.5px;padding:8px 13px;border-radius:999px;border:1px solid var(--rule);background:var(--surface);color:var(--ink);cursor:pointer}.cx-f button[aria-pressed="true"]{background:var(--ink);color:var(--surface);border-color:var(--ink)}
      .cx-sum{display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:10px;margin-bottom:16px}.cx-m{border:1px solid var(--rule);border-radius:12px;padding:12px 14px;background:var(--surface)}.cx-m b{display:block;font-size:20px;font-variant-numeric:tabular-nums;margin:2px 0 6px}
      .cx-m small{display:flex;justify-content:space-between;gap:8px;font-size:12.5px;color:var(--muted)}.cx-m .ok{color:#237804}.cx-m .no{color:#cf1322;font-weight:600}
      .cx-c{display:grid;grid-template-columns:96px minmax(0,1fr) minmax(170px,auto);gap:14px;align-items:start;border:1px solid var(--rule);border-left:5px solid #d48806;border-radius:12px;padding:12px 14px;margin-bottom:10px;background:var(--surface)}
      .cx-c.recebido{border-left-color:#389e0d}.cx-c.diferente{border-left-color:#cf1322}
      .cx-ft{width:96px;height:96px;padding:0;border:0;border-radius:8px;overflow:hidden;background:var(--surface-2);cursor:zoom-in;display:grid;place-items:center;font-size:26px}.cx-ft img{width:100%;height:100%;object-fit:cover}
      .cx-v{font-size:21px;font-weight:700;font-variant-numeric:tabular-nums}.cx-d{font-size:13.5px;line-height:1.55;margin-top:2px}.cx-d span{color:var(--muted)}
      .cx-cod{font-family:ui-monospace,Menlo,monospace;font-weight:700}
      .cx-a{display:grid;gap:6px;justify-items:stretch}.cx-a button{font:inherit;font-size:14px;font-weight:600;padding:10px 14px;border-radius:9px;border:1px solid var(--rule);background:var(--surface);color:var(--ink);cursor:pointer}.cx-a button:disabled{opacity:.55;cursor:default}
      .cx-a .g{background:#389e0d;border-color:#389e0d;color:#fff}.cx-a .g:hover{background:#237804}.cx-a .r{color:#cf1322;border-color:#ffa39e}
      .cx-st{font-size:13px;line-height:1.45}.cx-st b{display:block;font-size:14px}.cx-st.recebido b{color:#237804}.cx-st.diferente b{color:#cf1322}
      .cx-dif{grid-column:1/-1;display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:10px;align-items:end;border-top:1px solid var(--rule);padding-top:12px}.cx-dif label{display:grid;gap:4px;font-size:12px;color:var(--muted)}
      .cx-err{grid-column:1/-1;color:#cf1322;font-size:13px;font-weight:600}
      .cx-und{background:none!important;border:0!important;padding:4px 0!important;font-weight:400!important;font-size:12.5px!important;color:var(--accent)!important;text-decoration:underline;text-align:left}
      .cx-h{font-size:15px;margin:18px 0 8px}
      .cx-zoom{position:fixed;inset:0;z-index:200;background:rgba(0,0,0,.86);display:grid;place-items:center;padding:16px;color:#fff;cursor:zoom-out}.cx-zoom img{max-width:100%;max-height:92vh;border-radius:8px}
      @media (max-width:700px){.cx-c{grid-template-columns:76px minmax(0,1fr)}.cx-ft{width:76px;height:76px}.cx-a{grid-column:1/-1}}
      @media (prefers-color-scheme:dark){:root:not([data-theme="light"]) .cx-m .ok,:root:not([data-theme="light"]) .cx-st.recebido b{color:#95de64}:root:not([data-theme="light"]) .cx-m .no,:root:not([data-theme="light"]) .cx-st.diferente b,:root:not([data-theme="light"]) .cx-a .r,:root:not([data-theme="light"]) .cx-err{color:#ff7875}}
    </style>
    <section class="pane"><div class="pane-h"><h2>Caixa${lugar() ? " " + (lugar() === "ushuaia" ? "Ushuaia" : "El Calafate") : ""}: dinheiro em espécie</h2><span class="count" id="cxInfo"></span></div>
      <div class="sec"><p class="hint">Todo pagamento em dinheiro lançado no portal aparece aqui. Conte o dinheiro, compare com a foto e aprove. O nome e a hora de quem aprovou ficam gravados.</p>
        <div class="cx-top"><label>Dia<input type="date" id="cxDia" class="pt-in"></label><div class="cx-f" id="cxF" role="group" aria-label="Filtro"><button type="button" data-k="todos">Todos</button><button type="button" data-k="pendente">Falta conferir</button><button type="button" data-k="recebido">Recebidos</button><button type="button" data-k="diferente">Com diferença</button></div></div>
        <div id="cxSum" class="cx-sum"></div><div id="cxList"></div><div id="cxOld"></div></div></section>`;
    const dia = $("#cxDia"); dia.value = hojeIso(); dia.addEventListener("change", () => { if (dia.value) ouveDia() });
    $("#cxF").addEventListener("click", e => { const b = e.target.closest("[data-k]"); if (b) { filtro = b.dataset.k; desenha() } });
    w.addEventListener("click", clique);
    // o que falta conferir, de qualquer dia (também alimenta a bolinha vermelha da aba)
    try { fsx().collection("lancamentos").where("caixaStatus", "==", "pendente").onSnapshot(s => { PEND = s.docs.map(d => Object.assign({ codigo: d.id }, d.data())).filter(meu); const b = $("#ptCaixaBadge"); if (b) { b.hidden = !PEND.length; b.textContent = PEND.length } desenha() }, e => { errLista = e.code || e.message || String(e); desenha() }) } catch (e) {}
    desenha();
    const nav = document.querySelector('.pt-sub [data-sub="caixa"]'); if (nav) nav.addEventListener("click", () => { if (!offDia) ouveDia() });
  }
  function ouveDia() {
    if (offDia) offDia(); DIA = []; aberto = null; errLista = ""; $("#cxList").innerHTML = `<p class="hint">Carregando…</p>`;
    offDia = fsx().collection("lancamentos").where("dia", "==", diaBr($("#cxDia").value)).onSnapshot(s => { DIA = s.docs.map(d => Object.assign({ codigo: d.id }, d.data())).filter(r => r.dinheiro && meu(r)); desenha() }, e => { errLista = e.code || e.message || String(e); desenha() });
  }
  const val = (m, v) => `${v < 0 ? "− " : ""}${sim(m)} ${brl(Math.abs(v || 0))}`; // troco é negativo: saiu do caixa
  const quando = r => r.criadoEm || r.lancadoEm || "";
  const st = r => r.caixaStatus || "pendente";
  function cartao(r, comDia) {
    const s = st(r), ocup = salvando === r.codigo, v = val(r.moeda, r.valorMoeda);
    const acao = s === "pendente"
      ? `<button type="button" class="g" data-ap="${esc(r.codigo)}"${ocup ? " disabled" : ""}>${ocup ? "Salvando…" : r.troco ? `✓ Confirmo o troco de ${esc(val(r.moeda, -r.valorMoeda))}` : `✓ Recebi ${esc(v)}`}</button><button type="button" class="r" data-dif="${esc(r.codigo)}"${ocup ? " disabled" : ""}>Valor diferente</button>`
      : `<div class="cx-st ${s}"><b>${s === "recebido" ? r.troco ? "✓ Troco confirmado" : "✓ Recebido" : "⚠ Com diferença"}</b>${s === "diferente" ? `${r.troco ? "Troco de verdade" : "Contado"}: ${val(r.moeda, r.troco ? -r.caixaValor : r.caixaValor)}<br>` : ""}${esc(r.caixaPor || "?")}, ${hora(r.caixaEm)}${r.caixaObs ? `<br>“${esc(r.caixaObs)}”` : ""}</div><button type="button" class="cx-und" data-und="${esc(r.codigo)}"${ocup ? " disabled" : ""}>Desfazer</button>`;
    return `<article class="cx-c ${s}"><button type="button" class="cx-ft" data-ft="${esc(r.codigoVenda || r.codigo)}" aria-label="Ver a foto do dinheiro">${/^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(r.fotoMini || "") ? `<img src="${r.fotoMini}" alt="">` : "💵"}</button>
      <div><div class="cx-v">${r.troco ? "Troco: " : ""}${esc(v)}</div>${r.valorPesos != null ? (r.moeda === "ARS" ? "" : `<div class="pt-mini">≈ ${val("ARS", r.valorPesos)}, cotação ${esc(r.cotacao || "?")}</div>`) : r.moeda !== "BRL" && r.valor != null ? `<div class="pt-mini">≈ R$ ${brl(r.valor)}, cotação ${esc(r.cotacao || "?")}</div>` : ""}
        <div class="cx-d"><span class="cx-cod" style="color:inherit">${esc(r.codigoVenda || r.codigo)}</span> <span>· ${comDia ? esc(r.dia) + " " : ""}${hora(quando(r))} · ${esc(nomeSetor(r.venda))}</span><br><span>Vendedor:</span> ${esc(r.vendedor || "?")}<br>${r.os ? `<span>PAX:</span> ${esc(r.reserva || "?")}<br><span>OS:</span> ${esc(r.os)}<br><span>Recebido por:</span> ${esc(r.recebidoPor || "?")}` : `<span>Reserva:</span> ${esc(r.reserva || "?")}<br><span>Quem pagou:</span> ${esc(r.pagador || "?")}`}</div></div>
      <div class="cx-a">${acao}</div>
      ${aberto === r.codigo && s === "pendente" ? `<div class="cx-dif"><label>${r.troco ? "Quanto saiu de troco de verdade" : "Quanto tinha de verdade"} (${sim(r.moeda)})<input class="pt-in" id="cxDv" inputmode="decimal" autocomplete="off"></label><label>O que aconteceu<input class="pt-in" id="cxDo" autocomplete="off" placeholder="ex.: faltou uma nota de 100"></label><div class="cx-a" style="grid-auto-flow:column"><button type="button" class="r" data-difok="${esc(r.codigo)}">Salvar diferença</button><button type="button" data-difno>Cancelar</button></div></div>` : ""}
      ${erro[r.codigo] ? `<div class="cx-err">⛔ ${esc(erro[r.codigo])}</div>` : ""}</article>`;
  }
  function desenha() {
    if (!$("#cxList")) return; const keep = ["cxDv", "cxDo"].map(i => { const e = $("#" + i); return e && { i, v: e.value, f: document.activeElement === e } }).filter(Boolean);
    [...$("#cxF").children].forEach(b => b.setAttribute("aria-pressed", String(b.dataset.k === filtro)));
    if (errLista) { $("#cxList").innerHTML = `<div class="pt-msg x">Não consegui ler o caixa (${esc(errLista)}). Avise o Vitor.</div>`; return }
    const dia = diaBr($("#cxDia").value || hojeIso()); const todos = DIA.slice().sort((a, b) => quando(b).localeCompare(quando(a)));
    const falta = todos.filter(r => st(r) === "pendente").length;
    $("#cxInfo").textContent = todos.length ? `${todos.filter(r => !r.troco).length} pagamento(s) em dinheiro${todos.some(r => r.troco) ? ` · ${todos.filter(r => r.troco).length} troco(s)` : ""}${falta ? ` · ${falta} para conferir` : " · tudo conferido ✓"}` : "";
    // "conferido" é o que foi contado de verdade: na diferença vale o valor contado, não o lançado
    $("#cxSum").innerHTML = Object.keys(MOEDAS).filter(m => todos.some(r => r.moeda === m)).map(m => { const l = todos.filter(r => r.moeda === m), so = (f, g) => l.filter(f).reduce((x, r) => x + (g(r) || 0), 0);
      const lan = so(() => true, r => r.valorMoeda), cont = so(r => st(r) !== "pendente", r => st(r) === "diferente" ? r.caixaValor : r.valorMoeda), pen = so(r => st(r) === "pendente", r => r.valorMoeda), dif = so(r => st(r) === "diferente", r => (r.caixaValor || 0) - r.valorMoeda), hd = l.some(r => st(r) === "diferente");
      return `<div class="cx-m"><span class="pt-mini">${MOEDAS[m][0]} · lançado</span><b>${val(m, lan)}</b><small><span>No caixa</span><span class="ok">${val(m, cont)}</span></small><small><span>Falta conferir</span><span class="${pen ? "no" : ""}">${val(m, pen)}</span></small>${hd ? `<small><span>Diferença</span><span class="no">${dif > 0 ? "+" : dif < 0 ? "−" : ""}${sim(m)} ${brl(Math.abs(dif))}</span></small>` : ""}</div>` }).join("");
    const rows = todos.filter(r => filtro === "todos" || st(r) === filtro);
    $("#cxList").innerHTML = rows.length ? rows.map(r => cartao(r)).join("") : `<p class="hint">${todos.length ? "Nada com esse filtro." : `Nenhum pagamento em dinheiro em ${dia}.`}</p>`;
    const old = PEND.filter(r => r.dinheiro && r.dia !== dia).sort((a, b) => quando(a).localeCompare(quando(b)));
    $("#cxOld").innerHTML = old.length ? `<h3 class="cx-h">⚠️ Falta conferir de outros dias (${old.length})</h3>${old.map(r => cartao(r, true)).join("")}` : "";
    keep.forEach(k => { const e = $("#" + k.i); if (e) { e.value = k.v; if (k.f) e.focus() } });
  }
  async function grava(c, status, valor, obs) {
    if (simula) { erro[c] = "Simulação: aqui nada é gravado"; return desenha() }
    const r = DIA.concat(PEND).find(x => x.codigo === c); if (!r || salvando) return; if (status === "pendente" && window.__cambioFechou && window.__cambioFechou(r)) { erro[c] = "Este dinheiro já entrou num dia fechado do Câmbio. Reabra o dia lá primeiro"; return desenha() } salvando = c; delete erro[c]; desenha();
    const em = new Date().toISOString(), por = perfil().nome || "?", FV = firebase.firestore.FieldValue;
    try {
      const ref = fsx().doc("lancamentos/" + c);
      // confere na hora: outra pessoa pode ter aprovado ou o vendedor pode ter mudado o valor
      await fsx().runTransaction(async tx => { const d = await tx.get(ref); if (!d.exists) throw { message: "este lançamento foi excluído" }; const a = d.data();
        if (status !== "pendente" && st(a) !== "pendente") throw { message: "já foi conferido por " + (a.caixaPor || "outra pessoa") }; if (a.valorMoeda !== r.valorMoeda || a.moeda !== r.moeda) throw { message: "o vendedor mudou o valor agora. Confira de novo" };
        tx.update(ref, { caixaStatus: status, caixaPor: status === "pendente" ? "" : por, caixaUid: status === "pendente" ? "" : uid(), caixaEm: status === "pendente" ? "" : em, caixaValor: status === "pendente" ? null : valor, caixaObs: status === "pendente" ? "" : obs || "", caixaHist: FV.arrayUnion({ acao: status === "pendente" ? "desfez" : status, por, em, valor: status === "pendente" ? null : valor, obs: obs || "" }) }) });
      if (aberto === c) aberto = null;
    } catch (e) { erro[c] = "Não salvou: " + (e.message || e.code || e) + "." }
    salvando = null; desenha();
  }
  async function foto(c) {
    const z = document.createElement("div"); z.className = "cx-zoom"; z.setAttribute("role", "dialog"); z.textContent = "Abrindo a foto…"; const fecha = () => { z.remove(); document.removeEventListener("keydown", tecla) }, tecla = e => { if (e.key === "Escape") fecha() }; z.onclick = fecha; document.addEventListener("keydown", tecla); document.body.appendChild(z);
    try { const d = await fsx().doc("lancamentos/" + c + "-FOTO").get(); const f = d.exists && d.data().foto; if (!/^data:image\/jpeg;base64,/.test(f || "")) { z.textContent = "Não achei a foto deste pagamento."; return } const im = new Image(); im.src = f; im.alt = "Foto do dinheiro " + c; z.textContent = ""; z.appendChild(im) } catch (e) { z.textContent = "Não consegui abrir a foto (" + (e.code || e.message || e) + ")." }
  }
  let und = null;
  function clique(e) {
    const g = k => { const b = e.target.closest(`[data-${k}]`); return b && b.dataset[k] }; let c;
    if ((c = g("ft"))) return foto(c);
    if ((c = g("ap"))) { const r = DIA.concat(PEND).find(x => x.codigo === c); if (r) grava(c, "recebido", r.valorMoeda); return }
    if ((c = g("dif"))) { aberto = aberto === c ? null : c; desenha(); const i = $("#cxDv"); if (i) i.focus(); return }
    if (e.target.closest("[data-difno]")) { aberto = null; return desenha() }
    if ((c = g("difok"))) { const v = $("#cxDv").value.trim() === "0" ? 0 : num($("#cxDv").value), o = $("#cxDo").value.trim(); if (!isFinite(v) || !o) { erro[c] = "Preencha quanto tinha e o que aconteceu"; return desenha() } const rx = DIA.concat(PEND).find(x => x.codigo === c); return grava(c, "diferente", rx && rx.troco ? -v : v, o) }
    if ((c = g("und"))) { const b = e.target.closest("[data-und]"); if (und !== c) { und = c; b.textContent = "Clique de novo para desfazer"; setTimeout(() => { if (und === c) { und = null; if (b.isConnected) b.textContent = "Desfazer" } }, 4000); return } und = null; return grava(c, "pendente", null) }
  }
  window.__caixaInit = init;
})();
