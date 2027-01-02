/* Portal do vendedor — aba Financeiro: contas a pagar do Brasil e da Argentina (substitui a planilha mensal).
   Quem preenche coloca as contas; só o master dá baixa ("Paguei").
   finConta/<id>  uma conta: local (BR | AR), moeda, forn, hist, valor, venc (dia), mes (AAAA-MM do vencimento), st (aberta | paga | apagada), prio, espera, cat, lugar (só AR).
                  Na baixa: pgEm (dia), mesPg, valorPg, banco, baixaPor, baixaEm. As contas vindas da planilha têm origem "planilha" e o id sai do próprio conteúdo: trazer de novo não repete.
   finFoto/<id>   a foto do comprovante (local + foto).
   finCfg/<local> bancos já usados e a categoria de cada fornecedor.
   Nada da empresa fica escrito neste arquivo: nomes, bancos e valores ficam só no banco de dados, com regra própria. */
(() => {
  const $ = (s, r) => (r || document).querySelector(s);
  const esc = t => String(t == null ? "" : t).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const pad = n => String(n).padStart(2, "0"), r2 = n => Math.round((n || 0) * 100) / 100, som = (l, f) => r2(l.reduce((a, x) => a + (f(x) || 0), 0));
  const num = s => { s = String(s || "").replace(/[^\d.,]/g, ""); if (!s) return NaN; if (/,\d{1,2}$/.test(s)) s = s.replace(/\./g, "").replace(",", "."); else if (!/^\d+\.\d{1,2}$/.test(s)) s = s.replace(/[.,]/g, ""); return parseFloat(s) };
  const fmt = n => r2(n).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const isoDe = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`, hoje = () => isoDe(new Date()), br = i => i ? i.split("-").reverse().join("/") : "";
  const mais = (iso, n) => { const [a, m, d] = iso.split("-").map(Number); return isoDe(new Date(a, m - 1, d + n)) };
  const maisMes = (iso, n) => { const [a, m, d] = iso.split("-").map(Number), u = new Date(a, m + n, 0).getDate(), x = new Date(a, m - 1 + n, Math.min(d, u)); return isoDe(x) };
  const SEM = ["domingo", "segunda", "terça", "quarta", "quinta", "sexta", "sábado"], semana = iso => { const [a, m, d] = iso.split("-").map(Number); return SEM[new Date(a, m - 1, d).getDay()] };
  const norm = s => String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase().replace(/\s+/g, " ").trim();
  const fsx = () => firebase.firestore(), perfil = () => (window.BRUSH && window.BRUSH.perfil) || {}, uid = () => { try { return firebase.auth().currentUser.uid } catch (e) { return "" } };
  const agora = () => new Date().toISOString(), eu = () => perfil().nome || "?", novoId = () => Date.now().toString(36).toUpperCase() + Math.random().toString(36).slice(2, 7).toUpperCase();
  const LIBFIN = false; // false = só o master vê. Na liberação, o campo "fin" do cadastro (brasil | argentina | todos) diz quem preenche cada lado
  const chefe = () => !!perfil().master, podeL = l => chefe() || (LIBFIN && [l === "BR" ? "brasil" : "argentina", "todos"].includes(perfil().fin));
  const LOC = { BR: { n: "🇧🇷 Brasil", s: "R$", m: "BRL" }, AR: { n: "🇦🇷 Argentina", s: "AR$", m: "ARS" } }, LUG = { ushuaia: "Ushuaia", calafate: "El Calafate" };
  const CATS = ["Folha e funcionários", "Sócios", "Impostos", "Empréstimos e acordos", "Devoluções a clientes", "Processos judiciais", "Comissões de agências", "Companhias aéreas", "Hotéis e passeios", "Aluguel e condomínio", "Plano de saúde e seguros", "Água, luz e telefone", "Sistemas e informática", "Marketing", "Serviços de terceiros", "Despesas do dia a dia", "Outros"], SEMC = "Sem categoria";
  // palpite só quando o texto é claro; o resto fica "Sem categoria" até alguém escolher
  const PAL = [["Processos judiciais", /CONDENACAO|JUDICIAL|\bPROCESSO\b/], ["Devoluções a clientes", /DEVOLU/], ["Comissões de agências", /COMISS(AO|OES)/], ["Sócios", /DISTRIBUICAO DE LUCRO|PRO.?LABORE|RETIRADA (DE )?LUCRO|\bSOCI[OA]\b/], ["Folha e funcionários", /\bFGTS\b|FOLHA (SALARIAL|DE PAG)|\bSALARI|FERIAS|RESCIS|\bVA E VT\b|\bVA\/VT\b|13. ?SALARIO|HORAS? EXTRA|PREMI(O|AD|ACAO)|BENEFICIO VA|ADIANTAMENTO FUNCIONARIO|VALE ALIMENTACAO|ADMISSIONAL/], ["Impostos", /DOCUMENTO DE ARRECADA|\bDARF\b|\bINSS\b|IMPOSTO|PREFEITURA|SIMPLES NACIONAL/],
    ["Plano de saúde e seguros", /\bSAUDE\b|ODONTO|SEGURO/], ["Empréstimos e acordos", /EMPRESTIMO|ACORDO|FINANCIAMENTO|CONSORCIO/], ["Companhias aéreas", /LINHAS AEREAS|PASSAGEM AEREA|PASSAGENS AEREAS/], ["Aluguel e condomínio", /ALUGUEL|CONDOMINIO|IMOBILIARIA|LOCACAO DE SALA/], ["Água, luz e telefone", /ENERGIA|DISTRIBUICAO DE EN|TELEFON|TELECOM|INTERNET|SANEAMENTO/], ["Sistemas e informática", /INFORMATICA|SOFTWARE|SISTEMA|LICENCA DE USO/], ["Serviços de terceiros", /PRESTA(DOR|DORA|CAO) DE SERVICO|SERVICOS? PRESTADOS?/], ["Marketing", /MARKETING|TRAFEGO PAGO|ANUNCIO|PUBLICIDADE/]];
  const catDe = x => { if (x.cat) return x.cat; const c = (CFG.cats || {})[norm(x.forn)]; if (c) return c; const t = norm(x.hist + " " + x.forn), p = PAL.find(k => k[1].test(t)); return p ? p[0] : SEMC };

  let loc = "BR", CFG = {}, AB = null, PG = null, RES = null, offs = [], vista = "pagar", filtro = "", mes = "", busca = "", sel = new Set(), err = "", ok = "", D = null, ocupado = false, conf = "", imp = null, todos = false, ligado = false;
  const S = () => LOC[loc].s, din = v => `${S()} ${fmt(v)}`, mesAtual = () => hoje().slice(0, 7), NM = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"], nomeMes = m => `${NM[+m.slice(5) - 1]} de ${m.slice(0, 4)}`;
  const ordem = (a, b) => (b.prio ? 1 : 0) - (a.prio ? 1 : 0) || (a.venc < b.venc ? -1 : a.venc > b.venc ? 1 : 0) || b.valor - a.valor;
  const falha = e => { err = e.code === "permission-denied" ? "O banco de dados não liberou esta parte para você." : "Deu erro: " + (e.message || e.code || e) + "."; desenha() };
  const col = () => fsx().collection("finConta"), lst = q => q.docs.map(d => Object.assign({ id: d.id }, d.data()));

  /* ---------- leitura ---------- */
  function liga() {
    offs.forEach(f => f()); offs = []; AB = null; CFG = {}; PG = RES = null; sel.clear(); const l = loc;
    offs.push(col().where("local", "==", l).where("st", "==", "aberta").onSnapshot(q => { if (l !== loc) return; AB = lst(q); const ids = new Set(AB.map(x => x.id)); sel.forEach(i => ids.has(i) || sel.delete(i)); desenha() }, falha));
    offs.push(fsx().doc("finCfg/" + l).onSnapshot(d => { if (l !== loc) return; CFG = d.exists ? d.data() : {}; desenha() }, falha));
    desenha(); if (vista !== "pagar") leMes();
  }
  async function leMes() {
    const l = loc, m = mes || (mes = mesAtual()); PG = RES = null; desenha();
    try { const a = await col().where("local", "==", l).where("mesPg", "==", m).get(); if (l !== loc || m !== mes) return; PG = lst(a).filter(x => x.st === "paga").sort((x, y) => x.pgEm < y.pgEm ? 1 : x.pgEm > y.pgEm ? -1 : 0); desenha() } catch (e) { falha(e) }
  }

  /* ---------- foto do comprovante ---------- */
  const abreImg = src => new Promise((s, n) => { const im = new Image(); im.onload = () => s(im); im.onerror = n; im.src = src });
  function encolhe(im, lado, q) { const w = im.naturalWidth, h = im.naturalHeight, k = Math.min(1, lado / Math.max(w, h)), c = document.createElement("canvas"); c.width = Math.max(1, Math.round(w * k)); c.height = Math.max(1, Math.round(h * k)); const g = c.getContext("2d"); g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height); g.drawImage(im, 0, 0, c.width, c.height); return c.toDataURL("image/jpeg", q) }
  async function pegaFoto(f) { const u = URL.createObjectURL(f); try { const im = await abreImg(u); let q = .82, url = encolhe(im, 1500, q); while (url.length > 900000 && q > .3) { q -= .12; url = encolhe(im, 1300, q) } return url } finally { URL.revokeObjectURL(u) } }
  async function zoom(id) { const z = document.createElement("div"); z.className = "cx-zoom"; z.textContent = "Abrindo…"; z.onclick = () => z.remove(); document.body.appendChild(z); try { const d = await fsx().doc("finFoto/" + id).get(), f = d.exists && d.data().foto; if (!/^data:image\/jpeg;base64,/.test(f || "")) { z.textContent = "Não achei a foto."; return } z.textContent = ""; const i = new Image(); i.alt = "Comprovante"; i.src = f; z.appendChild(i) } catch (e) { z.textContent = "Não consegui abrir a foto." } }

  /* ---------- janela: conta nova, editar e dar baixa ---------- */
  const opt = (l, v) => l.map(x => { const [a, b] = Array.isArray(x) ? x : [x, x]; return `<option value="${esc(a)}"${a === v ? " selected" : ""}>${esc(b)}</option>` }).join("");
  function abreConta(x) {
    D = { t: x ? "edita" : "nova", x: x || null }; x = x || { forn: "", hist: "", valor: "", venc: hoje() };
    const nomes = [...new Set([...(AB || []).map(y => y.forn), ...Object.values(CFG.nomes || {})])].sort();
    mostra(`<h3>${D.x ? "Editar conta" : "Nova conta a pagar"}</h3>
      <label>Fornecedor<input class="pt-in" id="fnForn" list="fnFl" autocomplete="off" value="${esc(x.forn)}"><datalist id="fnFl">${nomes.map(n => `<option value="${esc(n)}">`).join("")}</datalist></label>
      <label>Do que é (e a chave Pix, se tiver)<textarea class="pt-in" id="fnHist" rows="3">${esc(x.hist)}</textarea></label>
      <div class="fn-g"><label>Valor (${S()})<input class="pt-in" id="fnVal" inputmode="decimal" autocomplete="off" value="${x.valor === "" ? "" : fmt(x.valor)}"></label><label>Vencimento<input class="pt-in" type="date" id="fnVenc" value="${x.venc}"></label></div>
      <div class="fn-g"><label>Categoria<select class="pt-in" id="fnCat">${opt([["", D.x && !x.cat && catDe(x) !== SEMC ? `Automática (${catDe(x)})` : "Automática"], ...CATS], x.cat || "")}</select></label>${loc === "AR" ? `<label>Lugar<select class="pt-in" id="fnLug">${opt([["", "escolha…"], ["ushuaia", "Ushuaia"], ["calafate", "El Calafate"]], x.lugar || "")}</select></label>` : ""}</div>
      ${D.x ? "" : `<div class="fn-g"><label>Repete?<select class="pt-in" id="fnRep"><option value="">Não, é só esta</option><option value="fixa">Conta fixa, todo mês</option><option value="parc">Parcelada</option></select></label><label id="fnNL" hidden><span id="fnNT"></span><input class="pt-in" id="fnN" type="number" min="2" max="60" inputmode="numeric" value="12"></label></div>`}
      <div class="fn-ck"><label><input type="checkbox" id="fnPrio"${x.prio ? " checked" : ""}> ⭐ Prioridade</label><label><input type="checkbox" id="fnEsp"${x.espera ? " checked" : ""}> ⏸ Deixar em espera</label></div>
      <div class="cx-err" id="fnErr" role="alert"></div><div class="fn-b"><button type="button" class="btn primary" data-salva>Salvar</button><button type="button" class="btn" data-fecha>Cancelar</button>${D.x ? `<button type="button" class="btn ghost danger" data-apaga style="margin-left:auto">Excluir</button>` : ""}</div>`);
  }
  function abreBaixa(l) {
    if (!chefe() || !l.length) return; D = { t: "baixa", l, foto: "" }; const um = l.length === 1 && l[0];
    mostra(`<h3>${um ? esc(um.forn) : `Dar baixa em ${l.length} contas`}</h3>${um ? `<p class="fn-h">${esc(um.hist)}</p>` : `<ul class="fn-ul">${l.map(x => `<li><span>${esc(x.forn)}</span><b>${din(x.valor)}</b></li>`).join("")}</ul>`}
      <div class="fn-tot">${din(som(l, x => x.valor))}</div>
      <div class="fn-g">${um ? `<label>Valor pago (${S()})<input class="pt-in" id="fnVp" inputmode="decimal" autocomplete="off" value="${fmt(um.valor)}"></label>` : ""}<label>Dia do pagamento<input class="pt-in" type="date" id="fnDp" value="${hoje()}" max="${hoje()}"></label><label>Pago com (banco ou conta)<input class="pt-in" id="fnBk" list="fnBl" autocomplete="off" value="${esc(CFG.ultBanco || "")}"><datalist id="fnBl">${(CFG.bancos || []).map(b => `<option value="${esc(b)}">`).join("")}</datalist></label></div>
      ${um ? `<label class="fn-ft btn"><span id="fnFt">📷 Foto do comprovante (se quiser)</span><input type="file" accept="image/*" id="fnFoto"></label>` : ""}
      <div class="cx-err" id="fnErr" role="alert"></div><div class="fn-b"><button type="button" class="btn fn-vd" data-confirma>✓ Confirmar que paguei</button><button type="button" class="btn" data-fecha>Cancelar</button></div>`);
  }
  function mostra(h) { const d = $("#fnDlg"); d.innerHTML = h; if (!d.open) d.showModal(); conf = ""; ocupado = false }
  const fecha = () => { D = null; const d = $("#fnDlg"); if (d.open) d.close() }, erro = t => { const e = $("#fnErr"); if (e) e.textContent = t ? "⛔ " + t : "" };
  const trava = (b, t) => { ocupado = !!t; if (b) { b.disabled = !!t; if (t) { b.dataset.o = b.textContent; b.textContent = t } else if (b.dataset.o) b.textContent = b.dataset.o } };
  const lote = async ops => { for (let i = 0; i < ops.length; i += 400) { const b = fsx().batch(); ops.slice(i, i + 400).forEach(f => f(b)); await b.commit() } };

  async function salvaConta(b) {
    if (ocupado || !D) return; const d = D, forn = $("#fnForn").value.trim(), hist = $("#fnHist").value.trim(), valor = num($("#fnVal").value), venc = $("#fnVenc").value, cat = $("#fnCat").value, lugar = $("#fnLug") ? $("#fnLug").value : "", rep = $("#fnRep") ? $("#fnRep").value : "", n = rep ? Math.floor(+$("#fnN").value) : 1;
    if (!forn) return erro("Preencha o fornecedor."); if (!(valor > 0)) return erro("Preencha o valor."); if (!/^20\d\d-\d\d-\d\d$/.test(venc)) return erro("Confira o vencimento."); if (loc === "AR" && !lugar) return erro("Escolha Ushuaia ou El Calafate."); if (rep && !(n >= 2 && n <= 60)) return erro("Coloque um número de meses entre 2 e 60.");
    const igual = d.t === "nova" && (AB || []).find(x => norm(x.forn) === norm(forn) && x.valor === r2(valor) && x.venc.slice(0, 7) === venc.slice(0, 7)); if (igual && !d.okIgual) { d.okIgual = true; return erro(`Já tem uma conta igual em aberto, para ${br(igual.venc)}. Se for outra mesmo, clique em Salvar de novo.`) }
    erro(""); trava(b, "Salvando…"); const base = { forn, hist, valor: r2(valor), cat, prio: $("#fnPrio").checked, espera: $("#fnEsp").checked }; if (loc === "AR") base.lugar = lugar;
    try {
      if (d.t === "edita") await col().doc(d.x.id).update(Object.assign(base, { venc, mes: venc.slice(0, 7), mexido: true, editPor: eu(), editEm: agora() }));
      else { const g = novoId(); await lote(Array.from({ length: n }, (_, i) => { const v = maisMes(venc, i), o = Object.assign({}, base, { local: loc, moeda: LOC[loc].m, st: "aberta", venc: v, mes: v.slice(0, 7), por: eu(), uid: uid(), em: agora() }); if (rep) Object.assign(o, { grupo: g, rep }); if (rep === "parc") o.parc = `${i + 1}/${n}`; if (i) o.prio = false; return w => w.set(col().doc(g + "-" + pad(i + 1)), o) })) }
      fecha(); ok = d.t === "edita" ? "Conta atualizada." : n > 1 ? `Pronto: ${n} contas criadas, uma por mês.` : "Conta criada."; desenha();
    } catch (e) { trava(b, ""); erro("Não salvou: " + (e.message || e.code || e) + ".") }
  }
  async function salvaBaixa(b) {
    if (ocupado || !D || !chefe()) return; const d = D, um = d.l.length === 1, dia = $("#fnDp").value, banco = $("#fnBk").value.trim().toUpperCase(), vp = um ? num($("#fnVp").value) : 0;
    if (!dia || dia > hoje()) return erro("Confira o dia do pagamento."); if (!banco) return erro("Preencha com qual banco ou conta você pagou."); if (um && !(vp > 0)) return erro("Confira o valor pago."); if (d.lendo) return erro("Espere a foto terminar de carregar.");
    erro(""); trava(b, "Salvando…"); const q = agora();
    try {
      if (d.foto) await fsx().doc("finFoto/" + d.l[0].id).set({ local: loc, foto: d.foto, uid: uid(), em: q });
      await lote([...d.l.map(x => w => w.update(col().doc(x.id), { st: "paga", pgEm: dia, mesPg: dia.slice(0, 7), valorPg: um ? r2(vp) : x.valor, banco, temFoto: !!d.foto, baixaPor: eu(), baixaEm: q })), w => w.set(fsx().doc("finCfg/" + loc), { ultBanco: banco, bancos: [...new Set([...(CFG.bancos || []), banco])] }, { merge: true })]);
      sel.clear(); fecha(); ok = um ? `Baixa dada: ${d.l[0].forn}, ${din(vp)}.` : `Baixa dada em ${d.l.length} contas, ${din(som(d.l, x => x.valor))}.`; desenha();
    } catch (e) { trava(b, ""); erro("Não deu baixa: " + (e.message || e.code || e) + ".") }
  }
  async function desfaz(id) { if (!chefe()) return; try { await col().doc(id).update({ st: "aberta", mesPg: "", pgEm: "", valorPg: 0, banco: "", mexido: true, desfeitoPor: eu(), desfeitoEm: agora() }); ok = "Baixa desfeita: a conta voltou para A pagar."; leMes() } catch (e) { falha(e) } }
  async function guardaCat(forn, cat) { try { await fsx().doc("finCfg/" + loc).set({ cats: { [norm(forn)]: cat } }, { merge: true }) } catch (e) { falha(e) } }

  /* ---------- trazer da planilha (.xlsx), lida aqui no navegador ---------- */
  async function abreZip(buf) {
    const dv = new DataView(buf), u8 = new Uint8Array(buf), td = new TextDecoder(); let p = buf.byteLength - 22; while (p >= 0 && dv.getUint32(p, true) !== 0x06054b50) p--; if (p < 0) throw new Error("este arquivo não é uma planilha do Excel (.xlsx)");
    const n = dv.getUint16(p + 10, true), M = {}; let o = dv.getUint32(p + 16, true);
    for (let i = 0; i < n; i++) { const nl = dv.getUint16(o + 28, true); M[td.decode(u8.subarray(o + 46, o + 46 + nl))] = { m: dv.getUint16(o + 10, true), t: dv.getUint32(o + 20, true), l: dv.getUint32(o + 42, true) }; o += 46 + nl + dv.getUint16(o + 30, true) + dv.getUint16(o + 32, true) }
    return async nome => { const f = M[nome.replace(/^\//, "")]; if (!f) return null; const i = f.l + 30 + dv.getUint16(f.l + 26, true) + dv.getUint16(f.l + 28, true), d = u8.subarray(i, i + f.t); const t = f.m ? await new Response(new Blob([d]).stream().pipeThrough(new DecompressionStream("deflate-raw"))).text() : td.decode(d); return new DOMParser().parseFromString(t, "application/xml") };
  }
  const tg = (n, t) => [...n.getElementsByTagNameNS("*", t)], dataXl = v => { const d = new Date(Math.round((v - 25569) * 864e5)); return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}` };
  const hash = s => { let a = 0xdeadbeef, b = 0x41c6ce57; for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); a = Math.imul(a ^ c, 2654435761); b = Math.imul(b ^ c, 1597334677) } a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909); b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909); return (4294967296 * (2097151 & b) + (a >>> 0)).toString(36).toUpperCase() };
  async function lePlanilha(file) {
    const le = await abreZip(await file.arrayBuffer()), wb = await le("xl/workbook.xml"), rl = await le("xl/_rels/workbook.xml.rels"); if (!wb || !rl) throw new Error("este arquivo não é uma planilha do Excel (.xlsx)"); const ss = await le("xl/sharedStrings.xml");
    const STR = ss ? tg(ss, "si").map(s => tg(s, "t").filter(t => t.parentNode.localName !== "rPh").map(t => t.textContent).join("")) : [], ALVO = {}; tg(rl, "Relationship").forEach(r => { ALVO[r.getAttribute("Id")] = r.getAttribute("Target") });
    const MES = NM.map(norm), contas = [], meses = [], cont = {};
    for (const sh of tg(wb, "sheet")) {
      const nome = norm(sh.getAttribute("name")); if (/MODELO|COPIA/.test(nome)) continue; const im = MES.findIndex(m => nome.includes(m)); if (im < 0) continue; const ya = (nome.match(/20\d\d/) || ["2026"])[0];
      const rid = sh.getAttribute("r:id") || sh.getAttributeNS("http://schemas.openxmlformats.org/officeDocument/2006/relationships", "id"), a = ALVO[rid], x = a && await le(a.startsWith("/") ? a : "xl/" + a); if (!x) continue;
      const M = { mes: `${ya}-${pad(im + 1)}`, n: 0, aberto: 0, pago: 0, fora: 0, sv: 0 }; let venc = "";
      for (const row of tg(x, "row")) {
        const c = {}; tg(row, "c").forEach(k => { const L = k.getAttribute("r").replace(/\d+/g, ""); if (!"EFGHJK".includes(L) || L.length > 1) return; const t = k.getAttribute("t"), v = tg(k, "v")[0]; if (t === "inlineStr") c[L] = tg(k, "t").map(z => z.textContent).join(""); else if (v && t !== "e") c[L] = t === "s" ? STR[+v.textContent] : t === "str" ? v.textContent : +v.textContent });
        const e = String(c.E == null ? "" : c.E).trim(), ne = norm(e), dd = ne.match(/^DIA (\d{1,2}) ?[\/.\-] ?(\d{1,2})/); if (dd) { const mm = +dd[2], y = +ya + (im === 11 && mm === 1 ? 1 : im === 0 && mm === 12 ? -1 : 0); venc = `${y}-${pad(mm)}-${pad(dd[1])}`; continue }
        if (!venc || /^FORNECEDOR/.test(ne) || /^TOTAL (PENDENTE|PAGO|GERAL|DO DIA)/.test(ne)) continue; const hist = String(c.F == null ? "" : c.F).trim(); if (!e && !hist) continue;
        const valor = typeof c.G === "number" ? r2(c.G) : num(c.G) || 0, sit = norm(c.H); if (!valor && !sit) continue; if (!valor) M.sv++;
        const ch = [loc, venc, norm(e), norm(hist), valor].join("|"), k = cont[ch] = (cont[ch] || 0) + 1, o = { id: "PL-" + hash(ch) + (k > 1 ? "-" + k : ""), local: loc, moeda: LOC[loc].m, forn: e || "(sem nome)", hist, valor, venc, mes: venc.slice(0, 7), prio: sit === "PRIORIDADE", espera: sit === "STAND BY", cat: "", st: "aberta", origem: "planilha", aba: M.mes };
        if (sit === "EXCLUIR") { M.fora++; o.st = "apagada" } else if (sit === "PAGO") { const j = typeof c.J === "number" ? dataXl(c.J) : "", bom = j >= "2026-01-01" && j <= hoje(), pg = bom ? j : venc; Object.assign(o, { st: "paga", pgEm: pg, mesPg: pg.slice(0, 7), valorPg: valor, banco: String(c.K == null ? "" : c.K).trim().toUpperCase(), baixaPor: "planilha" }); if (!bom) o.semData = true; M.pago = r2(M.pago + valor); M.n++ } else { M.aberto = r2(M.aberto + valor); M.n++ }
        contas.push(o);
      }
      if (M.n || M.fora) meses.push(M);
    }
    if (!contas.length) throw new Error("não achei os dias (DIA 01/01…) nesta planilha"); return { contas, meses };
  }
  // compara com o que já está no portal: o que foi baixado, mudado ou excluído aqui nunca é desfeito pela planilha
  async function preparaImp(file) {
    imp = { st: "lendo" }; ok = err = ""; desenha(); const l = loc;
    try {
      const P = await lePlanilha(file), ja = {}; lst(await col().where("local", "==", l).where("origem", "==", "planilha").get()).forEach(x => { ja[x.id] = x }); if (l !== loc) return;
      const novas = P.contas.filter(x => !ja[x.id] && x.st !== "apagada"), muda = [], tem = new Set(P.contas.map(x => x.id)), ab = new Set(P.meses.map(m => m.mes));
      P.contas.forEach(x => { const y = ja[x.id]; if (!y || y.st !== "aberta" || y.mexido) return; if (x.st !== "aberta" || x.prio !== !!y.prio || x.espera !== !!y.espera) muda.push(x) });
      const some = Object.values(ja).filter(y => y.st === "aberta" && !y.mexido && ab.has(y.aba) && !tem.has(y.id)); imp = { st: "ver", P, novas, muda, some };
    } catch (e) { imp = null; err = "Não consegui ler a planilha: " + (e.message || e) + "." } desenha();
  }
  async function confirmaImp() {
    if (!imp || imp.st !== "ver") return; const I = imp, q = agora(); imp = Object.assign({}, I, { st: "gravando" }); desenha();
    try {
      const bancos = [...new Set([...(CFG.bancos || []), ...I.P.contas.map(x => x.banco).filter(Boolean)])].sort(), nomes = {}; I.P.contas.forEach(x => { nomes[norm(x.forn).replace(/[.~*/[\]]/g, " ")] = x.forn }); const sem = x => { const o = Object.assign({}, x); delete o.id; return o };
      await lote([...I.novas.map(x => w => w.set(col().doc(x.id), Object.assign(sem(x), { por: eu(), uid: uid(), em: q }))), ...I.muda.map(x => w => w.set(col().doc(x.id), Object.assign(x.st === "aberta" ? { prio: x.prio, espera: x.espera } : x.st === "paga" ? { st: "paga", pgEm: x.pgEm, mesPg: x.mesPg, valorPg: x.valorPg, banco: x.banco, baixaPor: "planilha" } : { st: "apagada" }, { editEm: q }), { merge: true })), ...I.some.map(x => w => w.update(col().doc(x.id), { st: "apagada", editPor: "planilha", editEm: q })), w => w.set(fsx().doc("finCfg/" + loc), { bancos, nomes, ultImp: q }, { merge: true })]);
      imp = null; ok = `Planilha trazida: ${I.novas.length} contas novas, ${I.muda.length} atualizadas${I.some.length ? `, ${I.some.length} retiradas` : ""}.`; if (vista !== "pagar") leMes(); else desenha();
    } catch (e) { imp = I; err = "Não terminou de trazer: " + (e.message || e.code || e) + ". Pode clicar de novo, não repete."; desenha() }
  }

  /* ---------- telas ---------- */
  const FILT = () => { const h = hoje(), s = mais(h, 7), v = (AB || []).filter(x => !x.espera); return [["atras", "Atrasadas", v.filter(x => x.venc < h)], ["hoje", "Vence hoje", v.filter(x => x.venc === h)], ["sem", "Próximos 7 dias", v.filter(x => x.venc > h && x.venc <= s)], ["tudo", "Tudo em aberto", v]] };
  const acha = l => { const t = norm(busca); return t ? l.filter(x => norm(`${x.forn} ${x.hist} ${catDe(x)} ${x.banco || ""} ${fmt(x.valor)}`).includes(t)) : l };
  const tags = x => `${x.prio ? `<span class="fn-tg p">⭐ Prioridade</span>` : ""}${x.parc ? `<span class="fn-tg">${esc(x.parc)}</span>` : x.rep === "fixa" ? `<span class="fn-tg">Conta fixa</span>` : ""}${x.lugar ? `<span class="fn-tg">${esc(LUG[x.lugar] || "")}</span>` : ""}`;
  const linha = x => { const h = hoje(), at = x.venc < h; return `<article class="fn-i${sel.has(x.id) ? " on" : ""}">${chefe() ? `<input type="checkbox" data-sel="${esc(x.id)}" aria-label="Selecionar ${esc(x.forn)}"${sel.has(x.id) ? " checked" : ""}>` : ""}<div class="fn-c"><b>${esc(x.forn)}</b> ${tags(x)}<div class="fn-h">${esc(x.hist)}</div><div class="fn-m${at && !x.espera ? " at" : ""}">${at ? "Venceu" : "Vence"} ${br(x.venc)}, ${semana(x.venc)} · <span>${esc(catDe(x))}</span></div></div><div class="fn-v">${din(x.valor)}</div><div class="fn-a">${chefe() ? `<button type="button" class="btn fn-vd" data-pg="${esc(x.id)}">Paguei</button>` : ""}<button type="button" class="btn ghost" data-ed="${esc(x.id)}">Editar</button></div></article>` };
  function htmlPagar() {
    if (!AB) return `<p class="hint">Carregando…</p>`; if (!AB.length) return `<p class="hint">Nenhuma conta em aberto aqui. ${chefe() && loc === "BR" ? "Clique em Nova conta ou em Trazer da planilha." : "Clique em Nova conta."}</p>`;
    const F = FILT(), esp = AB.filter(x => x.espera), f = filtro || (F[1][2].length ? "hoje" : F[0][2].length ? "atras" : "tudo"), at = busca ? [0, 0, AB] : F.find(x => x[0] === f), l = acha(at[2]).sort(ordem), lim = todos ? 1e9 : 60;
    return `<div class="fn-cs">${F.map(([k, n, v]) => `<button type="button" data-f="${k}" aria-pressed="${!busca && k === f}" class="${k}"><span>${n}</span><b>${din(som(v, x => x.valor))}</b><small>${v.length} conta${v.length === 1 ? "" : "s"}</small></button>`).join("")}</div>
      ${l.length ? l.slice(0, lim).map(linha).join("") : `<p class="hint">${busca ? "Não achei nenhuma conta com isso." : "Nenhuma conta aqui. 👍"}</p>`}${l.length > lim ? `<button type="button" class="btn" data-todos style="margin-top:12px">Ver as outras ${l.length - lim}</button>` : ""}
      ${!busca && esp.length ? `<details class="fn-dt"><summary>⏸ Em espera (${esp.length}) · ${din(som(esp, x => x.valor))}</summary>${esp.sort(ordem).map(linha).join("")}</details>` : ""}`;
  }
  function htmlPagas() {
    if (!PG) return `<p class="hint">Carregando…</p>`; const l = acha(PG); let d = "";
    return `<p class="fn-tot">${din(som(l, x => x.valorPg))} <small>em ${l.length} pagamento${l.length === 1 ? "" : "s"}</small></p>${l.map(x => `${x.pgEm !== d ? `<h3 class="cx-h">${br(d = x.pgEm)}, ${semana(x.pgEm)} · ${din(som(l.filter(y => y.pgEm === x.pgEm), y => y.valorPg))}</h3>` : ""}<article class="fn-i pg"><div class="fn-c"><b>${esc(x.forn)}</b> ${tags(x)}<div class="fn-h">${esc(x.hist)}</div><div class="fn-m">${esc(x.banco || "sem banco")} · Vencia ${br(x.venc)}${x.semData ? " · dia do pagamento não estava na planilha" : ""}${x.valorPg !== x.valor ? ` · a conta era ${din(x.valor)}` : ""}</div></div><div class="fn-v">${din(x.valorPg)}</div><div class="fn-a">${x.temFoto ? `<button type="button" class="btn ghost" data-ft="${esc(x.id)}">📎 Ver</button>` : ""}${chefe() ? `<button type="button" class="btn ghost" data-dz="${esc(x.id)}">${conf === "dz" + x.id ? "Desfazer mesmo?" : "Desfazer"}</button>` : ""}</div></article>`).join("") || `<p class="hint">Nada pago neste mês.</p>`}`;
  }
  function htmlResumo() {
    if (!PG || !AB) return `<p class="hint">Carregando…</p>`; const ab = AB.filter(x => x.mes === mes), G = {}, T = (x, k, v) => { const c = catDe(x), g = G[c] = G[c] || { pg: 0, ab: 0, f: {} }, n = norm(x.forn), f = g.f[n] = g.f[n] || { n: x.forn, pg: 0, ab: 0 }; g[k] = r2(g[k] + v); f[k] = r2(f[k] + v) }; PG.forEach(x => T(x, "pg", x.valorPg)); ab.forEach(x => T(x, "ab", x.valor));
    const tp = som(PG, x => x.valorPg), ta = som(ab, x => x.valor), L = Object.entries(G).sort((a, b) => (b[0] === SEMC) - (a[0] === SEMC) || b[1].pg + b[1].ab - a[1].pg - a[1].ab), B = {}; PG.forEach(x => { const k = x.banco || "sem banco"; B[k] = r2((B[k] || 0) + x.valorPg) });
    return `<div class="fn-cs"><div><span>Pago no mês</span><b>${din(tp)}</b></div><div><span>Ainda em aberto do mês</span><b>${din(ta)}</b></div></div><h3 class="cx-h">Para onde foi o dinheiro</h3><p class="hint" style="margin:0 0 8px">Clique na categoria para ver os fornecedores. Mudando a categoria de um fornecedor, muda em todos os meses.</p>
      ${L.map(([c, g]) => `<details class="fn-ct" data-c="${esc(c)}"${abertas.has(c) ? " open" : ""}><summary><span>${c === SEMC ? "❔ " : ""}${esc(c)}</span><span class="r">${din(g.pg)}${g.ab ? `<small>+ ${din(g.ab)} em aberto</small>` : ""}</span><i style="width:${Math.round(100 * (g.pg + g.ab) / Math.max(1, ...L.map(z => z[1].pg + z[1].ab)))}%"></i></summary>${abertas.has(c) ? Object.values(g.f).sort((a, b) => b.pg + b.ab - a.pg - a.ab).map(f => `<div class="fn-fo"><span>${esc(f.n)}</span><span class="r">${din(r2(f.pg + f.ab))}</span><select class="pt-in" data-cf="${esc(f.n)}" aria-label="Categoria de ${esc(f.n)}">${opt([...(c === SEMC ? [["", "escolha…"]] : []), ...CATS], c === SEMC ? "" : c)}</select></div>`).join("") : ""}</details>`).join("") || `<p class="hint">Nada neste mês.</p>`}
      ${Object.keys(B).length ? `<h3 class="cx-h">Por onde foi pago</h3>${Object.entries(B).sort((a, b) => b[1] - a[1]).map(([k, v]) => `<div class="fn-fo b"><span>${esc(k)}</span><span class="r">${din(v)}</span></div>`).join("")}` : ""}`;
  }
  const abertas = new Set();
  function htmlImp() {
    if (!imp) return ""; if (imp.st === "lendo") return `<div class="fn-imp"><b>Lendo a planilha…</b></div>`; const g = imp.st === "gravando", nada = !imp.novas.length && !imp.muda.length && !imp.some.length;
    return `<div class="fn-imp"><h3>Confira antes de trazer</h3><div style="overflow:auto"><table class="cb-t"><thead><tr><th>Mês</th><th>Contas</th><th>Pago</th><th>Em aberto</th></tr></thead><tbody>${imp.P.meses.map(m => `<tr><td>${nomeMes(m.mes)}</td><td>${m.n}</td><td>${din(m.pago)}</td><td>${din(m.aberto)}</td></tr>`).join("")}</tbody></table></div><p style="margin:0">${nada ? "O portal já está igual à planilha." : `<b>${imp.novas.length}</b> contas novas, <b>${imp.muda.length}</b> que mudaram na planilha${imp.some.length ? ` e <b>${imp.some.length}</b> que saíram dela` : ""}. As marcadas com EXCLUIR ficam de fora, e a baixa que você deu no portal não é desfeita.`}</p><div class="fn-b">${nada ? "" : `<button type="button" class="btn primary" data-impok${g ? " disabled" : ""}>${g ? "Trazendo…" : "Trazer para o portal"}</button>`}<button type="button" class="btn" data-impx${g ? " disabled" : ""}>${nada ? "Fechar" : "Cancelar"}</button></div></div>`;
  }
  function desenha() {
    const w = $("#fnCorpo"); if (!w) return; document.querySelectorAll("#fnLoc button").forEach(b => b.setAttribute("aria-pressed", String(b.dataset.loc === loc))); document.querySelectorAll("#fnV button").forEach(b => b.setAttribute("aria-pressed", String(b.dataset.vista === vista)));
    if ($("#fnXlL")) $("#fnXlL").hidden = loc !== "BR"; $("#fnMesL").hidden = vista === "pagar"; $("#fnBuL").hidden = vista === "resumo"; if (mes) $("#fnMes").value = mes; const ea = w.querySelector(".fn-dt"), eab = ea && ea.open;
    w.innerHTML = `${err ? `<div class="pt-msg x">${esc(err)}</div>` : ""}${ok ? `<div class="fn-ok" role="status">✓ ${esc(ok)}</div>` : ""}${htmlImp()}${vista === "pagar" ? htmlPagar() : vista === "pagas" ? htmlPagas() : htmlResumo()}`; if (eab && w.querySelector(".fn-dt")) w.querySelector(".fn-dt").open = true;
    const s = (AB || []).filter(x => sel.has(x.id)), b = $("#fnSel"); b.hidden = vista !== "pagar" || !s.length; b.innerHTML = s.length ? `<span><b>${din(som(s, x => x.valor))}</b> em ${s.length} conta${s.length === 1 ? "" : "s"}</span><button type="button" class="btn fn-vd" data-bxsel>Dar baixa</button><button type="button" class="btn" data-limpa>Limpar</button>` : "";
  }
  let tm; const pede = k => { if (conf === k) { conf = ""; return true } conf = k; clearTimeout(tm); tm = setTimeout(() => { conf = ""; desenha() }, 4000); return false };

  function init() {
    const w = $("#ptFinWrap"); if (!w || w.dataset.ok) return; const ls = Object.keys(LOC).filter(podeL); if (!ls.length) return; w.dataset.ok = "1"; loc = ls[0]; mes = mesAtual();
    w.innerHTML = `<style>
      .pt-sub{overflow-x:auto}.pt-sub button{flex:none;white-space:nowrap}#fnXlL[hidden]{display:none}.fn-top{display:flex;flex-wrap:wrap;gap:10px 14px;align-items:end;margin-bottom:14px}.fn-top label{display:grid;gap:4px;font-size:12px;color:var(--muted)}.fn-ch{display:flex;flex-wrap:wrap;gap:6px}.fn-ch button{font:inherit;font-size:13.5px;padding:8px 13px;border-radius:999px;border:1px solid var(--rule);background:var(--surface);color:var(--ink);cursor:pointer}.fn-ch button[aria-pressed="true"]{background:var(--ink);color:var(--surface);border-color:var(--ink)}
      .fn-cs{display:grid;grid-template-columns:repeat(auto-fit,minmax(165px,1fr));gap:10px;margin:0 0 14px}.fn-cs>*{font:inherit;text-align:left;color:var(--ink);border:1px solid var(--rule);border-radius:12px;padding:12px 14px;background:var(--surface);min-width:0}.fn-cs button{cursor:pointer}.fn-cs button[aria-pressed="true"]{border-color:var(--accent);box-shadow:0 0 0 1px var(--accent);background:var(--accent-soft)}.fn-cs span,.fn-cs small{display:block;font-size:12.5px;color:var(--muted)}.fn-cs b{display:block;font-size:20px;margin:3px 0;font-variant-numeric:tabular-nums}.fn-cs .atras b{color:var(--danger)}
      .fn-i{display:grid;grid-template-columns:auto minmax(0,1fr) auto auto;gap:12px;align-items:center;border-bottom:1px solid var(--rule);padding:12px 6px}.fn-i.pg{grid-template-columns:minmax(0,1fr) auto auto}.fn-i.on{background:var(--accent-soft);border-radius:8px}.fn-i input[type=checkbox],.fn-ck input{width:19px;height:19px;accent-color:var(--accent)}.fn-h{font-size:13px;color:var(--muted);overflow-wrap:anywhere;margin:2px 0;white-space:pre-line}.fn-m{font-size:12.5px;color:var(--muted)}.fn-m.at{color:var(--danger)}.fn-m.at span{color:var(--muted)}.fn-v{font-weight:700;font-size:15.5px;font-variant-numeric:tabular-nums;white-space:nowrap}.fn-a{display:flex;gap:4px;align-items:center}.fn-tg{display:inline-block;font-size:11.5px;border:1px solid var(--rule);border-radius:999px;padding:0 8px;color:var(--muted);white-space:nowrap}.fn-tg.p{background:var(--warn-bg);color:var(--warn-ink);border-color:transparent}
      .btn.fn-vd{background:#2f7d16;border-color:#2f7d16;color:#fff;font-weight:600}.fn-b{display:flex;flex-wrap:wrap;gap:8px}.fn-ok{background:var(--accent-soft);color:var(--accent);border-radius:8px;padding:10px 12px;margin-bottom:12px;font-weight:600}.fn-tot{font-size:24px;font-weight:700;margin:0 0 6px;font-variant-numeric:tabular-nums}.fn-tot small{font-size:13px;font-weight:400;color:var(--muted)}
      .fn-sel{position:sticky;bottom:10px;z-index:5;display:flex;flex-wrap:wrap;gap:10px;align-items:center;background:var(--surface);border:1px solid var(--accent);border-radius:12px;padding:12px 14px;margin-top:12px;box-shadow:0 6px 22px rgba(0,0,0,.18)}.fn-sel[hidden]{display:none}.fn-sel span{margin-right:auto}.fn-sel b{font-size:18px}
      .fn-imp{display:grid;gap:12px;border:1px solid var(--accent);border-radius:12px;padding:16px;background:var(--surface-2);margin-bottom:16px}.fn-imp h3,#fnDlg h3{margin:0;font-size:17px}.cb-t{width:100%;border-collapse:collapse;font-size:14px;font-variant-numeric:tabular-nums}.cb-t th,.cb-t td{text-align:right;padding:7px 8px;border-bottom:1px solid var(--rule);white-space:nowrap}.cb-t th{font-size:12px;color:var(--muted);font-weight:500}.cb-t th:first-child,.cb-t td:first-child{text-align:left}
      #fnDlg{border:1px solid var(--rule);border-radius:14px;padding:20px;width:min(560px,94vw);max-height:92vh;overflow:auto;background:var(--surface);color:var(--ink)}#fnDlg[open]{display:grid;gap:13px}#fnDlg::backdrop{background:rgba(10,18,28,.6)}#fnDlg label{display:grid;gap:4px;font-size:12.5px;color:var(--muted)}#fnDlg textarea{resize:vertical}.fn-g{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:10px}.fn-ck{display:flex;flex-wrap:wrap;gap:8px 18px}#fnDlg .fn-ck label{display:flex;align-items:center;gap:8px;font-size:14px;color:var(--ink)}.fn-ul{list-style:none;margin:0;padding:0;max-height:170px;overflow:auto;font-size:13.5px}.fn-ul li{display:flex;justify-content:space-between;gap:12px;padding:4px 0;border-bottom:1px solid var(--rule)}.fn-ul b{white-space:nowrap}#fnDlg .fn-ft{position:relative;justify-self:start;color:var(--ink);font-size:13.5px}.fn-ft input{position:absolute;width:1px;height:1px;opacity:0}#fnErr:empty{display:none}
      .fn-dt{margin-top:16px}.fn-dt summary,.fn-ct summary{cursor:pointer}.fn-ct{border-bottom:1px solid var(--rule)}.fn-ct summary{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:4px 12px;padding:11px 2px;font-weight:600;list-style:none}.fn-ct summary::-webkit-details-marker{display:none}.fn-ct i{grid-column:1/-1;height:5px;border-radius:3px;background:var(--accent);min-width:3px}.fn-ct .r,.fn-fo .r{text-align:right;font-variant-numeric:tabular-nums;white-space:nowrap}.fn-ct small{display:block;font-weight:400;font-size:12px;color:var(--muted)}.fn-fo{display:grid;grid-template-columns:minmax(0,1fr) auto 200px;gap:10px;align-items:center;padding:6px 2px 6px 14px;font-size:13.5px}.fn-fo.b{grid-template-columns:minmax(0,1fr) auto;padding-left:2px;border-bottom:1px solid var(--rule)}
      @media (max-width:640px){.fn-cs{grid-template-columns:1fr 1fr}.fn-cs>*{padding:10px 11px}.fn-cs b{font-size:15px;white-space:nowrap}.fn-i{grid-template-columns:auto minmax(0,1fr)}.fn-i.pg{grid-template-columns:minmax(0,1fr)}.fn-v,.fn-a{grid-column:2}.fn-i.pg .fn-v,.fn-i.pg .fn-a{grid-column:1}.fn-i .btn{padding:10px 14px}.fn-fo{grid-template-columns:minmax(0,1fr) auto}.fn-fo select{grid-column:1/-1}}
    </style><section class="pane"><div class="pane-h"><h2>Contas a pagar</h2><span class="fn-b">${chefe() ? `<label class="btn fn-ft" id="fnXlL" style="position:relative">Trazer da planilha<input type="file" id="fnXl" accept=".xlsx"></label>` : ""}<button type="button" class="btn primary" data-nova>＋ Nova conta</button></span></div><div class="sec" style="display:block">
      <div class="fn-top">${ls.length > 1 ? `<div class="fn-ch" id="fnLoc" role="group" aria-label="País">${ls.map(l => `<button type="button" data-loc="${l}">${LOC[l].n}</button>`).join("")}</div>` : ""}<div class="fn-ch" id="fnV" role="group" aria-label="Ver"><button type="button" data-vista="pagar">A pagar</button><button type="button" data-vista="pagas">Pagas</button><button type="button" data-vista="resumo">Resumo do mês</button></div><label id="fnMesL" hidden>Mês<input type="month" id="fnMes" class="pt-in"></label><label id="fnBuL" style="flex:1 1 200px">Buscar<input id="fnBu" class="pt-in" autocomplete="off" placeholder="fornecedor, histórico ou valor"></label></div>
      <div id="fnCorpo"></div><div id="fnSel" class="fn-sel" hidden></div></div></section><dialog id="fnDlg"></dialog>`;
    $("#fnBu").addEventListener("input", e => { busca = e.target.value; todos = false; desenha() }); $("#fnMes").addEventListener("change", e => { if (e.target.value) { mes = e.target.value; leMes() } });
    if ($("#fnXl")) $("#fnXl").addEventListener("change", e => { const f = e.target.files[0]; e.target.value = ""; if (f) preparaImp(f) });
    $("#fnDlg").addEventListener("close", () => { D = null }); $("#fnDlg").addEventListener("keydown", e => { if (e.key === "Enter" && e.target.matches("input:not([type=file]):not([type=checkbox])")) { e.preventDefault(); const b = $("#fnDlg [data-salva]") || $("#fnDlg [data-confirma]"); if (b) b.click() } });
    w.addEventListener("change", async e => { const t = e.target, d = t.dataset;
      if (d.sel) { t.checked ? sel.add(d.sel) : sel.delete(d.sel); t.closest(".fn-i").classList.toggle("on", t.checked); const y = (AB || []).filter(x => sel.has(x.id)).length; ok = ""; const sb = window.scrollY; desenha(); window.scrollTo(0, sb); const n = w.querySelector(`[data-sel="${d.sel}"]`); if (n) n.focus({ preventScroll: true }); return y }
      if (d.cf && t.value) return guardaCat(d.cf, t.value);
      if (t.id === "fnRep") { $("#fnNL").hidden = !t.value; $("#fnNT").textContent = t.value === "parc" ? "Quantas parcelas, contando esta" : "Por quantos meses"; return }
      if (t.id === "fnFoto" && t.files[0] && D) { const a = D; a.lendo = true; $("#fnFt").textContent = "Carregando…"; try { a.foto = await pegaFoto(t.files[0]); if (D === a) $("#fnFt").textContent = "📷 Comprovante colocado ✓ (trocar)" } catch (x) { if (D === a) { $("#fnFt").textContent = "📷 Foto do comprovante (se quiser)"; erro("Não consegui abrir esta foto.") } } a.lendo = false } });
    w.addEventListener("toggle", e => { const c = e.target.dataset && e.target.dataset.c; if (!c) return; const tem = abertas.has(c); if (e.target.open && !tem) { abertas.add(c); desenha() } else if (!e.target.open && tem) abertas.delete(c) }, true);
    w.addEventListener("click", e => { const b = e.target.closest("button"); if (!b) return; const d = b.dataset, um = i => (AB || []).find(x => x.id === i);
      if ("fecha" in d) return fecha(); if ("salva" in d) return salvaConta(b); if ("confirma" in d) return salvaBaixa(b);
      if ("apaga" in d) { if (!D || !D.x) return; if (b.dataset.c !== "1") { b.dataset.c = "1"; b.textContent = "Excluir mesmo?"; return } const x = D.x; fecha(); return col().doc(x.id).update({ st: "apagada", editPor: eu(), editEm: agora() }).then(() => { ok = `Conta excluída: ${x.forn}.`; desenha() }, falha) }
      ok = err = ""; if ("nova" in d) return abreConta(); if (d.ed) return um(d.ed) && abreConta(um(d.ed)); if (d.pg) return um(d.pg) && abreBaixa([um(d.pg)]); if ("bxsel" in d) return abreBaixa((AB || []).filter(x => sel.has(x.id)).sort(ordem));
      if ("limpa" in d) { sel.clear(); return desenha() } if (d.f) { filtro = d.f; busca = $("#fnBu").value = ""; todos = false; return desenha() } if ("todos" in d) { todos = true; return desenha() }
      if (d.loc) { if (d.loc !== loc) { loc = d.loc; imp = null; filtro = ""; liga() } return } if (d.vista) { vista = d.vista; busca = $("#fnBu").value = ""; return vista === "pagar" ? desenha() : leMes() }
      if (d.ft) return zoom(d.ft); if (d.dz) { if (pede("dz" + d.dz)) desfaz(d.dz); else desenha(); return } if ("impok" in d) return confirmaImp(); if ("impx" in d) { imp = null; return desenha() } });
    const nav = document.querySelector('.pt-sub [data-sub="fin"]'); if (nav) nav.addEventListener("click", () => { if (!ligado) { ligado = true; liga() } }); desenha();
  }
  window.__finInit = init;
})();
