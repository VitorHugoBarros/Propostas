/* Portal do vendedor — aba Câmbio: o caixa de câmbio de Ushuaia (substitui a planilha diária e a mensagem do grupo).
   Quatro saldos físicos correm juntos: ARS, BRL, USD, EUR. Pix de câmbio (PIXL / PIXM) não entra no físico: só tira pesos e soma no total do Pix.
   cambioMov/<id>       um movimento: iso (dia), tipo (cambio | nico | entrada | saida), ef {ARS,BRL,USD,EUR} = efeito em cada saldo. Excluir só marca "apagado".
   cambioMov/<id>-FOTO  a foto grande do comprovante (sem iso, para não entrar nas consultas).
   cambioDia/<iso> o dia fechado: ini, fim, linhas (cópia do dia) e em. O primeiro é a abertura. O próximo dia sempre começa do "fim" do último.
   As vendas em dinheiro de Ushuaia aprovadas na aba Caixa entram sozinhas (coleção lancamentos, por caixaEm), depois do último fechamento.
   Reabrir um dia: o master reabre direto; os outros só com um código do master (autorizacoes/<6 números>, para: "cambio", preso ao dia, 1 uso, 2 horas).
   Quem vê: o master e quem cuida do caixa de Ushuaia (campo "caixa" no cadastro). Só o master coloca o valor inicial e gera código. Liberado em 29/12/2026.
   Os testes de antes da liberação ficaram nas coleções antigas "cambio" e "cambioFecha", que o portal não lê mais. */
(() => {
  const $ = (s, r) => (r || document).querySelector(s);
  const esc = t => String(t == null ? "" : t).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const pad = n => String(n).padStart(2, "0"), r2 = n => Math.round((n || 0) * 100) / 100;
  const num = s => { s = String(s || "").replace(/[^\d.,]/g, ""); if (!s) return NaN; if (/,\d{1,2}$/.test(s)) s = s.replace(/\./g, "").replace(",", "."); else if (!/^\d+\.\d{1,2}$/.test(s)) s = s.replace(/[.,]/g, ""); return parseFloat(s) };
  const fmt = n => { n = r2(n); return Math.abs(n).toLocaleString("pt-BR", { minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2 }) };
  const FIS = ["ARS", "BRL", "USD", "EUR"], EST = ["BRL", "USD", "EUR"];
  const M = { ARS: { n: "Pesos", s: "AR$", b: "🇦🇷" }, BRL: { n: "Reais", s: "R$", b: "🇧🇷" }, USD: { n: "Dólares", s: "US$", b: "🇺🇸" }, EUR: { n: "Euros", s: "€", b: "🇪🇺" }, PIXL: { n: "Pix Luiz (PIX L)", s: "R$", b: "📲" }, PIXM: { n: "Pix Mário (PIX M)", s: "R$", b: "📲" } };
  const ENT = ["Venda", "Rental", "Regaleria", "ADM", "Reserva", "Outro"], SAI = ["Compra", "Vale", "Troco de venda", "Devolução", "Passado ao ADM", "Reserva", "Outro"];
  const COMOS = ["Venda", "Troco de venda", "Devolução"], COMFOTO = ["Compra"];
  const din = (m, v) => `${v < 0 ? "− " : ""}${M[m].s} ${fmt(v)}`, sinal = (m, v) => `${v < 0 ? "−" : "+"} ${M[m].s} ${fmt(v)}`;
  const zero = () => ({ ARS: 0, BRL: 0, USD: 0, EUR: 0 }), soma = (a, l) => { const o = Object.assign(zero(), a); l.forEach(x => FIS.forEach(m => { o[m] = r2(o[m] + ((x.ef || {})[m] || 0)) })); return o };
  const isoDe = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`, hoje = () => isoDe(new Date()), br = iso => iso.split("-").reverse().join("/");
  const mais = (iso, n) => { const [a, m, d] = iso.split("-").map(Number); return isoDe(new Date(a, m - 1, d + n)) };
  const hora = iso => { const d = new Date(iso); return isNaN(d) ? "" : `${pad(d.getHours())}:${pad(d.getMinutes())}` };
  const fsx = () => firebase.firestore(), perfil = () => simula || (window.BRUSH && window.BRUSH.perfil) || {}, uid = () => { try { return firebase.auth().currentUser.uid } catch (e) { return "" } };
  let simula = null; const LIBCAMBIO = true;
  const cuida = () => ["ushuaia", "todos"].includes(perfil().caixa), pode = () => !!perfil().master || (cuida() && (LIBCAMBIO || !!simula)), chefe = () => !!perfil().master;
  // até 31/12/2026 o fechamento vai pelo WhatsApp (copiar mensagem e baixar imagens); o Slack abre sozinho em janeiro. O master já pode usar
  const slackJa = () => chefe() || hoje() >= "2027-01-01";
  const soVer = () => { if (!simula) return false; aviso = "Simulação: aqui nada é gravado."; desenha(); return true };
  const SLACK_URL = "https://brasileirosemushuaia.app.n8n.cloud/webhook/portal-cambio-slack";

  let ULT, MOV = [], VEN = [], DIAF = null, errLe = "", offs = [], F = null, vista = "dia", MES = null, aviso = "", salvando = false, difer = false, slack = "", slackErr = "", ligado = false, conf = "", certeza = "", cod = null, pedeCod = false, codErr = "";
  let ultTeste = {}; // últimas cotações usadas, para já vir preenchido
  try { ultTeste = JSON.parse(localStorage.getItem("portal.cambio.cot") || "{}") || {} } catch (e) {}
  const guardaCot = () => { try { localStorage.setItem("portal.cambio.cot", JSON.stringify(ultTeste)) } catch (e) {} };

  const dia = () => { const e = $("#cbDia"); return (e && e.value) || hoje() };
  // aprovado depois do último fechamento conta no dia da aprovação; se esse dia já fechou, vai para o seguinte
  const vendaMov = r => { const m = r.moeda, v = r.caixaStatus === "diferente" ? r.caixaValor : r.valorMoeda; const d = isoDe(new Date(r.caixaEm)), iso = ULT && d <= ULT.iso ? mais(ULT.iso, 1) : d;
    return { id: r.id, auto: true, iso, tipo: v < 0 ? "saida" : "entrada", cat: r.troco ? "Troco de venda" : "Venda", os: r.os || "", motivo: r.reserva || "", moeda: m, valor: Math.abs(v), ef: { [m]: v }, por: r.caixaPor || "", em: r.caixaEm, vendaCod: r.codigoVenda || r.id } };
  const vivos = () => MOV.filter(x => !x.apagado).concat(VEN.map(vendaMov)).sort((a, b) => String(a.em).localeCompare(String(b.em)));
  // retrato do dia escolhido: fechado vem gravado; aberto é calculado na hora
  function retrato() {
    const d = dia(); if (!ULT) return null;
    if (d <= ULT.iso) return DIAF && DIAF.iso === d && !DIAF.abertura ? Object.assign({ fechado: true }, DIAF) : { vazio: true, abertura: !!(DIAF && DIAF.abertura) };
    const t = vivos(), linhas = t.filter(x => x.iso === d), ini = soma(ULT.fim, t.filter(x => x.iso < d)); return { iso: d, ini, linhas, fim: soma(ini, linhas), antes: [...new Set(t.filter(x => x.iso < d).map(x => x.iso))].sort() };
  }
  const pix = (l, k) => { const a = l.filter(x => x.tipo === "cambio" && x.moeda === k); return { n: a.length, v: r2(a.reduce((s, x) => s + x.valor, 0)) } };
  const nomeMov = x => x.tipo === "cambio" ? `Câmbio ${M[x.moeda].n}` : x.tipo === "nico" ? `Câmbio ${x.quem || "Nico"}` : x.cat + (x.os ? ` OS ${x.os}` : "");

  /* ---------- leitura ---------- */
  const falha = e => { errLe = e.code || e.message || String(e); desenha() };
  function liga() {
    if (ligado) return; ligado = true;
    fsx().collection("cambioDia").orderBy("iso", "desc").limit(1).onSnapshot(s => {
      const n = s.docs[0] ? Object.assign({}, s.docs[0].data()) : null, mudou = JSON.stringify(n && [n.iso, n.em]) !== JSON.stringify(ULT && [ULT.iso, ULT.em]) || ULT === undefined; ULT = n;
      if (mudou) { offs.forEach(f => f()); offs = []; MOV = []; VEN = [];
        if (ULT) { offs.push(fsx().collection("cambioMov").where("iso", ">", ULT.iso).onSnapshot(q => { MOV = q.docs.map(d => Object.assign({ id: d.id }, d.data())); desenha() }, falha));
          offs.push(fsx().collection("lancamentos").where("caixaEm", ">", ULT.em).onSnapshot(q => { VEN = q.docs.map(d => Object.assign({ id: d.id }, d.data())).filter(r => r.dinheiro && r.venda === "ushuaia" && ["recebido", "diferente"].includes(r.caixaStatus)); desenha() }, falha)) }
        leDia() }
      desenha() }, falha);
  }
  async function leDia() { const d = dia(); DIAF = null; if (ULT && d <= ULT.iso) { try { const x = await fsx().doc("cambioDia/" + d).get(); if (dia() === d) DIAF = x.exists ? x.data() : null } catch (e) { return falha(e) } } desenha() }

  /* ---------- foto ---------- */
  const abreImg = src => new Promise((ok, no) => { const im = new Image(); im.onload = () => ok(im); im.onerror = no; im.src = src });
  function encolhe(im, lado, q) { const w = im.naturalWidth, h = im.naturalHeight, k = Math.min(1, lado / Math.max(w, h)), c = document.createElement("canvas"); c.width = Math.max(1, Math.round(w * k)); c.height = Math.max(1, Math.round(h * k)); const g = c.getContext("2d"); g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height); g.drawImage(im, 0, 0, c.width, c.height); return c.toDataURL("image/jpeg", q) }
  async function pegaFoto(f) {
    const alvo = F; if (!alvo || !f) return; alvo.fotoErr = ""; const u = URL.createObjectURL(f);
    try { const im = await abreImg(u); let q = .82, url = encolhe(im, 1500, q); while (url.length > 900000 && q > .3) { q -= .12; url = encolhe(im, 1300, q) } alvo.foto = url; alvo.mini = encolhe(im, 160, .6) } catch (e) { alvo.fotoErr = "Não consegui abrir essa foto. Tente em JPG ou tire de novo." }
    URL.revokeObjectURL(u); if (F === alvo) desenhaForm();
  }
  const leFoto = async id => { const d = await fsx().doc("cambioMov/" + id + "-FOTO").get(), f = d.exists && d.data().foto; return /^data:image\/jpeg;base64,/.test(f || "") ? f : "" };
  async function zoom(id) { const z = document.createElement("div"); z.className = "cx-zoom"; z.textContent = "Abrindo…"; z.onclick = () => z.remove(); document.body.appendChild(z); try { const f = await leFoto(id); if (!f) { z.textContent = "Não achei a foto."; return } z.textContent = ""; z.appendChild(Object.assign(new Image(), { src: f, alt: "Comprovante" })) } catch (e) { z.textContent = "Não consegui abrir a foto (" + (e.code || e.message || e) + ")." } }

  /* ---------- formulários ---------- */
  function abreForm(t) { F = { t, moeda: t === "cambio" ? "BRL" : "ARS", cat: "", v: {}, foto: "", mini: "", comp: "", err: "" }; certeza = ""; const c = ultTeste; F.v.cot = c.BRL || ""; EST.forEach(m => { F.v["n" + m] = c["n" + m] || "" }); if (t === "nico") { const r = retrato(); EST.forEach(m => { F.v["q" + m] = r && r.fim && r.fim[m] > 0 ? fmt(r.fim[m]) : "" }); F.v.quem = "Nico"; F.v.aut = "Vitor Barros" } desenha(); desenhaForm() }
  const inp = (k, rot, o) => `<label>${rot}<input class="pt-in" data-v="${k}" value="${esc(F.v[k] || "")}" autocomplete="off" ${o && o.txt ? "" : 'inputmode="decimal"'} ${o && o.ph ? `placeholder="${esc(o.ph)}"` : ""}></label>`;
  const chips = (k, l, at, rot) => `<div class="cb-ch" role="group" aria-label="${rot}">${l.map(([v, n]) => `<button type="button" data-ch="${k}" data-val="${v}" aria-pressed="${v === at}">${esc(n)}</button>`).join("")}</div>`;
  const nicoCalc = () => EST.reduce((s, m) => { const q = num(F.v["q" + m]), c = num(F.v["n" + m]); return s + (q > 0 && c > 0 ? q * c : 0) }, 0);
  function desenhaForm() {
    const w = $("#cbForm"); if (!w) return; if (!F) { w.innerHTML = ""; return }
    let h = "", tit = { cambio: "Novo câmbio", entrada: "Entrada", saida: "Saída", nico: "Trocar moeda por pesos" }[F.t];
    if (F.t === "cambio") h = `<div class="cb-l">O cliente entregou</div>${chips("moeda", ["BRL", "USD", "EUR", "PIXL", "PIXM"].map(m => [m, `${M[m].b} ${M[m].n}`]), F.moeda, "Moeda")}<div class="cb-g">${inp("valor", `Quanto (${M[F.moeda].s})`)}${inp("cot", "Cotação")}${inp("pesos", "Pesos entregues", { ph: "calcula sozinho" })}</div>`;
    else if (F.t === "nico") h = `<p class="hint" style="margin:0">Já vem com tudo o que tem no caixa. Mude se for trocar só uma parte.</p>${EST.map(m => `<div class="cb-g">${inp("q" + m, `${M[m].b} ${M[m].n} que saem`)}${inp("n" + m, "Cotação")}</div>`).join("")}<div class="cb-g">${inp("pesos", "🇦🇷 Pesos que entraram", { ph: "calcula sozinho" })}${inp("quem", "Trocou com", { txt: 1 })}${inp("aut", "Autorizado por", { txt: 1 })}</div>`;
    else { const s = F.t === "saida", os = COMOS.includes(F.cat); h = `<div class="cb-l">${s ? "Saiu para" : "Veio de"}</div>${chips("cat", (s ? SAI : ENT).map(c => [c, c]), F.cat, "Tipo")}<div class="cb-l">Moeda</div>${chips("moeda", FIS.map(m => [m, `${M[m].b} ${M[m].n}`]), F.moeda, "Moeda")}<div class="cb-g">${inp("valor", `Valor (${M[F.moeda].s})`)}${os ? inp("os", "Nº da OS") : ""}${inp("motivo", F.cat === "Vale" ? "Para quem" : os ? "Observação (se precisar)" : "Motivo", { txt: 1, ph: F.cat === "Compra" ? "ex.: papelaria para a San Martin" : "" })}</div>` }
    const compra = COMFOTO.includes(F.cat) && F.t === "saida", perg = F.t === "saida" && F.cat && !compra, ob = compra || (perg && F.comp === "sim"), cam = F.t !== "saida" || ob;
    w.innerHTML = `<div class="cb-form"><h3>${tit}</h3>${h}<div class="cb-calc" id="cbCalc"></div>
      ${perg ? `<div class="cb-l">Tem comprovante?</div>${chips("comp", [["sim", "Sim"], ["nao", "Não"]], F.comp, "Tem comprovante?")}` : ""}
      ${cam ? `<div class="cb-ft">${F.mini ? `<img src="${F.mini}" alt="Comprovante">` : ""}<label class="btn${ob && !F.foto ? " cb-ob" : ""}">📷 ${F.foto ? "Trocar o comprovante" : ob ? "Foto do comprovante (obrigatória)" : "Foto do comprovante"}<input type="file" accept="image/*" data-foto></label></div>` : ""}
      ${F.fotoErr ? `<div class="cx-err">${esc(F.fotoErr)}</div>` : ""}<div id="cbErr"></div><div class="cb-b"><button type="button" class="btn primary" data-salva>Salvar</button><button type="button" class="btn" data-fecha>Cancelar</button></div></div>`;
    calc(); mostraErro();
  }
  function calc() {
    const c = $("#cbCalc"); if (!c || !F) return; let t = "";
    if (F.t === "cambio") { const v = num(F.v.valor), k = num(F.v.cot); if (v > 0 && k > 0) t = `Entregar <b>AR$ ${fmt(num(F.v.pesos) > 0 ? num(F.v.pesos) : v * k)}</b>` }
    if (F.t === "nico") { const s = nicoCalc(), p = num(F.v.pesos); if (s) t = `Pela cotação: <b>AR$ ${fmt(s)}</b>${p > 0 && Math.abs(p - s) >= 1 ? ` · ${p < s ? "faltam" : "sobram"} <b>AR$ ${fmt(p - s)}</b>` : ""}` }
    c.innerHTML = t;
  }
  const mostraErro = () => { const e = $("#cbErr"); if (e) e.innerHTML = F && F.err ? `<div class="${certeza ? "pt-msg w" : "cx-err"}">${certeza ? "⚠️" : "⛔"} ${esc(F.err)}</div>` : ""; const b = $("[data-salva]"); if (b) { b.disabled = salvando; b.textContent = salvando ? "Salvando…" : certeza ? "Está certo, salvar assim" : "Salvar" } };
  // devolve o movimento pronto, ou {erro} (não salva) ou {confirma} (pede um segundo clique)
  function monta() {
    const v = F.v, av = [], r = retrato(); if (!r || r.fechado || r.vazio) return { erro: "Este dia já está fechado" }; let x;
    if (F.t === "cambio") {
      const q = num(v.valor), k = num(v.cot); if (!(q > 0)) return { erro: "Preencha quanto o cliente entregou" }; if (!(k > 0)) return { erro: "Preencha a cotação" };
      const p = num(v.pesos) > 0 ? num(v.pesos) : r2(q * k), u = num(ultTeste[F.moeda]); if (u > 0 && (k > u * 1.25 || k < u * .75)) av.push(`A cotação ${fmt(k)} está longe da última (${fmt(u)}). Veja se não trocou o valor pela cotação`);
      if (Math.abs(p - q * k) > Math.max(1, q * k * .02)) av.push(`Pela cotação seriam AR$ ${fmt(q * k)}`);
      x = { tipo: "cambio", moeda: F.moeda, valor: q, cot: k, pesos: p, ef: Object.assign({ ARS: -p }, EST.includes(F.moeda) ? { [F.moeda]: q } : {}) };
    } else if (F.t === "nico") {
      const it = {}, ef = {}; for (const m of EST) { const q = num(v["q" + m]), k = num(v["n" + m]); if (!(q > 0)) continue; if (!(k > 0)) return { erro: `Preencha a cotação: ${M[m].n}` }; it[m] = { v: q, cot: k }; ef[m] = -q }
      if (!Object.keys(it).length) return { erro: "Preencha pelo menos uma moeda" }; const s = r2(nicoCalc()), p = num(v.pesos) > 0 ? num(v.pesos) : s; if (Math.abs(p - s) >= 1) av.push(`Pela cotação seriam AR$ ${fmt(s)}, e você colocou AR$ ${fmt(p)}`);
      if (!(v.quem || "").trim()) return { erro: "Preencha com quem trocou" };
      ef.ARS = p; x = { tipo: "nico", itens: it, pesos: p, calculado: s, quem: v.quem.trim(), aut: (v.aut || "").trim(), ef };
    } else {
      const q = num(v.valor), s = F.t === "saida", mot = (v.motivo || "").trim(), os = COMOS.includes(F.cat) ? (v.os || "").trim() : ""; if (!F.cat) return { erro: s ? "Marque para que saiu" : "Marque de onde veio" }; if (!(q > 0)) return { erro: "Preencha o valor" };
      if (COMOS.includes(F.cat) ? !os : !mot && !["Rental", "Regaleria"].includes(F.cat)) return { erro: COMOS.includes(F.cat) ? "Preencha o número da OS" : F.cat === "Vale" ? "Preencha para quem foi o vale" : "Preencha o motivo" };
      if (s && COMFOTO.includes(F.cat)) { if (!F.foto) return { erro: "Compra precisa da foto do comprovante" } } else if (s && !F.comp) return { erro: "Marque se tem comprovante" }; else if (s && F.comp === "sim" && !F.foto) return { erro: "Coloque a foto do comprovante, ou marque Não" };
      if (os && r.linhas.some(y => y.auto && y.os === os && y.moeda === F.moeda && y.cat === F.cat)) av.push(`A OS ${os} já entrou sozinha hoje, pela aba Caixa`);
      x = { tipo: F.t, cat: F.cat, moeda: F.moeda, valor: q, os, motivo: mot, ef: { [F.moeda]: s ? -q : q } };
    }
    FIS.forEach(m => { if ((x.ef[m] || 0) < 0 && r2(r.fim[m] + x.ef[m]) < 0) av.push(`Vai ficar negativo: o caixa tem ${din(m, r.fim[m])}`) });
    return { x, confirma: av.length ? av.join(". ") + "." : "" };
  }
  async function salva() {
    if (salvando || !F) return; if (simula) { F.err = "Simulação: aqui nada é gravado."; certeza = ""; return mostraErro() } const o = monta(); F.err = ""; if (o.erro) { certeza = ""; F.err = o.erro; return mostraErro() }
    const chave = JSON.stringify(o.x); if (o.confirma && certeza !== chave) { certeza = chave; F.err = o.confirma; return mostraErro() }
    certeza = ""; salvando = true; mostraErro(); const f = F;
    try {
      const id = f.id || (f.id = Date.now().toString(36).toUpperCase() + Math.random().toString(36).slice(2, 6).toUpperCase());
      if (f.foto) await fsx().doc("cambioMov/" + id + "-FOTO").set({ uid: uid(), fotoDe: id, foto: f.foto });
      await fsx().doc("cambioMov/" + id).set(Object.assign({ iso: dia(), em: new Date().toISOString(), por: perfil().nome || "?", uid: uid(), temFoto: !!f.foto, mini: f.mini || "" }, o.x));
      if (f.t === "cambio") ultTeste[f.moeda] = f.v.cot; if (f.t === "nico") EST.forEach(m => { if (o.x.itens[m]) ultTeste["n" + m] = f.v["n" + m] }); guardaCot(); F = null;
    } catch (e) { f.err = "Não salvou: " + (e.message || e.code || e) + ". Tente de novo." }
    salvando = false; desenhaForm(); desenha();
  }
  async function apaga(id) { if (soVer()) return; try { await fsx().doc("cambioMov/" + id).update({ apagado: true, apagadoPor: perfil().nome || "?", apagadoEm: new Date().toISOString() }) } catch (e) { aviso = "Não excluiu: " + (e.message || e.code || e); desenha() } }

  /* ---------- abrir e fechar ---------- */
  async function abertura() {
    if (soVer() || !chefe()) return;
    const v = {}; for (const m of FIS) { const e = $(`[data-ab="${m}"]`), t = e.value.trim(), n = /^0+([.,]0+)?$/.test(t) ? 0 : num(t); if (!isFinite(n)) { aviso = `Preencha ${M[m].n}. Se não tem nada, coloque 0.`; return desenha() } v[m] = n }
    aviso = ""; const iso = mais(hoje(), -1); try { await fsx().doc("cambioDia/" + iso).set({ iso, abertura: true, fim: v, em: new Date().toISOString(), por: perfil().nome || "?", uid: uid() }) } catch (e) { aviso = "Não salvou: " + (e.message || e.code || e); desenha() }
  }
  async function fecha(comDif) {
    if (soVer()) return;
    const r = retrato(); if (salvando || !r || r.fechado || r.vazio) return; if (r.antes.length) { aviso = `Feche antes o dia ${br(r.antes[0])}.`; return desenha() } if (dia() > hoje()) return;
    let fim = r.fim, dif = null, obs = ""; if (comDif) { fim = {}; dif = {}; for (const m of FIS) { const e = $(`[data-ct="${m}"]`), t = e.value.trim(), n = !t ? r.fim[m] : /^0+([.,]0+)?$/.test(t) ? 0 : num(t); if (!isFinite(n)) { aviso = `Confira o valor de ${M[m].n}.`; return desenha() } fim[m] = n; dif[m] = r2(n - r.fim[m]) } obs = $("#cbObs").value.trim(); if (!FIS.some(m => dif[m])) { aviso = "Você não mudou nenhum valor. Se bate, use o botão verde."; return desenha() } if (!obs) { aviso = "Escreva o que aconteceu com a diferença."; return desenha() } }
    salvando = true; aviso = ""; desenha(); const lim = new Date(mais(r.iso, 1) + "T00:00:00").toISOString(), ag = new Date().toISOString();
    try { const rb = await fsx().collection("cambioMov").where("diaReaberto", "==", r.iso).get(), reab = rb.docs.map(d => d.data()).sort((a, b) => a.quando < b.quando ? -1 : 1).map(x => ({ por: x.por, aut: x.aut || "", quando: x.quando })); const doc = { reab, iso: r.iso, ini: r.ini, calculado: r.fim, fim, dif, obs, em: ag < lim ? ag : lim, por: perfil().nome || "?", uid: uid(), fechadoEm: ag, linhas: r.linhas.map(x => { const y = Object.assign({}, x); delete y.mini; delete y.uid; return y }) };
      await fsx().runTransaction(async tx => { const ref = fsx().doc("cambioDia/" + r.iso), d = await tx.get(ref); if (d.exists) throw { message: "outra pessoa já fechou este dia" }; tx.set(ref, doc) }); difer = false; slack = ""; slackErr = "" } catch (e) { aviso = "Não fechou: " + (e.message || e.code || e) }
    salvando = false; desenha();
  }
/* reabrir: o master direto; os outros gastam um código do master. Tudo numa transação: ou reabre e gasta o código, ou nada */
  async function reabre(txt) {
    const r = retrato(); if (soVer() || !r || !r.fechado || !ULT || ULT.iso !== r.iso) return; const c = String(txt || "").replace(/\D/g, ""), ag = new Date().toISOString(); codErr = "";
    if (!chefe() && c.length !== 6) { codErr = "O código tem 6 números."; return desenhaSemImg() }
    try {
      await fsx().runTransaction(async tx => {
        const rf = fsx().doc("cambioDia/" + r.iso), ra = chefe() ? null : fsx().doc("autorizacoes/" + c), a = ra ? await tx.get(ra) : null, f = await tx.get(rf), v = a && a.exists ? a.data() : null; if (!f.exists) throw { message: "este dia já foi reaberto" };
        if (ra) { if (!v || v.para !== "cambio" || !v.master) throw { message: "código inválido" }; if (v.usado) throw { message: "este código já foi usado" }; if (!(v.validoAte > Date.now())) throw { message: "este código venceu, peça outro" }; if (v.diaCambio !== r.iso) throw { message: `este código é para o dia ${br(v.diaCambio)}` };
          tx.update(ra, { usado: true, usadoPor: uid(), usadoNome: perfil().nome || "?", usadoEm: ag }); tx.set(fsx().doc("cambioMov/COD-" + r.iso), { codigo: c, por: perfil().nome || "?", quando: ag }) } // a regra do banco lê o código aqui para deixar reabrir
        tx.set(fsx().doc("cambioMov/REAB-" + r.iso + "-" + Date.parse(ag).toString(36)), { tipo: "reabriu", diaReaberto: r.iso, antes: f.data(), por: perfil().nome || "?", uid: uid(), aut: v ? v.criadoNome || "Vitor Barros" : perfil().nome || "?", codigo: ra ? c : "", quando: ag }); tx.delete(rf) });
      pedeCod = false; cod = null; slack = ""; slackErr = "" } catch (e) { codErr = "Não reabriu: " + (e.message || e.code || e) + "." }
    desenhaSemImg();
  }
  async function geraCod() {
    const r = retrato(); if (soVer() || !chefe() || !r || !r.fechado) return; cod = { iso: r.iso, st: "Gerando…" }; desenhaSemImg();
    try { for (let t = 0; t < 5; t++) { const n = String(100000 + (crypto.getRandomValues(new Uint32Array(1))[0] % 900000)), ref = fsx().doc("autorizacoes/" + n), ex = await ref.get(); if (ex.exists) continue;
        await ref.set({ para: "cambio", diaCambio: r.iso, criadoPor: uid(), criadoNome: perfil().nome || "", master: true, criadoEm: new Date().toISOString(), validoAte: Date.now() + 2 * 3600e3, usado: false }); cod = { iso: r.iso, n, st: "" }; return desenhaSemImg() } throw new Error("tente de novo") } catch (e) { cod = { iso: r.iso, st: "Não consegui gerar (" + (e.message || e.code || e) + ")." }; desenhaSemImg() }
  }
  const htmlCod = r => `${cod && cod.iso === r.iso ? `<div class="cb-cod">${cod.n ? `<b>${cod.n}</b><button type="button" class="btn sm" data-copcod>Copiar</button><span>Mande para o Pedro. Reabre só o dia ${br(r.iso)}, uma vez, e vence em 2 horas.</span>` : `<span>${esc(cod.st)}</span>`}</div>` : ""}${pedeCod ? `<div class="cb-cod"><span>🔒 Para reabrir, peça um código para o Vitor Barros.</span><input class="pt-in" id="cbCod" inputmode="numeric" maxlength="6" placeholder="6 números" autocomplete="off"><button type="button" class="btn primary" data-usacod>Reabrir</button></div>` : ""}${codErr ? `<div class="cx-err">⛔ ${esc(codErr)}</div>` : ""}`;

  /* ---------- mensagem e imagens do fechamento ---------- */
  const reabTxt = r => (r.reab || []).map(x => `Dia reaberto por ${x.por}${x.aut && x.aut !== x.por ? `, autorizado por ${x.aut}` : ""}, ${br(isoDe(new Date(x.quando)))} às ${hora(x.quando)}`);
  function mensagem(r) {
    const L = [`CAIXA CASA BARROS`, `${br(r.iso)} 🗓️`, "", "‼️ TINHA ‼️", ...EST.map(m => `${M[m].b} ${M[m].s} ${fmt(r.ini[m])}`), "", "‼️ ENTRADAS / RETIRADAS ‼️"];
    EST.forEach(m => { const l = r.linhas.filter(x => (x.ef || {})[m]), c = l.filter(x => x.tipo === "cambio").reduce((s, x) => s + x.ef[m], 0); L.push(`${M[m].b} ${M[m].s}`); if (c) L.push(`+ ${fmt(c)} Câmbio`); l.filter(x => x.tipo !== "cambio").forEach(x => L.push(`${x.ef[m] < 0 ? "−" : "+"} ${fmt(x.ef[m])} ${nomeMov(x)}${x.motivo && !x.os ? ": " + x.motivo : ""}`)); if (!l.length) L.push("0") });
    L.push("", "‼️ ATUAL (físico) ‼️", ...EST.map(m => `${M[m].b} ${M[m].s} ${fmt(r.fim[m])}`), "", "📲 PIX DE CÂMBIO", ...["PIXL", "PIXM"].map(k => { const p = pix(r.linhas, k); return `${M[k].n}: R$ ${fmt(p.v)}${p.n ? ` (${p.n})` : ""}` }));
    const t = pesosTot(r); L.push("", "🇦🇷 PESOS", `Inicial: ${fmt(r.ini.ARS)}`, `Entradas: ${fmt(t.e)}`, `Saídas: ${fmt(t.s)}`, `Câmbios: ${fmt(t.c)}`, `Final: ${fmt(r.fim.ARS)}`);
    r.linhas.filter(x => x.tipo === "nico").forEach(x => L.push("", `💰 CÂMBIO ${x.quem.toUpperCase()}${x.aut ? ` (autorizado por ${x.aut})` : ""}`, ...EST.filter(m => x.itens[m]).map(m => `${M[m].b} ${M[m].s} ${fmt(x.itens[m].v)} × ${fmt(x.itens[m].cot)}`), `Entrou: AR$ ${fmt(x.pesos)}`));
    if (r.dif) L.push("", "⚠️ DIFERENÇA NA CONTAGEM", ...FIS.filter(m => r.dif[m]).map(m => sinal(m, r.dif[m])), r.obs); reabTxt(r).forEach((t, i) => L.push(...(i ? [] : [""]), "♻️ " + t)); L.push("", `Fechado por ${r.por}, ${hora(r.fechadoEm)}`); return L.join("\n");
  }
  const pesosTot = r => { const o = { e: 0, s: 0, c: 0 }; r.linhas.forEach(x => { const v = (x.ef || {}).ARS || 0; if (x.tipo === "cambio") o.c -= v; else if (v > 0) o.e += v; else o.s -= v }); return o };
  const LG = 1080, corte = (g, t, w) => { t = String(t); if (g.measureText(t).width <= w) return t; while (t && g.measureText(t + "…").width > w) t = t.slice(0, -1); return t + "…" };
  function tela(h) { const c = document.createElement("canvas"); c.width = LG; c.height = h; const g = c.getContext("2d"); g.fillStyle = "#fff"; g.fillRect(0, 0, LG, h); g.textBaseline = "middle"; return { c, g } }
  const F1 = (g, p, b) => { g.font = `${b ? "700" : "400"} ${p}px system-ui,-apple-system,"Segoe UI",Roboto,Arial,sans-serif` };
  function topo(g, t, d) { g.fillStyle = "#14213d"; g.fillRect(0, 0, LG, 110); g.fillStyle = "#fff"; F1(g, 38, 1); g.textAlign = "left"; g.fillText(t, 40, 56); F1(g, 32); g.textAlign = "right"; g.fillText(d, LG - 40, 56); g.textAlign = "left" }
  // imagem 1: o dia inteiro, no lugar do print da planilha
  function imgDia(r) {
    const cam = r.linhas.filter(x => x.tipo === "cambio"), out = r.linhas.filter(x => x.tipo !== "cambio"), H = 46, sec = 74; const t = pesosTot(r);
    const linhasOut = out.flatMap(x => FIS.filter(m => (x.ef || {})[m]).map(m => [hora(x.em), nomeMov(x) + (x.motivo ? " · " + x.motivo : ""), sinal(m, x.ef[m]), x.ef[m] < 0]));
    const alt = 110 + 30 + 150 + 30 + sec + H * 4 + 20 + sec + H * (1 + Math.max(1, cam.length)) + 20 + 84 + sec + H * Math.max(1, linhasOut.length) + 40 + (r.dif ? 90 : 0) + 60; const { c, g } = tela(alt); topo(g, "Caixa de câmbio · Ushuaia", br(r.iso)); let y = 140;
    const bx = [["Inicial", r.ini.ARS], ["Entradas", t.e], ["Saídas", -t.s], ["Câmbios", -t.c], ["Final", r.fim.ARS]], bw = (LG - 80 - 4 * 12) / 5; bx.forEach(([n, v], i) => { const x = 40 + i * (bw + 12), f = i === 4; g.fillStyle = f ? "#237804" : "#f0f2f5"; g.fillRect(x, y, bw, 150); g.fillStyle = f ? "#fff" : "#555"; F1(g, 24); g.fillText(n, x + 14, y + 40); g.fillStyle = f ? "#fff" : "#111"; let p = 32; F1(g, p, 1); const s = (v < 0 ? "− " : "") + fmt(v); while (g.measureText(s).width > bw - 28 && p > 16) F1(g, --p, 1); g.fillText(s, x + 14, y + 92); g.fillStyle = f ? "#fff" : "#777"; F1(g, 18); g.fillText("pesos", x + 14, y + 126) }); y += 180;
    const tit = s => { g.fillStyle = "#14213d"; F1(g, 30, 1); g.fillText(s, 40, y + 40); y += sec };
    const row = (cs, xs, o) => { o = o || {}; if (o.bg) { g.fillStyle = o.bg; g.fillRect(40, y, LG - 80, H) } cs.forEach((s, i) => { const [x, al, w] = xs[i]; F1(g, 25, o.b || (o.bi && o.bi.includes(i))); g.fillStyle = (o.cor && o.cor[i]) || "#111"; g.textAlign = al; g.fillText(corte(g, s, w), x, y + H / 2); g.textAlign = "left" }); g.strokeStyle = "#e3e5e8"; g.beginPath(); g.moveTo(40, y + H); g.lineTo(LG - 40, y + H); g.stroke(); y += H };
    tit("Dinheiro estrangeiro no caixa"); const X4 = [[56, "left", 250], [470, "right", 180], [660, "right", 180], [850, "right", 180], [LG - 56, "right", 180]]; row(["", "Tinha", "Entrou", "Saiu", "Ficou"], X4, { b: 1, bg: "#f0f2f5" });
    EST.forEach(m => { const e = r.linhas.reduce((s, x) => s + Math.max(0, (x.ef || {})[m] || 0), 0), s = r.linhas.reduce((a, x) => a + Math.max(0, -((x.ef || {})[m] || 0)), 0); row([M[m].n + " (" + M[m].s + ")", fmt(r.ini[m]), fmt(e), fmt(s), fmt(r.fim[m])], X4, { bi: [4] }) }); y += 20;
    tit(`Câmbios do dia (${cam.length})`); const XC = [[56, "left", 80], [150, "left", 300], [620, "right", 170], [790, "right", 150], [LG - 56, "right", 220]]; row(["Hora", "Recebido em", "Valor", "Cotação", "Pesos"], XC, { b: 1, bg: "#f0f2f5" }); cam.length ? cam.forEach(x => row([hora(x.em), M[x.moeda].n, `${M[x.moeda].s} ${fmt(x.valor)}`, fmt(x.cot), fmt(x.pesos)], XC)) : row(["", "Nenhum câmbio", "", "", ""], XC); y += 20;
    g.fillStyle = "#e6f7f3"; g.fillRect(40, y, LG - 80, 64); g.fillStyle = "#111"; F1(g, 26, 1); g.fillText(`Pix Luiz: R$ ${fmt(pix(r.linhas, "PIXL").v)}`, 60, y + 32); g.fillText(`Pix Mário: R$ ${fmt(pix(r.linhas, "PIXM").v)}`, 560, y + 32); y += 84;
    tit("Entradas e saídas"); const XO = [[56, "left", 80], [150, "left", 610], [LG - 56, "right", 260]]; linhasOut.length ? linhasOut.forEach(([a, b, d, neg]) => row([a, b, d], XO, { bi: [2], cor: ["#777", "#111", neg ? "#cf1322" : "#237804"] })) : row(["", "Nenhuma", ""], XO); y += 40;
    if (r.dif) { g.fillStyle = "#fff1f0"; g.fillRect(40, y - 10, LG - 80, 70); g.fillStyle = "#a8071a"; F1(g, 24, 1); g.fillText(corte(g, `Diferença na contagem: ${FIS.filter(m => r.dif[m]).map(m => sinal(m, r.dif[m])).join(", ")} · ${r.obs}`, LG - 120), 60, y + 25); y += 80 }
    g.fillStyle = "#777"; F1(g, 22); g.fillText(`Fechado por ${r.por}, ${br(isoDe(new Date(r.fechadoEm)))} às ${hora(r.fechadoEm)}`, 40, alt - 32); return c;
  }
  // imagem 2 em diante: só as retiradas que têm comprovante, 4 por imagem
  async function imgSaidas(r) {
    const s = r.linhas.filter(x => x.tipo === "saida" && x.temFoto), out = [], CW = (LG - 100) / 2, CH = 760; if (!s.length) return out; const pgs = Math.ceil(s.length / 4);
    for (let p = 0; p < pgs; p++) { const l = s.slice(p * 4, p * 4 + 4), { c, g } = tela(130 + Math.ceil(l.length / 2) * (CH + 20)); topo(g, `Retiradas do dia${pgs > 1 ? ` (${p + 1} de ${pgs})` : ""}`, br(r.iso));
      for (let i = 0; i < l.length; i++) { const x = l[i], X = 40 + (i % 2) * (CW + 20), Y = 130 + Math.floor(i / 2) * (CH + 20); g.strokeStyle = "#d0d4da"; g.lineWidth = 2; g.strokeRect(X, Y, CW, CH); g.fillStyle = "#cf1322"; F1(g, 34, 1); g.fillText(sinal(x.moeda, -x.valor), X + 18, Y + 36); g.fillStyle = "#111"; F1(g, 25, 1); g.fillText(corte(g, nomeMov(x), CW - 36), X + 18, Y + 78); F1(g, 23); g.fillStyle = "#555"; g.fillText(corte(g, x.motivo || "", CW - 36), X + 18, Y + 112);
        const fy = Y + 138, fh = CH - 152; let src = ""; if (x.temFoto) src = await leFoto(x.id); if (src) { const im = await abreImg(src), k = Math.min((CW - 24) / im.naturalWidth, fh / im.naturalHeight), w = im.naturalWidth * k, h = im.naturalHeight * k; g.drawImage(im, X + (CW - w) / 2, fy + (fh - h) / 2, w, h) } else { g.fillStyle = "#f5f5f5"; g.fillRect(X + 12, fy, CW - 24, fh); g.fillStyle = "#888"; g.textAlign = "center"; F1(g, 26, 1); g.fillText("Foto não encontrada", X + CW / 2, fy + fh / 2); g.textAlign = "left" } }
      out.push(c) }
    return out;
  }
  const blob = c => new Promise((ok, no) => c.toBlob(b => b ? ok(b) : no(new Error("a imagem não foi criada")), "image/jpeg", .9));
  const imagens = async r => [imgDia(r), ...await imgSaidas(r)];
  async function verImagens() {
    const r = retrato(), w = $("#cbImgs"); if (!r || !r.fechado || !w) return; w.innerHTML = `<p class="hint">Montando…</p>`;
    try { const cs = await imagens(r); w.innerHTML = ""; for (let i = 0; i < cs.length; i++) { const u = URL.createObjectURL(await blob(cs[i])), n = `caixa-cambio-${r.iso}-${i + 1}.jpg`; w.insertAdjacentHTML("beforeend", `<figure><img src="${u}" alt="${i ? "Retiradas com comprovante" : "Fechamento do dia"}"><a class="btn sm" href="${u}" download="${n}">Baixar</a></figure>`) } } catch (e) { w.innerHTML = `<div class="cx-err">Não consegui montar as imagens (${esc(e.message || e.code || e)}).</div>` }
  }
  async function mandaSlack() {
    if (!slackJa()) return;
    if (soVer()) return; const r = retrato(); if (!r || !r.fechado || slack === "indo") return; slack = "indo"; slackErr = ""; desenha();
    try { const cs = await imagens(r), msg = mensagem(r), v = Date.parse(r.fechadoEm).toString(36).toUpperCase();
      for (let i = 0; i < cs.length; i++) { const fd = new FormData(); fd.append("codigo", `CX-${r.iso}-${v}-${i + 1}`); fd.append("legenda", i ? `Retiradas do dia ${br(r.iso)}, com os comprovantes${cs.length > 2 ? ` (${i} de ${cs.length - 1})` : ""}` : msg); fd.append("token", await firebase.auth().currentUser.getIdToken()); fd.append("foto", await blob(cs[i]), `caixa-cambio-${r.iso}-${i + 1}.jpg`);
        const ctl = new AbortController(), tm = setTimeout(() => ctl.abort(), 60000); let j; try { j = await (await fetch(SLACK_URL, { method: "POST", body: fd, signal: ctl.signal })).json() } finally { clearTimeout(tm) } if (!j || !j.ok) throw new Error((j && j.erro) || "o Slack não respondeu") }
      slack = "ok" } catch (e) { slack = ""; slackErr = e.name === "AbortError" || e instanceof TypeError || e instanceof SyntaxError ? "Não tive resposta do Slack. Pode clicar de novo: o que já chegou não repete." : "Não mandou: " + (e.message || e) }
    desenha();
  }

  /* ---------- mês ---------- */
  async function leMes() {
    const m = $("#cbMes").value || hoje().slice(0, 7); MES = { m, carregando: true }; desenha();
    try { const q = await fsx().collection("cambioDia").where("iso", ">=", m + "-01").where("iso", "<=", m + "-31").get(); const ds = q.docs.map(d => d.data()).filter(d => !d.abertura), ab = {}; vivos().filter(x => x.iso.startsWith(m)).forEach(x => { (ab[x.iso] = ab[x.iso] || { iso: x.iso, linhas: [], aberto: true }).linhas.push(x) }); MES = { m, dias: ds.concat(Object.values(ab)).sort((a, b) => a.iso < b.iso ? 1 : -1) } } catch (e) { MES = { m, erro: e.code || e.message || String(e) } } desenha();
  }
  function htmlMes() {
    if (!MES || MES.carregando) return `<p class="hint">Carregando…</p>`; if (MES.erro) return `<div class="pt-msg x">Não consegui ler o mês (${esc(MES.erro)}).</div>`; const l = MES.dias.flatMap(d => d.linhas); if (!l.length) return `<p class="hint">Nada lançado neste mês.</p>`;
    const cam = l.filter(x => x.tipo === "cambio"), cats = {}; l.filter(x => x.tipo === "entrada" || x.tipo === "saida").forEach(x => { const k = x.tipo + "|" + x.cat + "|" + x.moeda; cats[k] = (cats[k] || 0) + x.valor });
    return `<h3 class="cx-h">Câmbios</h3><div class="cb-tw"><table class="cb-t"><thead><tr><th>Recebido em</th><th>Câmbios</th><th>Total</th><th>Cotação média</th><th>Pesos</th></tr></thead><tbody>${["BRL", "USD", "EUR", "PIXL", "PIXM"].map(m => { const a = cam.filter(x => x.moeda === m), v = a.reduce((s, x) => s + x.valor, 0), p = a.reduce((s, x) => s + x.pesos, 0); return `<tr><td>${M[m].b} ${M[m].n}</td><td>${a.length}</td><td><b>${din(m, v)}</b></td><td>${v ? fmt(p / v) : "–"}</td><td>${fmt(p)}</td></tr>` }).join("")}</tbody></table></div>
      <h3 class="cx-h">Entradas e saídas</h3><div class="cb-tw"><table class="cb-t"><tbody>${Object.keys(cats).sort().map(k => { const [t, c, m] = k.split("|"); return `<tr><td>${t === "saida" ? "Saída" : "Entrada"}</td><td>${esc(c)}</td><td class="${t === "saida" ? "cb-no" : "cb-ok"}">${sinal(m, t === "saida" ? -cats[k] : cats[k])}</td></tr>` }).join("") || "<tr><td>Nenhuma</td></tr>"}</tbody></table></div>
      <h3 class="cx-h">Pix por dia</h3><div class="cb-tw"><table class="cb-t"><thead><tr><th>Dia</th><th>Pix Luiz</th><th>Pix Mário</th></tr></thead><tbody>${MES.dias.map(d => [d, pix(d.linhas, "PIXL"), pix(d.linhas, "PIXM")]).filter(x => x[1].n || x[2].n).map(([d, a, b]) => `<tr><td>${br(d.iso)}${d.aberto ? " (aberto)" : ""}</td><td>R$ ${fmt(a.v)}</td><td>R$ ${fmt(b.v)}</td></tr>`).join("") || `<tr><td colspan="3">Nenhum Pix</td></tr>`}</tbody></table></div>`;
  }

  /* ---------- tela ---------- */
  function linha(x, livre) {
    const det = x.tipo === "cambio" ? `${din(x.moeda, x.valor)} × ${fmt(x.cot)}` : x.tipo === "nico" ? EST.filter(m => x.itens[m]).map(m => `${din(m, x.itens[m].v)} × ${fmt(x.itens[m].cot)}`).join(" · ") : esc(x.motivo || ""), ef = FIS.filter(m => (x.ef || {})[m]);
    return `<article class="cb-i"><div class="cb-ho">${hora(x.em)}</div><div><b>${esc(nomeMov(x))}</b>${x.auto ? ` <span class="cb-au">veio do Caixa</span>` : ""}<div class="cb-de">${x.tipo === "entrada" || x.tipo === "saida" ? det : esc(det)}</div></div><div class="cb-ef">${ef.map(m => `<span class="${x.ef[m] < 0 ? "cb-no" : "cb-ok"}">${sinal(m, x.ef[m])}</span>`).join("")}${x.tipo === "cambio" && M[x.moeda].b === "📲" ? `<span class="cb-px">+ R$ ${fmt(x.valor)} no Pix</span>` : ""}</div><div class="cb-ac">${x.temFoto ? `<button type="button" data-ft="${esc(x.id)}" aria-label="Ver comprovante">📎</button>` : ""}${livre && !x.auto ? `<button type="button" data-del="${esc(x.id)}">${conf === x.id ? "Excluir mesmo?" : "Excluir"}</button>` : ""}</div></article>`;
  }
  function desenha() {
    const w = $("#cbCorpo"); if (!w) return; const keep = [...w.querySelectorAll("[data-ab],[data-ct],#cbObs,#cbCod")].map(e => ({ s: e.id ? "#" + e.id : e.dataset.ab ? `[data-ab="${e.dataset.ab}"]` : `[data-ct="${e.dataset.ct}"]`, v: e.value, f: e === document.activeElement }));
    document.querySelectorAll("#cbV button").forEach(b => b.setAttribute("aria-pressed", String(b.dataset.vista === vista))); $("#cbDiaL").hidden = vista !== "dia"; $("#cbMesL").hidden = vista !== "mes"; const av = aviso ? `<div class="pt-msg x">${esc(aviso)}</div>` : ""; $("#cbForm").hidden = vista !== "dia";
    if (errLe) { w.innerHTML = `<div class="pt-msg x">Não consegui ler o câmbio (${esc(errLe)}).</div>`; return } if (ULT === undefined) { w.innerHTML = `<p class="hint">Carregando…</p>`; return }
    if (!ULT && !chefe()) { w.innerHTML = `<p class="hint">O caixa de câmbio ainda não começou. Quem coloca o valor inicial é o Vitor Barros.</p>`; return }
    if (!ULT) { w.innerHTML = `<div class="cb-form"><h3>Para começar: quanto tem no caixa agora?</h3><p class="hint" style="margin:0">Só precisa fazer isso uma vez. Depois, cada dia começa com o final do dia anterior.</p><div class="cb-g">${FIS.map(m => `<label>${M[m].b} ${M[m].n}<input class="pt-in" data-ab="${m}" inputmode="decimal" autocomplete="off"></label>`).join("")}</div>${av}<div class="cb-b"><button type="button" class="btn primary" data-abre>Começar</button></div></div>` }
    else if (vista === "mes") w.innerHTML = htmlMes();
    else { const r = retrato();
      if (r.vazio) w.innerHTML = `<p class="hint">${r.abertura ? "O controle no portal começou no dia seguinte a este." : "Nenhum caixa fechado neste dia."}</p>`;
      else { const livre = !r.fechado, pl = pix(r.linhas, "PIXL"), pm = pix(r.linhas, "PIXM"), t = pesosTot(r), ult = r.fechado && ULT.iso === r.iso;
        w.innerHTML = `${r.antes && r.antes.length ? `<div class="pt-msg w">O dia ${br(r.antes[0])} ainda não foi fechado.</div>` : ""}<div class="cb-sal"><div class="cb-m g"><span>🇦🇷 Pesos no caixa</span><b>${fmt(r.fim.ARS)}</b><small>Inicial ${fmt(r.ini.ARS)} · Entrou ${fmt(t.e)} · Saiu ${fmt(t.s)} · Câmbios ${fmt(t.c)}</small></div>${EST.map(m => `<div class="cb-m"><span>${M[m].b} ${M[m].n}</span><b>${M[m].s} ${r.fim[m] < 0 ? "− " : ""}${fmt(r.fim[m])}</b><small>Tinha ${fmt(r.ini[m])}</small></div>`).join("")}<div class="cb-m p"><span>📲 Pix Luiz no dia</span><b>R$ ${fmt(pl.v)}</b><small>${pl.n} câmbio(s)</small></div><div class="cb-m p"><span>📲 Pix Mário no dia</span><b>R$ ${fmt(pm.v)}</b><small>${pm.n} câmbio(s)</small></div></div>
          ${livre && !F ? `<div class="cb-b cb-n"><button type="button" class="btn primary" data-novo="cambio">💱 Novo câmbio</button><button type="button" class="btn" data-novo="entrada">＋ Entrada</button><button type="button" class="btn" data-novo="saida">− Saída</button><button type="button" class="btn" data-novo="nico">🔄 Trocar moeda por pesos</button></div>` : ""}
          <h3 class="cx-h">Movimento do dia</h3>${r.linhas.length ? r.linhas.slice().reverse().map(x => linha(x, livre)).join("") : `<p class="hint">Nada lançado ainda.</p>`}${av}
          ${livre ? dia() > hoje() ? "" : `<div class="cb-fe"><h3>Fechar o dia</h3><p class="hint" style="margin:0">Conte o dinheiro e compare: ${FIS.map(m => `<b>${din(m, r.fim[m])}</b>`).join(" · ")}</p>${difer ? `<div class="cb-g">${FIS.map(m => `<label>${M[m].b} ${M[m].n} contados<input class="pt-in" data-ct="${m}" inputmode="decimal" autocomplete="off" placeholder="${fmt(r.fim[m])}"></label>`).join("")}</div><label class="cb-ob2">O que aconteceu<input class="pt-in" id="cbObs" autocomplete="off"></label><div class="cb-b"><button type="button" class="btn primary" data-fdif>Fechar com a diferença</button><button type="button" class="btn" data-nodif>Voltar</button></div>` : `<div class="cb-b"><button type="button" class="btn cb-vd" data-fok${salvando ? " disabled" : ""}>${salvando ? "Fechando…" : "✓ Contei e bate: fechar o dia"}</button><button type="button" class="btn" data-dif>Tem diferença</button></div>`}</div>`
          : `<div class="cb-fe"><h3>✓ Dia fechado</h3><p class="hint" style="margin:0">Por ${esc(r.por)}, ${br(isoDe(new Date(r.fechadoEm)))} às ${hora(r.fechadoEm)}${r.dif ? `<br><b class="cb-no">Diferença: ${FIS.filter(m => r.dif[m]).map(m => sinal(m, r.dif[m])).join(", ")}</b> · ${esc(r.obs)}` : ""}${reabTxt(r).map(t => `<br>♻️ ${esc(t)}`).join("")}</p><div class="cb-b"><button type="button" class="btn cb-sl" data-slack${slack || !slackJa() ? " disabled" : ""}>${!slackJa() ? "🔒 Slack a partir de janeiro" : slack === "indo" ? "Mandando…" : slack === "ok" ? "Mandado para o Slack ✓" : "Mandar para o Slack"}</button><button type="button" class="btn" data-copia>Copiar mensagem</button><button type="button" class="btn" data-imgs>Ver imagens</button>${ult ? `<button type="button" class="btn ghost" data-reabre>${conf === "reabre" ? "Reabrir mesmo?" : chefe() ? "Reabrir o dia" : "🔒 Reabrir o dia"}</button>${chefe() ? `<button type="button" class="btn ghost" data-gera>🔑 Código para reabrir</button>` : ""}` : ""}</div>${ult ? htmlCod(r) : ""}${slackErr ? `<div class="cx-err">⛔ ${esc(slackErr)}</div>` : ""}${slackJa() ? "" : `<p class="hint" style="margin:0">Até 31/12, mande no grupo do WhatsApp: clique em <b>Copiar mensagem</b> e cole no grupo. Depois clique em <b>Ver imagens</b>, baixe e mande junto.</p>`}<div id="cbImgs" class="cb-im"></div></div>`}` } }
    keep.forEach(k => { const e = w.querySelector(k.s); if (e) { e.value = k.v; if (k.f) e.focus() } });
  }
  let tmConf; const pede = k => { if (conf === k) { conf = ""; return true } conf = k; clearTimeout(tmConf); tmConf = setTimeout(() => { conf = ""; desenhaSemImg() }, 4000); desenhaSemImg(); return false };
  // não apaga as imagens já montadas quando só muda um botão
  const desenhaSemImg = () => { const o = $("#cbImgs"); desenha(); const n = $("#cbImgs"); if (o && n && o.children.length) n.replaceWith(o) };

  function init(sim) {
    simula = sim || null; const w = $("#ptCambioWrap"); if (!w || w.dataset.ok || !pode()) return; w.dataset.ok = "1";
    w.innerHTML = `<style>
      .cb-sal{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:10px;margin:4px 0 16px}.cb-m{border:1px solid var(--rule);border-radius:12px;padding:12px 14px;background:var(--surface);min-width:0}.cb-m span{font-size:12.5px;color:var(--muted)}.cb-m b{display:block;font-size:20px;font-variant-numeric:tabular-nums;margin:3px 0}.cb-m small{font-size:12px;color:var(--muted);line-height:1.4;display:block}.cb-m.g{grid-column:1/-1;border-left:5px solid #389e0d}.cb-m.g b{font-size:30px}.cb-m.p{background:var(--surface-2)}
      .cb-b{display:flex;flex-wrap:wrap;gap:8px}.cb-b .btn{padding:10px 15px;font-size:14px}.cb-n{margin-bottom:8px}.cb-vd{background:#389e0d;border-color:#389e0d;color:#fff;font-weight:700}.cb-sl{background:#e6007a;border-color:#e6007a;color:#fff;font-weight:700}.cb-b .btn:disabled{opacity:.55}
      .cb-form,.cb-fe{display:grid;gap:12px;border:1px solid var(--rule);border-radius:12px;padding:16px;background:var(--surface-2);margin:10px 0}.cb-form h3,.cb-fe h3{margin:0;font-size:16px}.cb-g{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:10px}.cb-g label,.cb-ob2{display:grid;gap:4px;font-size:12.5px;color:var(--muted)}.cb-l{font-size:12.5px;color:var(--muted);margin-bottom:-6px}
      .cb-ch,#cbV{display:flex;flex-wrap:wrap;gap:6px}.cb-ch button,#cbV button{font:inherit;font-size:13.5px;padding:8px 13px;border-radius:999px;border:1px solid var(--rule);background:var(--surface);color:var(--ink);cursor:pointer}.cb-ch button[aria-pressed="true"],#cbV button[aria-pressed="true"]{background:var(--ink);color:var(--surface);border-color:var(--ink)}
      .cb-calc:empty{display:none}.cb-calc{font-size:16px}.cb-ft{display:flex;gap:10px;align-items:center}.cb-ft img{width:64px;height:64px;object-fit:cover;border-radius:8px}.cb-ft label{position:relative}.cb-ft input{position:absolute;width:1px;height:1px;opacity:0}.cb-ob{border-color:#cf1322;color:#cf1322}
      .cb-i{display:grid;grid-template-columns:48px minmax(0,1fr) auto auto;gap:10px;align-items:center;border-bottom:1px solid var(--rule);padding:10px 2px;font-size:14px}.cb-ho,.cb-de{color:var(--muted);font-size:13px}.cb-de{overflow-wrap:anywhere}.cb-ef{display:grid;justify-items:end;font-weight:700;font-variant-numeric:tabular-nums;white-space:nowrap}.cb-px{font-weight:400;font-size:12.5px;color:var(--muted)}.cb-ac{display:flex;gap:4px}.cb-ac button{font:inherit;font-size:12.5px;border:0;background:none;color:var(--accent);cursor:pointer;padding:6px}.cb-au{font-size:11.5px;color:var(--muted);border:1px solid var(--rule);border-radius:999px;padding:1px 7px;white-space:nowrap}
      .cb-ok{color:#237804}.cb-no{color:#cf1322}.cb-tw{overflow-x:auto}.cb-t{width:100%;border-collapse:collapse;font-size:14px;font-variant-numeric:tabular-nums}.cb-t th{font-size:12px;color:var(--muted);font-weight:500}.cb-t th,.cb-t td{text-align:right;padding:8px;border-bottom:1px solid var(--rule);white-space:nowrap}.cb-t th:first-child,.cb-t td:first-child{text-align:left}
      .cb-cod{display:flex;flex-wrap:wrap;gap:10px;align-items:center;font-size:13.5px}.cb-cod b{font-size:26px;letter-spacing:.12em;font-variant-numeric:tabular-nums}.cb-cod .pt-in{width:130px}
      .cb-im{display:grid;grid-template-columns:repeat(auto-fill,minmax(230px,1fr));gap:12px}.cb-im:empty{display:none}.cb-im figure{margin:0;display:grid;gap:6px;justify-items:start;align-content:start}.cb-im img{width:100%;border:1px solid var(--rule);border-radius:8px}
      @media (max-width:600px){.cb-sal{grid-template-columns:1fr 1fr}.cb-m{padding:10px 12px}.cb-i{grid-template-columns:42px minmax(0,1fr) auto}.cb-ac{grid-column:2/-1}}
      @media (prefers-color-scheme:dark){:root:not([data-theme="light"]) .cb-ok{color:#95de64}:root:not([data-theme="light"]) .cb-no,:root:not([data-theme="light"]) .cb-ob{color:#ff7875}}
    </style><section class="pane"><div class="pane-h"><h2>Câmbio Ushuaia</h2></div><div class="sec">
      <div class="cx-top"><div id="cbV" role="group" aria-label="Ver"><button type="button" data-vista="dia">Dia</button><button type="button" data-vista="mes">Mês</button></div><label id="cbDiaL">Dia<input type="date" id="cbDia" class="pt-in" value="${hoje()}" max="${hoje()}"></label><label id="cbMesL" hidden>Mês<input type="month" id="cbMes" class="pt-in" value="${hoje().slice(0, 7)}"></label></div>
      <div id="cbForm"></div><div id="cbCorpo"></div></div></section>`;
    $("#cbDia").addEventListener("change", () => { F = null; aviso = ""; difer = false; pedeCod = false; codErr = "";  slack = ""; slackErr = ""; desenhaForm(); leDia() }); $("#cbMes").addEventListener("change", leMes);
    w.addEventListener("input", e => { const k = e.target.dataset.v; if (k && F) { F.v[k] = e.target.value; if (certeza) { certeza = ""; F.err = ""; mostraErro() } calc() } });
    w.addEventListener("change", e => { if (e.target.matches("[data-foto]")) pegaFoto(e.target.files[0]) });
    w.addEventListener("keydown", e => { if (e.key === "Enter" && e.target.dataset.v) salva() });
    w.addEventListener("click", async e => { const b = e.target.closest("button"); if (!b) return; const d = b.dataset; if (d.novo) { abreForm(d.novo); const p = $("#cbForm"); p.scrollIntoView({ block: "center" }); const i = p.querySelector("input:not([type=file])"); if (i && d.novo === "cambio") i.focus(); return }
      if (d.ch) { F[d.ch] = d.val; if (F.comp === "nao" && !COMFOTO.includes(F.cat)) { F.foto = ""; F.mini = ""; F.fotoErr = "" } certeza = ""; F.err = ""; if (F.t === "cambio") F.v.cot = ultTeste[d.val] || (d.val.startsWith("PIX") ? ultTeste.BRL : "") || ""; return desenhaForm() } if ("salva" in d) return salva(); if ("fecha" in d) { F = null; desenhaForm(); return desenha() }
      if (d.vista) { vista = d.vista; if (vista === "mes") return leMes(); return desenha() } if ("abre" in d) return abertura(); if (d.ft) return zoom(d.ft); if (d.del) { if (pede(d.del)) apaga(d.del); return }
      if ("fok" in d) return fecha(false); if ("dif" in d) { difer = true; aviso = ""; return desenha() } if ("nodif" in d) { difer = false; aviso = ""; return desenha() } if ("fdif" in d) return fecha(true); if ("reabre" in d) { if (!chefe()) { pedeCod = !pedeCod; codErr = ""; desenhaSemImg(); const i = $("#cbCod"); if (i) i.focus(); return } if (pede("reabre")) reabre(""); return } if ("gera" in d) return geraCod(); if ("copcod" in d) { try { await navigator.clipboard.writeText(cod.n); b.textContent = "Copiado ✓" } catch (x) {} return } if ("usacod" in d) return reabre($("#cbCod").value);
      if ("imgs" in d) return verImagens(); if ("slack" in d) return mandaSlack(); if ("copia" in d) { try { await navigator.clipboard.writeText(mensagem(retrato())); b.textContent = "Copiado ✓" } catch (x) { b.textContent = "Não copiou" } } });
    const nav = document.querySelector('.pt-sub [data-sub="cambio"]'); if (nav) nav.addEventListener("click", liga); desenha();
  }
  window.__cambioInit = init;
  // a aba Caixa pergunta aqui se a aprovação já entrou num dia fechado do câmbio (aí não dá mais para desfazer)
  window.__cambioFechou = r => !!(pode() && ULT && !ULT.abertura && r && r.venda === "ushuaia" && r.caixaEm && r.caixaEm <= ULT.em);
})();
