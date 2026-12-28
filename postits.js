/* Portal do vendedor — Post-its (lembretes para si e para os colegas) */
(function () {
  const $ = s => document.querySelector(s);
  const esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const pad = n => String(n).padStart(2, "0");
  const perfil = () => (window.BRUSH && window.BRUSH.perfil) || {};
  const fsx = () => window.firebase && firebase.firestore();
  const uid = () => { try { return firebase.auth().currentUser.uid } catch (e) { return "" } };
  const meuNome = () => perfil().nome || "";
  const LSK = "postits.avisados";
  const avisados = (() => { try { return new Set(JSON.parse(localStorage.getItem(LSK) || "[]")) } catch (e) { return new Set() } })();
  const salvaAvisados = () => { try { localStorage.setItem(LSK, JSON.stringify([...avisados].slice(-400))) } catch (e) {} };

  const NOVOS = new Set(); let MEUS = [], ENVIADOS = [], PESSOAS = [], iniciado = false, visivel = false, offs = [], carregou = false;
  const inicio = Date.now();

  /* ---------- datas ---------- */
  const SEM = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];
  const dataDe = q => { if (!q) return null; const d = new Date(q); return isNaN(d) ? null : d };
  const mesmoDia = (a, b) => a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
  const hhmm = d => `${pad(d.getHours())}:${pad(d.getMinutes())}`;
  const temHora = q => /T\d{2}:\d{2}/.test(q || "");
  function rotulo(p) {
    const d = dataDe(p.quando); if (!d) return { nivel: "sem", txt: "Sem data" };
    const agora = new Date(), amanha = new Date(agora); amanha.setDate(agora.getDate() + 1); const ontem = new Date(agora); ontem.setDate(agora.getDate() - 1);
    const hora = temHora(p.quando) ? " " + hhmm(d) : "";
    const fim = temHora(p.quando) ? d : new Date(d.getFullYear(), d.getMonth(), d.getDate(), 23, 59);
    const diff = fim - agora;
    let dia = mesmoDia(d, agora) ? "Hoje" : mesmoDia(d, amanha) ? "Amanhã" : mesmoDia(d, ontem) ? "Ontem" : `${SEM[d.getDay()]} ${pad(d.getDate())}/${pad(d.getMonth() + 1)}`;
    if (diff < 0) return { nivel: "urg", txt: `Atrasado · ${dia.toLowerCase() === "hoje" ? "hoje" : dia.toLowerCase()}${hora}`, atras: true };
    if (diff <= 3 * 3600e3 && temHora(p.quando)) { const m = Math.round(diff / 60000); return { nivel: "urg", txt: `${dia}${hora} · em ${m < 60 ? m + " min" : Math.floor(m / 60) + " h" + (m % 60 >= 5 ? " " + pad(m % 60) : "")}` } }
    if (mesmoDia(d, agora)) return { nivel: "hoje", txt: `${dia}${hora}` };
    return { nivel: "dep", txt: `${dia}${hora}` };
  }
  const ordem = p => { const d = dataDe(p.quando); return d ? (temHora(p.quando) ? d.getTime() : new Date(d.getFullYear(), d.getMonth(), d.getDate(), 23, 59).getTime()) : 9e15 + (Date.parse(p.criadoEm) || 0) };

  /* ---------- tela ---------- */
  function monta() {
    const w = $("#ptPostWrap"); if (!w || w.dataset.ok) return false; w.dataset.ok = "1";
    w.innerHTML = `<style>
      .po-form{display:grid;grid-template-columns:minmax(0,1fr) 190px 150px 110px auto;gap:10px;align-items:end}
      @media (max-width:900px){.po-form{grid-template-columns:1fr 1fr}.po-form .po-txt{grid-column:1/-1}}
      .po-form label{display:grid;gap:4px;font-size:13px;color:var(--muted)}
      .po-form input,.po-form select{width:100%;min-width:0;box-sizing:border-box;font:inherit;padding:8px 10px;border:1px solid var(--rule);border-radius:8px;background:var(--surface);color:var(--ink)}
      .po-leg{display:flex;gap:16px;flex-wrap:wrap;font-size:12.5px;color:var(--muted);margin:14px 0 10px}.po-leg i{display:inline-block;width:11px;height:11px;border-radius:3px;vertical-align:-1px;margin-right:5px}
      .po-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(230px,1fr));gap:12px}
      .po{border-radius:12px;padding:12px 14px;display:flex;flex-direction:column;gap:7px;min-height:120px;border:1px solid var(--rule);background:var(--surface-2)}
      .po p{margin:0;font-size:15px;line-height:1.45;white-space:pre-wrap;word-break:break-word;color:var(--ink)}
      .po .tg{font-size:12.5px;font-weight:600;color:var(--muted)}
      .po.urg{background:#fff1f0;border-color:#ffa39e}.po.urg .tg{color:#cf1322}
      .po.hoje{background:#fffbe6;border-color:#ffe58f}.po.hoje .tg{color:#ad6800}
      .po.sem{border-style:dashed}
      .po .de{font-size:12.5px;font-weight:600;color:#1d39c4;background:#f0f5ff;border:1px solid #adc6ff;border-radius:6px;padding:3px 8px;align-self:flex-start}
      .po .novo{font-size:11px;font-weight:700;color:#fff;background:#1d39c4;border-radius:999px;padding:1px 8px;margin-left:6px}
      .po .ac{display:flex;gap:6px;margin-top:auto;justify-content:flex-end;flex-wrap:wrap}
      .po .ac button{font:inherit;font-size:12.5px;padding:4px 10px;border-radius:7px;border:1px solid var(--rule);background:var(--surface);color:var(--ink);cursor:pointer}
      .po .ac button.on{background:#cf1322;border-color:#cf1322;color:#fff}
      .po-adiar{display:flex;gap:6px;flex-wrap:wrap;justify-content:flex-end}.po-adiar[hidden]{display:none}
      .po-feitos summary,.po-env summary{cursor:pointer;font-size:14px;color:var(--muted);margin:18px 0 8px}
      .po-row{display:flex;justify-content:space-between;gap:10px;align-items:center;font-size:13.5px;color:var(--muted);padding:7px 10px;border-radius:8px;background:var(--surface-2);margin-bottom:6px}
      .po-row button{font:inherit;font-size:12.5px;background:none;border:0;color:var(--accent,#1d39c4);text-decoration:underline;cursor:pointer;padding:0}
      .po-vazio{color:var(--muted);font-size:14px;margin:8px 0}
      .po-av{display:flex;gap:10px;align-items:center;flex-wrap:wrap;font-size:13px;color:var(--muted);margin-top:8px}
      @media (prefers-color-scheme:dark){:root:not([data-theme="light"]) .po.urg{background:#2a1215;border-color:#a8071a}:root:not([data-theme="light"]) .po.urg .tg{color:#ff7875}:root:not([data-theme="light"]) .po.hoje{background:#2b2111;border-color:#ad6800}:root:not([data-theme="light"]) .po.hoje .tg{color:#ffd591}:root:not([data-theme="light"]) .po .de{background:#10239e;color:#d6e4ff;border-color:#2f54eb}}
      :root[data-theme="dark"] .po.urg{background:#2a1215;border-color:#a8071a}:root[data-theme="dark"] .po.urg .tg{color:#ff7875}:root[data-theme="dark"] .po.hoje{background:#2b2111;border-color:#ad6800}:root[data-theme="dark"] .po.hoje .tg{color:#ffd591}:root[data-theme="dark"] .po .de{background:#10239e;color:#d6e4ff;border-color:#2f54eb}
    </style>
    <section class="pane"><div class="pane-h"><h2>Post-its</h2><span class="count" id="poCount"></span></div>
      <div class="sec">
        <form class="po-form" id="poForm" autocomplete="off">
          <label class="po-txt">O que precisa fazer<input id="poTxt" maxlength="300" placeholder="ex.: Retornar a Patricia sobre o pacote Rubi"></label>
          <label>Para<select id="poPara"><option value="">Para mim</option></select></label>
          <label>Dia (opcional)<input id="poDia" type="date"></label>
          <label>Hora (opcional)<input id="poHora" type="time"></label>
          <button class="btn" type="submit">+ Colar post-it</button>
        </form>
        <p class="pt-mini" id="poErr" aria-live="polite" style="margin:6px 0 0;color:#cf1322;font-weight:600"></p>
        <div class="po-av" id="poAv"></div>
        <div class="po-leg"><span><i style="background:#ff4d4f"></i>atrasado ou nas próximas 3 h</span><span><i style="background:#faad14"></i>hoje</span><span><i style="background:var(--rule)"></i>amanhã em diante / sem data</span><span><i style="background:#2f54eb"></i>colado por outra pessoa</span></div>
        <div id="poLista" class="po-grid"></div>
        <details class="po-feitos" id="poFeitosBox"><summary id="poFeitosT">Feitos</summary><div id="poFeitos"></div></details>
        <details class="po-env" id="poEnvBox"><summary id="poEnvT">Que você colou para outras pessoas</summary><div id="poEnv"></div></details>
      </div></section>`;
    $("#poForm").addEventListener("submit", e => { e.preventDefault(); cola() });
    $("#poTxt").addEventListener("input", () => $("#poErr").textContent = "");
    $("#poLista").addEventListener("click", clique);
    $("#poFeitos").addEventListener("click", clique);
    $("#poEnv").addEventListener("click", clique);
    montaAvisos();
    return true;
  }

  function montaAvisos() {
    const b = $("#poAv"); if (!b) return;
    if (!("Notification" in window)) { b.textContent = "Este navegador não mostra avisos. As cores e o contador continuam funcionando."; return }
    const p = Notification.permission;
    if (p === "granted") b.innerHTML = `✓ Avisos do navegador ligados: você é avisado 15 minutos antes, na hora, e quando alguém colar um post-it para você (com o site aberto, mesmo minimizado).`;
    else if (p === "denied") b.innerHTML = `Os avisos do navegador estão bloqueados para este site. Para ligar, clique no cadeado ao lado do endereço e permita "Notificações".`;
    else { b.innerHTML = `<button class="btn sm" type="button" id="poAvOn">🔔 Ligar avisos no navegador</button><span>Avisa 15 minutos antes, na hora, e quando alguém colar um post-it para você.</span>`; $("#poAvOn").onclick = async () => { try { await Notification.requestPermission() } catch (e) {} montaAvisos() } }
  }

  async function carregaPessoas() {
    try {
      const s = await fsx().collection("usuarios").get();
      PESSOAS = s.docs.map(d => Object.assign({ id: d.id }, d.data())).filter(p => p.ativo && p.id !== uid() && p.nome).sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
    } catch (e) { PESSOAS = [] }
    const sel = $("#poPara"); if (!sel) return;
    sel.innerHTML = `<option value="">Para mim</option>` + PESSOAS.map(p => `<option value="${esc(p.id)}">${esc(p.nome)}</option>`).join("");
  }

  async function cola() {
    const txt = $("#poTxt").value.trim(), para = $("#poPara").value || uid(), dia = $("#poDia").value, hora = $("#poHora").value;
    if (!txt) { $("#poErr").textContent = "Escreva o que precisa fazer."; $("#poTxt").focus(); return }
    if (hora && !dia) { $("#poErr").textContent = "Para colocar hora, escolha também o dia."; $("#poDia").focus(); return }
    const pessoa = PESSOAS.find(p => p.id === para);
    const doc = { para, paraNome: pessoa ? pessoa.nome : meuNome(), de: uid(), deNome: meuNome(), texto: txt, quando: dia ? (hora ? `${dia}T${hora}` : dia) : "", criadoEm: new Date().toISOString(), feito: false, lido: para === uid() };
    const bt = $("#poForm button[type=submit]"); bt.disabled = true;
    try { await fsx().collection("postits").add(doc); $("#poTxt").value = ""; $("#poHora").value = ""; $("#poDia").value = ""; $("#poPara").value = ""; $("#poErr").textContent = pessoa ? `Post-it colado para ${pessoa.nome}. Aparece para ela(e) como "colado por ${meuNome()}".` : "" ; $("#poErr").style.color = pessoa ? "#389e0d" : "#cf1322" }
    catch (e) { $("#poErr").style.color = "#cf1322"; $("#poErr").textContent = "Não consegui colar o post-it (" + (e.code || e.message || e) + "). Avise o Vitor." }
    bt.disabled = false;
  }

  async function clique(e) {
    const b = e.target.closest("[data-a]"); if (!b) return; const id = b.closest("[data-id]").dataset.id, a = b.dataset.a; const ref = fsx().doc("postits/" + id);
    const p = [...MEUS, ...ENVIADOS].find(x => x.id === id) || {};
    try {
      if (a === "feito") await ref.update({ feito: true, feitoEm: new Date().toISOString(), lido: true });
      if (a === "desfazer") await ref.update({ feito: false, feitoEm: "" });
      if (a === "adiar") { const box = b.closest(".po").querySelector(".po-adiar"); box.hidden = !box.hidden; return }
      if (a === "h1" || a === "d1") { const base = a === "h1" ? new Date() : (dataDe(p.quando) || new Date()); let n; if (a === "h1") { n = new Date(base.getTime() + 3600e3) } else { n = new Date(); n.setDate(n.getDate() + 1); if (temHora(p.quando)) { const o = dataDe(p.quando); n.setHours(o.getHours(), o.getMinutes(), 0, 0) } } await ref.update({ quando: temHora(p.quando) || a === "h1" ? `${n.getFullYear()}-${pad(n.getMonth() + 1)}-${pad(n.getDate())}T${hhmm(n)}` : `${n.getFullYear()}-${pad(n.getMonth() + 1)}-${pad(n.getDate())}` }) }
      if (a === "outra") { const inp = b.parentNode.querySelector("input"); if (!inp.value) { inp.focus(); return } await ref.update({ quando: inp.value }) }
      if (a === "del") { if (b.dataset.conf !== "1") { b.dataset.conf = "1"; b.classList.add("on"); b.textContent = "Excluir?"; setTimeout(() => { if (b.isConnected) { b.dataset.conf = ""; b.classList.remove("on"); b.textContent = "Excluir" } }, 4000); return } await ref.delete() }
    } catch (er) { alert("Não consegui salvar (" + (er.code || er.message || er) + ").") }
  }

  function card(p, enviado) {
    const r = rotulo(p), deOutro = p.de && p.de !== p.para && !enviado;
    return `<div class="po ${r.nivel}" data-id="${esc(p.id)}">
      <span class="tg">${r.atras ? "⚠ " : ""}${esc(r.txt)}${deOutro && (!p.lido || NOVOS.has(p.id)) ? '<span class="novo">novo</span>' : ""}</span>
      ${deOutro ? `<span class="de">📌 Colado por ${esc(p.deNome || "?")}</span>` : ""}
      <p>${esc(p.texto)}</p>
      <div class="ac"><button type="button" data-a="feito">✓ Feito</button><button type="button" data-a="adiar">Adiar</button><button type="button" data-a="del">Excluir</button></div>
      <div class="po-adiar" hidden><button type="button" data-a="h1" class="btn sm ghost">+1 hora</button><button type="button" data-a="d1" class="btn sm ghost">Amanhã</button><span style="display:flex;gap:4px"><input type="datetime-local" style="font:inherit;font-size:12px;padding:3px 6px;border:1px solid var(--rule);border-radius:6px;background:var(--surface);color:var(--ink)"><button type="button" data-a="outra" class="btn sm ghost">OK</button></span></div>
    </div>`;
  }

  function render() {
    if (!$("#poLista")) return;
    const pend = MEUS.filter(p => !p.feito).sort((a, b) => ordem(a) - ordem(b));
    const sete = Date.now() - 7 * 864e5;
    const feitos = MEUS.filter(p => p.feito && (Date.parse(p.feitoEm) || 0) > sete).sort((a, b) => (b.feitoEm || "").localeCompare(a.feitoEm || ""));
    const env = ENVIADOS.filter(p => p.para !== uid()).sort((a, b) => (b.criadoEm || "").localeCompare(a.criadoEm || "")).slice(0, 40);
    $("#poLista").innerHTML = pend.length ? pend.map(p => card(p)).join("") : `<p class="po-vazio">Nenhum post-it pendente. Use o campo acima para colar um.</p>`;
    $("#poCount").textContent = pend.length ? `${pend.length} pendente(s)` : "";
    $("#poFeitosT").textContent = `Feitos (${feitos.length}) · somem sozinhos depois de 7 dias`;
    $("#poFeitos").innerHTML = feitos.map(p => `<div class="po-row" data-id="${esc(p.id)}"><span>✓ <s>${esc(p.texto)}</s>${p.de !== p.para ? ` · colado por ${esc(p.deNome)}` : ""}</span><span style="white-space:nowrap">feito ${esc(fmt(p.feitoEm))} · <button type="button" data-a="desfazer">desfazer</button></span></div>`).join("") || `<p class="po-vazio">Nada aqui ainda.</p>`;
    $("#poEnvBox").hidden = !env.length;
    $("#poEnvT").textContent = `Que você colou para outras pessoas (${env.length})`;
    $("#poEnv").innerHTML = env.map(p => `<div class="po-row" data-id="${esc(p.id)}"><span>Para <b>${esc(p.paraNome)}</b>: ${esc(p.texto)}${p.quando ? ` · ${esc(rotulo(p).txt)}` : ""}</span><span style="white-space:nowrap">${p.feito ? `✓ feito ${esc(fmt(p.feitoEm))}` : p.lido ? "visto, pendente" : "ainda não viu"} · <button type="button" data-a="del">excluir</button></span></div>`).join("");
    if (visivel) marcaLidos();
    badge();
  }
  const fmt = iso => { const d = iso ? new Date(iso) : null; return d && !isNaN(d) ? `${pad(d.getDate())}/${pad(d.getMonth() + 1)} ${hhmm(d)}` : "" };

  function marcaLidos() { MEUS.filter(p => !p.lido && !p.feito).forEach(p => { p.lido = true; NOVOS.add(p.id); fsx().doc("postits/" + p.id).update({ lido: true, lidoEm: new Date().toISOString() }).catch(() => {}) }) }

  function badge() {
    const n = MEUS.filter(p => !p.feito && (rotulo(p).nivel === "urg" || (!p.lido && p.de !== p.para))).length;
    const b = $("#ptPostBadge"); if (b) { b.hidden = !n; b.textContent = n }
    const tab = document.querySelector('nav [data-tab="portal"]'); if (tab) { let s = tab.querySelector(".po-tabn"); if (!s) { s = document.createElement("span"); s.className = "pt-badge po-tabn"; s.style.marginLeft = "6px"; tab.appendChild(s) } s.hidden = !n; s.textContent = n }
  }

  /* ---------- avisos do navegador ---------- */
  function avisa(chave, titulo, corpo) {
    if (avisados.has(chave)) return; avisados.add(chave); salvaAvisados();
    if (!("Notification" in window) || Notification.permission !== "granted") return;
    try { const n = new Notification(titulo, { body: corpo, tag: chave }); n.onclick = () => { window.focus(); const t = document.querySelector('nav [data-tab="portal"]'); if (t) t.click(); const s = document.querySelector('.pt-sub [data-sub="postits"]'); if (s) s.click(); n.close() } } catch (e) {}
  }
  function checaAvisos() {
    const agora = Date.now();
    for (const p of MEUS) {
      if (p.feito) continue;
      if (p.de && p.de !== p.para && !p.lido && carregou && (Date.parse(p.criadoEm) || 0) > inicio - 6 * 3600e3) avisa(p.id + ":novo", `${p.deNome || "Alguém"} colou um post-it para você`, p.texto);
      if (!temHora(p.quando)) continue; const t = dataDe(p.quando).getTime();
      if (agora >= t - 15 * 60e3 && agora < t) avisa(p.id + ":15:" + p.quando, "Em 15 minutos", p.texto);
      if (agora >= t && agora < t + 30 * 60e3) avisa(p.id + ":0:" + p.quando, "Agora", p.texto);
    }
  }

  /* ---------- início ---------- */
  function liga() {
    if (iniciado || !uid() || !fsx()) return; iniciado = true;
    const col = fsx().collection("postits");
    offs.push(col.where("para", "==", uid()).onSnapshot(s => { MEUS = s.docs.map(d => Object.assign({ id: d.id }, d.data())); render(); checaAvisos(); carregou = true }, () => {}));
    offs.push(col.where("de", "==", uid()).onSnapshot(s => { ENVIADOS = s.docs.map(d => Object.assign({ id: d.id }, d.data())); render() }, () => {}));
    carregaPessoas();
    setInterval(() => { render(); checaAvisos() }, 30000);
  }
  window.__postitsInit = () => { monta(); liga(); render() };
  window.__postitsShow = on => { visivel = on; if (!on) NOVOS.clear(); if (on) { carregaPessoas(); render() } };
  // começa a ouvir assim que a pessoa entra (para o contador e os avisos funcionarem mesmo fora da aba)
  const espera = setInterval(() => { if (uid() && fsx() && window.BRUSH && window.BRUSH.perfil && window.BRUSH.perfil.nome !== undefined) { clearInterval(espera); liga() } }, 1000);
  window.__postitsDebug = () => ({ MEUS, ENVIADOS, PESSOAS });
})();
