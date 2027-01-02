/* Portal do vendedor — gerador de legendas de vendas a partir dos comprovantes.
   A leitura (OCR) roda no navegador com Tesseract.js (pasta ocr/), sem IA paga e sem limite de imagens.
   Regras: as mesmas do prompt "lançar vendas – agências" (tipos de comprovante, conta da empresa, repetidos, data, aéreo, pesos, partes). */
(function () {
  "use strict";
  const $ = (s, r) => (r || document).querySelector(s);
  const esc = t => String(t == null ? "" : t).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  /* "Ver como" (só o master, pelo botão na aba Equipe): mostra o portal como a pessoa vai ver quando LIBERADO = true. Nada é gravado. */
  let SIM = null, simCarregando = false;
  const simId = () => { try { return sessionStorage.getItem("verComo") || "" } catch (e) { return "" } };
  const simSai = () => { try { sessionStorage.removeItem("verComo"); sessionStorage.setItem("voltaEquipe", "1") } catch (e) {} location.reload() };
  const LS = { get(k, d) { if (SIM) return d; try { const v = localStorage.getItem("portal." + k); return v == null ? d : v } catch (e) { return d } }, set(k, v) { if (SIM) return; try { localStorage.setItem("portal." + k, v) } catch (e) {} } };

  /* ---------- números e datas ---------- */
  const brl = n => (Math.round(n * 100) / 100).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const parseNum = s => { s = String(s || "").replace(/[^\d.,]/g, ""); if (!s) return NaN; if (/,\d{1,2}$/.test(s)) s = s.replace(/\./g, "").replace(",", "."); else if (/\.\d{1,2}$/.test(s) && (s.match(/\./g) || []).length === 1 && !/,/.test(s)) { } else s = s.replace(/[.,]/g, ""); return parseFloat(s) };
  const pad = n => String(n).padStart(2, "0");
  const hoje = () => { const d = new Date(); return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()}` };
  const MES = { jan: 1, fev: 2, feb: 2, mar: 3, abr: 4, apr: 4, mai: 5, may: 5, jun: 6, jul: 7, ago: 8, aug: 8, set: 9, sep: 9, out: 10, oct: 10, nov: 11, dez: 12, dic: 12, dec: 12, ene: 1 };

  /* ---------- leitura do texto do comprovante ---------- */
  const norm = s => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  const MONEY_BR = /R\s?[$S5]\s?(\d{1,3}(?:[.\s]\d{3})*,\d{2})/g;
  const MONEY_AR = /(?:AR\s?\$|ARS|\$)\s?(\d{1,3}(?:\.\d{3})*(?:,\d{1,2})?)/g;
  function moneys(text, re) { const out = []; let m; re.lastIndex = 0; while ((m = re.exec(text))) out.push({ v: parseNum(m[1]), i: m.index }); return out.filter(x => isFinite(x.v) && x.v > 0) }
  function dateOf(text) {
    let m = text.match(/(\d{1,2})\s*\/\s*(\d{1,2})\s*\/\s*(\d{4}|\d{2})\b/);
    const anoOk = y => { const a = new Date().getFullYear(); return +y >= a - 1 && +y <= a + 1 };
    if (m) { const y = m[3].length === 2 ? "20" + m[3] : m[3]; if (anoOk(y) && +m[2] >= 1 && +m[2] <= 12 && +m[1] >= 1 && +m[1] <= 31) return `${pad(m[1])}/${pad(m[2])}/${y}` }
    m = norm(text).match(/(\d{1,2})\s*(?:de\s+)?(jan|fev|feb|mar|abr|apr|mai|may|jun|jul|ago|aug|set|sep|out|oct|nov|dez|dic|dec|ene)[a-z]*\.?\s*(?:de\s+)?(\d{4})/);
    if (m && anoOk(m[3])) return `${pad(m[1])}/${pad(MES[m[2]])}/${m[3]}`;
    m = text.match(/(\d{4})-(\d{2})-(\d{2})/); if (m) return `${m[3]}/${m[2]}/${m[1]}`;
    return "";
  }
  const horaOf = t => { const m = t.match(/\b([01]?\d|2[0-3])[:h]([0-5]\d)(?::([0-5]\d))?\b/); return m ? `${pad(m[1])}:${m[2]}` : "" };
  function txidOf(t) {
    let m = t.replace(/\s+/g, "").match(/E\d{8}[0-9A-Za-z]{20,}/); if (m) return m[0];
    m = t.match(/#?\b(C-[0-9A-Za-z]{7,})\b/); if (m && /\d/.test(m[1])) return m[1].toUpperCase();
    const re = new RegExp(/(?:autentica[cç][aã]o|c[oó]digo(?:\s+de\s+[\wçãõáéíóúê]+)?|n[º°o]\.?\s*(?:de\s+)?(?:opera[cç][aã]o|transa[cç][aã]o|autoriza[cç][aã]o|comprovante|controle)|id(?:\s+da)?\s+transa[cç][aã]o|n[uú]mero\s+de\s+opera[cç]i[oó]n|c[oó]digo\s+de\s+autorizaci[oó]n)\s*[:\-]?\s*((?=(?:[A-Z\-./]*\d){4})[A-Z0-9][A-Z0-9\-./]{5,})/.source, "gi");
    for (const x of t.matchAll(re)) { const v = x[1]; if ((v.match(/\d/g) || []).length >= 4) return v }
    m = t.match(/operaci[oó]n(?:\s+de\s+[A-Za-z ]{2,20}?)?\s*[:#]?\s*(\d{6,})/i); return m ? m[1] : "";
  }
  const LABELS = /^(nome|name|cpf|cnpj|cpf\/cnpj|institui|banco|ag[eê]ncia|conta|chave|tipo|valor|data|hora|descri|dados|para|de|origem|destino|origen|pagador|recebedor|favorecido|quem|id|c[oó]digo|autentic|comprovante|transfer|pix|ted|cuit|cuil|cvu|cbu|alias)\b/i;
  // nome da própria empresa, mesmo com erro de leitura ("BRASILENROS MA MEVE")
  const lev = (a, b) => { const m = a.length, n = b.length, d = Array.from({ length: m + 1 }, (_, i) => [i]); for (let j = 1; j <= n; j++) d[0][j] = j; for (let i = 1; i <= m; i++) for (let j = 1; j <= n; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); return d[m][n] };
  const ehEmpresa = v => { const n = String(v || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z ]/g, " ").replace(/\s+/g, " ").trim(); if (!n) return false; if (/brasileiros/.test(n)) return true; const ws = n.split(" "); if (ws.some(w => w.length >= 8 && lev(w, "brasileiros") <= 3)) return true; return lev(n.replace(/ ltda$/, "").replace(/ /g, ""), "brasileirosnaneve") <= 5 };
  const looksName = s => { s = s.trim(); return s.length >= 5 && s.length <= 70 && !/\d{3}/.test(s) && /[A-Za-zÀ-ú]{2,}\s+[A-Za-zÀ-ú]{2,}/.test(s) && !ehEmpresa(s) };
  // tira o rótulo "Nome:" mesmo quando a leitura erra ("Momea:", "Momac")
  const tiraRotulo = s => { let m = s.match(/^\s*([A-Za-zÀ-ú]{2,8})\s*[:;]\s+(.+)$/); if (m && !/\s/.test(m[1])) return m[2]; m = s.match(/^\s*([nmNM][oa0OA][mnMN][A-Za-z]{0,3})[:;.]?\s+(.{5,})$/); if (m && m[1].length <= 6 && /^[A-ZÀ-Ú ]+$/.test(m[2].trim()) && !/^[A-ZÀ-Ú]+$/.test(m[1])) return m[2]; return s };
  const cleanName = s => tiraRotulo(s.replace(/^[\s:•|>\-–—=]+/, "")).replace(/^[\s:•|>\-–—=]+/, "").replace(/[\s|>•]+$/, "").replace(/\s{2,}/g, " ").trim();
  // valor depois de um rótulo ("Nome X", "Nome: X") na mesma linha ou na próxima
  function valueAfter(lines, i, label) {
    const L = lines[i]; const re = new RegExp("^\\s*" + label + "\\s*[:\\-]?\\s*(.*)$", "i"); const m = L.match(re);
    if (m && m[1] && m[1].trim().length > 1) return cleanName(m[1]);
    for (let k = i + 1; k < Math.min(lines.length, i + 3); k++) { const x = lines[k].trim(); if (x && !LABELS.test(x)) return cleanName(x) }
    return "";
  }
  // procura um nome depois de um título de seção (Pagador / Origem / Destino…)
  function nameAfterSection(lines, secRe, stopRe) {
    for (let i = 0; i < lines.length; i++) {
      if (!secRe.test(lines[i])) continue;
      const same = lines[i].replace(secRe, "").replace(/^[\s:\-]+/, "").trim();
      if (looksName(same)) return cleanName(same);
      for (let k = i + 1; k < Math.min(lines.length, i + 7); k++) {
        const x = lines[k].trim(); if (stopRe && stopRe.test(x)) break;
        const nm = x.match(/^\s*(?:nome|name|nombre(?:\s+y\s+apellido)?|raz[aã]o social|titular)\s*[:\-]?\s*(.+)$/i);
        if (nm && nm[1].trim().length > 2) return cleanName(nm[1]);
        if (looksName(x) && !LABELS.test(x)) return cleanName(x);
      }
    }
    return "";
  }
  function empresaRecebe(text) {
    const n = norm(text), d = text.replace(/\D/g, "");
    if (/brasileiros\s*n[ae]\s*neve/.test(n) || (/brasileiros/.test(n) && /neve/.test(n))) return true;
    if (d.includes("65353698000174") || /65[.\s]?353[.\s]?698/.test(text)) return true;
    if (/0211/.test(text) && /133001|133\.?001/.test(text)) return true;
    return false;
  }
  function empresaRecebeAR(text) { const n = norm(text); return /mario\s+sergio/.test(n) || /alves\s+correa/.test(n) || /correa\s+de\s+barros/.test(n) || /\bbrasileiros/.test(n) }

  function analisa(text) {
    const lines = text.split(/\n/).map(l => l.replace(/\s+/g, " ").trim()).filter(Boolean);
    const n = norm(text);
    const r = { tipo: "", pagador: "", valor: NaN, moeda: "BRL", parcelas: 0, forma: "", data: dateOf(text), hora: horaOf(text), txid: txidOf(text), conta: null, contaTipo: "", semPagador: false };
    const br = moneys(text, MONEY_BR);
    const labeled = (re, list) => { for (let i = 0; i < lines.length; i++) if (re.test(lines[i])) { const here = moneys(lines[i] + "\n" + (lines[i + 1] || ""), list === "ar" ? MONEY_AR : MONEY_BR); if (here.length) return here[0].v } return NaN };
    const parc = (() => { let m = text.match(/(\d{1,2})\s*[xX]\s*(?:de\s*)?R\s?[$S5]/); if (m) return +m[1]; m = text.match(/(?:parcelas?|cuotas?)\s*[:\-]?\s*(\d{1,2})\b/i); return m ? +m[1] : 0 })();

    if (/voucher|bilhete|vig[eê]ncia|vouchergta|seguro\s+gta|gta\s+assist/i.test(text)) {
      r.tipo = "Seguro GTA"; r.forma = "Direto GTA"; { const m = text.match(/(?:emiss[aã]o|emitido|data\s+da\s+compra)[^\n]*?(\d{2}\/\d{2}\/\d{4})/i); r.data = m ? m[1] : "" }
      r.valor = labeled(/valor\s+total/i); if (!isFinite(r.valor) && br.length) r.valor = br[0].v;
      for (let i = 0; i < lines.length; i++) if (/^\s*nome\b/i.test(lines[i])) { r.pagador = valueAfter(lines, i, "nome"); if (r.pagador) break }
      return r;
    }
    if (/link de pago|payway/i.test(text)) {
      r.tipo = "Payway (pesos)"; r.moeda = "ARS"; r.parcelas = parc || 1; r.forma = `Payway ${r.parcelas}x`;
      for (let i = 0; i < lines.length; i++) if (/nombre\s+y\s+apellido/i.test(lines[i])) { r.pagador = valueAfter(lines, i, "nombre\\s+y\\s+apellido"); break }
      const ar = moneys(text, MONEY_AR); r.valor = labeled(/monto|importe|total/i, "ar"); if (!isFinite(r.valor) && ar.length) r.valor = Math.max(...ar.map(x => x.v));
      return r;
    }
    const pesos = !br.length && /\$/.test(text) && (/comprobante|transferencia|origen|destino|mercado\s*pago|bbva|naranja|cvu|cbu|cuit|cuil/i.test(text));
    if (pesos) {
      r.tipo = "Transferência argentina (pesos)"; r.moeda = "ARS"; r.forma = "Transferência argentina"; r.contaTipo = "AR";
      r.pagador = nameAfterSection(lines, /^\s*(origen|de|desde|cuenta\s+de\s+origen|ordenante)\b/i, /^\s*(destino|para|a)\b/i);
      const ar = moneys(text, MONEY_AR); r.valor = labeled(/monto|importe|total|transferiste|enviaste/i, "ar"); if (!isFinite(r.valor) && ar.length) r.valor = Math.max(...ar.map(x => x.v));
      r.conta = empresaRecebeAR(text); return r;
    }
    const vpPainel = /dados\s+do\s+cliente/i.test(text) && /dados\s+da\s+venda|calend[aá]rio\s+de\s+pagamento|repasse|link\s+de\s+pagamento|autoriza[cç][aã]o/i.test(text);
    if (vpPainel || (/valepay|dados\s+da\s+venda|dados\s+do\s+cliente|comprovante\s+de\s+transa[cç][aã]o|comprovante\s+de\s+pagamento/i.test(text) && (parc || /valepay/i.test(n)))) {
      let pv = parc; if (!pv) { const m = text.match(/(?:^|\s)(\d{1,2})\s+R\s?[$S5]\s?\d/m); if (m) pv = +m[1] }
      r.tipo = "ValePay"; r.parcelas = pv || 1; r.forma = `ValePay ${r.parcelas}x`;
      if (/dados\s+do\s+cliente/i.test(text)) { for (let i = 0; i < lines.length; i++) if (/^\s*nome\b/i.test(lines[i])) { r.pagador = valueAfter(lines, i, "nome"); if (r.pagador) break } }
      else if (/destino/i.test(text) && /origem/i.test(text)) r.pagador = nameAfterSection(lines, /^\s*destino\b/i);
      else r.semPagador = true; // PDF "Comprovante de pagamento": não tem o pagador → usa a reserva
      r.valor = labeled(/^\s*valor\b|valor\s+total|total/i); if (!isFinite(r.valor) && br.length) r.valor = Math.max(...br.map(x => x.v));
      return r;
    }
    const pix = /\bpix\b/i.test(text), ted = /\bted\b|transfer[eê]ncia|\bdoc\b/i.test(text);
    if (pix || ted) {
      r.tipo = pix ? "Pix" : "TED"; r.forma = pix ? "PIX Safra" : "TED Safra"; r.contaTipo = "BR";
      r.pagador = nameAfterSection(lines, /^\s*(dados\s+do\s+pagador|dados\s+de\s+quem\s+pagou|quem\s+pagou|dados\s+de\s+quem\s+fez(?:\s+a\s+transa[cç][aã]o)?|quem\s+fez(?:\s+a\s+transa[cç][aã]o)?|pagador|origem|conta\s+de\s+origem|remetente|enviado\s+por|de)\b\s*:?/i, /^\s*(dados\s+do\s+recebedor|recebedor|destino|para|favorecido|quem\s+recebeu|dados\s+de\s+quem\s+recebeu|dados\s+do\s+favorecido)\b/i);
      if (!r.pagador) { const nomes = []; for (let i = 0; i < lines.length; i++) if (/^\s*nome\b/i.test(lines[i])) { const v = valueAfter(lines, i, "nome"); if (v && !ehEmpresa(v)) nomes.push(v) } r.pagador = nomes[0] || "" }
      r.valor = labeled(/^\s*valor\b|valor\s+(do\s+)?(pix|pagamento|transfer|enviado|total)|total|quantia/i); if (!isFinite(r.valor) && br.length) r.valor = br[0].v;
      r.conta = empresaRecebe(text); return r;
    }
    r.tipo = "Não identificado"; if (br.length) r.valor = br[0].v; r.conta = false; r.contaTipo = "BR";
    if (empresaRecebe(text)) { r.conta = true; r.contaTipo = "BR"; const nomes = []; for (let i = 0; i < lines.length; i++) if (/^\s*nome\b/i.test(lines[i])) { const v = valueAfter(lines, i, "nome"); if (v && !ehEmpresa(v)) nomes.push(v) } r.pagador = nomes[0] || "" }
    return r;
  }

  /* ---------- OCR (Tesseract.js) e PDF (pdf.js), carregados só quando precisa ---------- */
  const loadScript = src => new Promise((ok, no) => { if ([...document.scripts].some(s => s.src.endsWith(src))) return ok(); const s = document.createElement("script"); s.src = src; s.onload = ok; s.onerror = () => no(new Error("não carregou " + src)); document.head.appendChild(s) });
  let workerP = null;
  function getWorker() {
    if (!workerP) workerP = loadScript("ocr/tesseract.min.js").then(() => Tesseract.createWorker(["por", "spa"], 1, { workerPath: "ocr/worker.min.js", corePath: "ocr/", langPath: "ocr", gzip: true, workerBlobURL: false }));
    return workerP;
  }
  let pdfP = null;
  const getPdf = () => pdfP || (pdfP = loadScript("ocr/pdf.min.js").then(() => { pdfjsLib.GlobalWorkerOptions.workerSrc = "ocr/pdf.worker.min.js"; return pdfjsLib }));
  async function pdfToCanvases(file) {
    const lib = await getPdf(); const doc = await lib.getDocument({ data: await file.arrayBuffer() }).promise; const out = [];
    for (let p = 1; p <= Math.min(doc.numPages, 2); p++) { const pg = await doc.getPage(p); const vp = pg.getViewport({ scale: 2.2 }); const c = document.createElement("canvas"); c.width = vp.width; c.height = vp.height; await pg.render({ canvasContext: c.getContext("2d"), viewport: vp }).promise; out.push(c) }
    return out;
  }
  const fileToImg = f => new Promise((ok, no) => { const u = URL.createObjectURL(f); const im = new Image(); im.onload = () => ok(im); im.onerror = no; im.src = u });
  // prepara a imagem para a leitura: cinza, fundo claro (inverte telas escuras), contraste e tamanho bom para letras pequenas
  function upscale(img, modo) {
    const w = img.naturalWidth || img.width, h = img.naturalHeight || img.height;
    const alvo = modo === 2 ? 2600 : modo === 3 ? 1700 : 2000; let k = Math.min(4, Math.max(1, alvo / w)); if (w * k * h * k > 16e6) k = Math.sqrt(16e6 / (w * h));
    const c = document.createElement("canvas"); c.width = Math.round(w * k); c.height = Math.round(h * k); const g = c.getContext("2d", { willReadFrequently: true });
    g.imageSmoothingEnabled = true; g.imageSmoothingQuality = "high"; g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 0, 0, c.width, c.height);
    const id = g.getImageData(0, 0, c.width, c.height), d = id.data; let soma = 0; const n = d.length / 4;
    for (let i = 0; i < d.length; i += 4) { const y = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]; d[i] = y; soma += y }
    const escuro = soma / n < 115;
    for (let i = 0; i < d.length; i += 4) { let y = d[i]; if (escuro) y = 255 - y; y = (y - 128) * 1.35 + 128; if (modo >= 2) y = y < 150 ? 0 : 255; y = y < 0 ? 0 : y > 255 ? 255 : y; d[i] = d[i + 1] = d[i + 2] = y }
    g.putImageData(id, 0, 0); return c;
  }
  async function sha(f) { try { const b = await crypto.subtle.digest("SHA-256", await f.arrayBuffer()); return [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, "0")).join("") } catch (e) { return f.name + f.size } }

  /* ---------- estado ---------- */
  const P = { tipo: "agencia", reserva: "", agencia: "", num: "", aereo: "nao", cot: "", com: "", comMesmo: false, os: "", fatura: "", rec: "", obs: "", cBRL: "", cUSD: "", cEUR: "", troco: "", trocoV: "", recEu: false, pags: [], produto: "", obsAd: "", destino: "", qtd: "", voo: "", vendTx: "", eqTx: "", items: [], outros: [] };
  const totalComp = () => P.items.filter(i => i.status !== "lendo").reduce((s, i) => s + (isFinite(valorReais(i)) ? valorReais(i) : 0), 0);
  const comissionado = () => P.comMesmo ? totalComp() : parseNum(P.com);
  let seq = 0, built = false;
  const perfil = () => SIM ? SIM.p : (window.BRUSH && window.BRUSH.perfil) || {};
  /* Liberado para todos em 29/12/2026, a pedido do Vitor (7 setores, código escondido, dinheiro físico, vendas por equipe).
     Para voltar atrás numa emergência: LIBERADO = false (só o master continua vendo). */
  let LIBERADO = true; window.PORTAL_LIBERADO = LIBERADO;
  const semSetor = () => novo() && !tiposPermitidos().length;
  const podeCambio = () => !!perfil().master || ["ushuaia", "todos"].includes(perfil().caixa); // caixa de câmbio de Ushuaia: master e quem cuida do caixa de lá (cambio.js)
  const podeFin = () => !SIM && !!perfil().master; // contas a pagar (financeiro.js): em teste, só o master e nunca no "Ver como"
  const podeCaixa = () => !!(perfil().master || (LIBERADO && perfil().caixa)); // caixa no cadastro: "ushuaia", "calafate" ou "todos" (aba Equipe, só o master marca)
  const novo = () => LIBERADO || !!perfil().master;
  const SET = () => window.SETORES || [];
  const nomeSetor = id => (SET().find(x => x.id === id) || {}).nome || (id === "fisico" ? "Físico" : "Agência");
  const tiposPermitidos = () => !novo() ? ["agencia", "fisico"] : SET().map(x => x.id).filter(id => window.podeVender(perfil(), id));
  /* dinheiro em espécie */
  const MOEDAS = { BRL: { n: "real", s: "R$" }, ARS: { n: "peso argentino", s: "AR$" }, USD: { n: "dólar", s: "US$" }, EUR: { n: "euro", s: "€" } };
  const formaDin = m => `Dinheiro (${MOEDAS[m].n})`;
  const estrangeira = it => it.moeda === "USD" || it.moeda === "EUR";
  /* Argentina (Ushuaia e El Calafate): os comprovantes ficam no Soft Tour. Aqui vai só o print da venda no Soft Tour, e o vendedor
     informa cada pagamento na sua forma. É uma legenda e um código por venda. A conta é em pesos; cotação = pesos por 1 de cada moeda.
     [sigla na legenda, nome na tela, moeda, dinheiro físico?] */
  /* Adicionais: comprovante igual ao físico, com produto e PAX, sem equipe nem terrestre/aéreo */
  const bpa = () => P.tipo === "brasileiros"; // Brasileiros por Aí: igual ao físico, com destino no lugar da equipe
  /* Taxa de embarque: quem lança é o supervisor; o vendedor da venda é outra pessoa (campo próprio) */
  const taxa = () => P.tipo === "taxas";
  const vooBr = () => /^\d{4}-\d{2}-\d{2}$/.test(P.voo) ? P.voo.split("-").reverse().join("/") : "";
  const adic = () => P.tipo === "adicionais";
  const PRODUTOS = ["Entrada de parque", "Seguro viagem", "Passeio adicional"];
  const aer = () => !adic() && !taxa() && P.aereo === "sim";
  /* fatura em El Calafate e data do comprovante sempre na taxa de embarque: liberado para todos em 29/12/2026, a pedido do Vitor */
  const temFat = () => P.tipo === "calafate";
  const fatura = () => { const f = P.fatura.trim(); return /^(sem(\s+fatura)?|n[aã]o(\s+tem)?|[-–—.0]+)$/i.test(f) ? "" : f }; // vazio = sem fatura
  const arg = () => P.tipo === "ushuaia" || P.tipo === "calafate";
  const FORMAS_ARG = [["CT ARG", "Cartão Argentina", "ARS"], ["VALEPAY", "ValePay", "BRL"], ["PIX BR", "Pix Brasil", "BRL"], ["TRANS ARG", "Transferência Argentina", "ARS"], ["PAYPIX", "PayPix", "BRL"], ["DÓLAR CT", "Cartão em dólar", "USD"],
    ["PESO FÍSICO", "Peso físico", "ARS", 1], ["REAL FÍSICO", "Real físico", "BRL", 1], ["DÓLAR FÍSICO", "Dólar físico", "USD", 1], ["EURO FÍSICO", "Euro físico", "EUR", 1]];
  const cotArg = m => m === "ARS" ? 1 : parseNum(P["c" + m]);
  const pagsDe = f => P.pags.filter(p => p.f === f && parseNum(p.v) > 0).map(p => parseNum(p.v));
  const soma = a => a.reduce((x, y) => x + y, 0);
  const grupos = () => FORMAS_ARG.map(([f, nome, m, fis]) => ({ f, nome, m, fis: !!fis, vs: pagsDe(f) })).filter(g => g.vs.length).map(g => Object.assign(g, { tot: soma(g.vs), ars: soma(g.vs) * cotArg(g.m) }));
  const recebeu = () => (P.recEu ? $("#ptVend").value : P.rec).trim();
  const abriuFisico = () => P.pags.some(p => (FORMAS_ARG.find(f => f[0] === p.f) || [])[3]);
  const temFisico = () => grupos().some(g => g.fis);
  // troco: sempre em pesos; só existe quando entrou dinheiro físico; sai do total e do caixa
  const troco = () => { const v = parseNum(P.trocoV); return P.troco === "sim" && temFisico() && v > 0 ? { m: "ARS", v, ars: v } : null };
  const totalPesos = () => { const t = troco(); return soma(grupos().map(g => g.ars)) - (t ? t.ars : 0) };
  const usaMoeda = m => grupos().some(g => g.m === m);

  function build() {
    if (built) return; const v = $('[data-view="portal"]'); if (!v) return;
    if (!SIM && simId() && perfil().master) {
      if (simCarregando) return; simCarregando = true; const id = simId();
      fsx().doc("usuarios/" + id).get().then(d => { if (d.exists) { const u = d.data(); SIM = { id, p: Object.assign({}, u, { admin: !!u.admin, master: false, papel: u.admin ? "admin" : u.papel || "vendedor" }) }; LIBERADO = true } else sessionStorage.removeItem("verComo") }).catch(() => sessionStorage.removeItem("verComo")).then(build); return;
    }
    built = true;
    P.tipo = LS.get("tipo", perfil().tipo === "fisico" ? "fisico" : "agencia");
    const tps = tiposPermitidos(); if (tps.length && !tps.includes(P.tipo)) P.tipo = tps[0];
    v.innerHTML = `<style>
      .pt-grid{display:grid;grid-template-columns:minmax(0,360px) minmax(0,1fr);gap:18px;align-items:start}
      @media (max-width:900px){.pt-grid{grid-template-columns:1fr}}
      .pt-f{display:grid;gap:10px}.pt-f label{display:grid;gap:4px;font-size:13px;color:var(--muted)}
      .pt-f input,.pt-f select{width:100%;min-width:0;box-sizing:border-box;font:inherit;padding:8px 10px;border:1px solid var(--rule);border-radius:8px;background:var(--surface);color:var(--ink)}
      .pt-row{display:grid;grid-template-columns:repeat(auto-fit,minmax(140px,1fr));gap:10px}
      .pt-drop{border:2px dashed var(--rule);border-radius:12px;padding:22px;text-align:center;cursor:pointer;background:var(--surface-2);color:var(--muted)}
      .pt-drop.on{border-color:var(--accent);color:var(--accent)}
      .pt-card{display:grid;grid-template-columns:120px minmax(0,1fr);gap:14px;padding:14px;border:1px solid var(--rule);border-radius:12px;background:var(--surface);margin-bottom:12px}
      .pt-card img{width:120px;max-height:220px;object-fit:contain;border-radius:8px;background:#0001;cursor:zoom-in}
      .pt-card .pt-pdf{width:120px;height:150px;display:grid;place-items:center;border-radius:8px;background:var(--surface-2);font-weight:600;color:var(--muted)}
      .pt-card .pt-h{display:flex;justify-content:space-between;gap:8px;align-items:center;margin-bottom:8px}
      .pt-card .pt-h b{font-size:14px}.pt-card .pt-tag{font-size:11.5px;padding:2px 8px;border-radius:999px;background:var(--surface-2);border:1px solid var(--rule);color:var(--muted)}
      .pt-fields{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:8px}
      .pt-fields label{display:grid;gap:3px;font-size:12px;color:var(--muted)}
      .pt-fields input{width:100%;min-width:0;box-sizing:border-box;font:inherit;font-size:13.5px;padding:6px 8px;border:1px solid var(--rule);border-radius:7px;background:var(--surface);color:var(--ink)}
      .pt-fields input.vf{border-color:#d48806;background:#fff7e6}
      .pt-cap{white-space:pre-wrap;font-family:ui-monospace,Menlo,Consolas,monospace;font-size:12.5px;background:var(--surface-2);border:1px solid var(--rule);border-radius:8px;padding:10px;margin:10px 0 8px}
      .pt-acts{display:flex;gap:8px;flex-wrap:wrap}
      .pt-msg{border-radius:8px;padding:8px 10px;font-size:13px;margin:8px 0}
      .pt-msg.w{background:#fff7e6;border:1px solid #ffd591;color:#874d00}.pt-msg.x{background:#fff1f0;border:1px solid #ffa39e;color:#a8071a}
      .pt-msg label{display:flex;gap:6px;align-items:center;margin-top:6px;font-weight:600}
      .pt-blk{opacity:.55}
      .pt-sub{display:flex;gap:6px;margin:0 0 16px;border-bottom:1px solid var(--rule);padding-bottom:8px}
      .pt-sub button{font:inherit;font-size:15px;padding:7px 14px;border-radius:8px;border:0;background:transparent;color:var(--muted);cursor:pointer;display:inline-flex;gap:6px;align-items:center}
      .pt-sub button[aria-selected="true"]{background:var(--surface-2);color:var(--ink);font-weight:600}
      .pt-badge{display:inline-grid;place-items:center;min-width:20px;height:20px;padding:0 6px;border-radius:999px;background:#cf1322;color:#fff;font-size:12px;font-weight:700}
      .pt-nova{position:fixed;left:50%;bottom:18px;transform:translateX(-50%);z-index:99;background:#1f2a36;color:#fff;padding:10px 14px;border-radius:10px;box-shadow:0 6px 20px rgba(0,0,0,.3);display:flex;gap:10px;align-items:center;font-size:14px}
      .pt-list .pt-cap,#ptList .pt-cap{-webkit-user-select:none;user-select:none;-webkit-touch-callout:none;cursor:default}
      .pt-nocopy{font-size:12px;color:#cf1322;font-weight:600;margin:-4px 0 6px}
      .pt-lix{font:inherit;font-size:14px;background:none;border:1px solid transparent;border-radius:6px;padding:2px 6px;cursor:pointer;white-space:nowrap}.pt-lix:hover{border-color:var(--rule)}.pt-lix.on{font-size:12px;font-weight:600;color:#fff;background:#cf1322;border-color:#cf1322}
      .pt-com{display:grid;gap:6px}.pt-chk{display:flex!important;gap:6px;align-items:center;color:var(--ink)!important}.pt-chk input{width:auto!important}
      .pt-f input[readonly]{background:var(--surface-2)}
      .pt-clear{font:inherit;font-size:13px;font-weight:600;padding:7px 14px;border-radius:8px;border:0;background:#cf1322;color:#fff;cursor:pointer;white-space:nowrap}.pt-clear:hover{background:#a8071a}
      .pt-slack{display:inline-flex;gap:7px;align-items:center;font:inherit;font-size:13px;font-weight:700;padding:7px 14px;border-radius:8px;border:0;background:#e6007a;color:#fff;cursor:pointer;white-space:nowrap}.pt-slack[hidden]{display:none}.pt-slack:hover{background:#b8005f}.pt-slack:disabled{opacity:.5;cursor:not-allowed}
      .pt-tipos{display:flex!important;flex-wrap:wrap;gap:6px;border:0!important;background:none!important;padding:0!important;overflow:visible!important}.pt-tipos button{border:1px solid var(--rule)!important;border-radius:999px!important;padding:6px 12px!important;flex:0 0 auto!important}
      .pt-tipos button.on,.pt-tipos button[aria-pressed="true"]{background:var(--ink)!important;color:var(--surface)!important;border-color:var(--ink)!important}
      .pt-dinb{font:inherit;font-weight:600;padding:12px;border-radius:12px;border:2px dashed #389e0d;background:transparent;color:#237804;cursor:pointer}.pt-dinb:hover{background:#389e0d14}.pt-dinb[hidden]{display:none}
      .pt-fields select{width:100%;min-width:0;box-sizing:border-box;font:inherit;font-size:13.5px;padding:6px 8px;border:1px solid var(--rule);border-radius:7px;background:var(--surface);color:var(--ink)}
      .pt-foto{width:120px;min-height:150px;display:grid;place-items:center;align-content:center;gap:6px;text-align:center;border-radius:8px;border:2px dashed #389e0d;color:#237804;font-size:13px;font-weight:600;cursor:pointer;box-sizing:border-box;padding:8px}.pt-foto input,.pt-link input[type=file]{position:absolute;width:1px;height:1px;opacity:0;pointer-events:none}
      .pt-papel{margin-top:10px;padding:10px 12px;border-radius:8px;border:1px solid #b7eb8f;background:#f6ffed;color:#135200;font-size:13px;line-height:1.5}.pt-papel b.c{font-family:ui-monospace,Menlo,monospace;font-size:17px;letter-spacing:1px}
      @media (max-width:600px){.pt-foto{width:100%}}
      @media (prefers-color-scheme:dark){:root:not([data-theme="light"]) .pt-papel{background:#162312;color:#b7eb8f;border-color:#274916}:root:not([data-theme="light"]) .pt-dinb,:root:not([data-theme="light"]) .pt-foto{color:#95de64}}
      .pg{display:grid;gap:8px;padding:12px;border:1px solid var(--rule);border-radius:10px;background:var(--surface-2)}.pg-g{display:grid;gap:6px;padding-bottom:8px;border-bottom:1px solid var(--rule)}.pg-g>b{font-size:13.5px;display:flex;justify-content:space-between;gap:8px}.pg-g>b span{font-weight:400;color:var(--muted);font-variant-numeric:tabular-nums}
      .pg-v{display:grid;grid-template-columns:repeat(auto-fill,minmax(128px,1fr));gap:6px}.pg-i{display:flex;align-items:center;border:1px solid var(--rule);border-radius:8px;background:var(--surface);overflow:hidden}.pg-i span{padding-left:8px;font-size:12px;color:var(--muted)}.pg-i input{border:0!important;background:none!important;padding:8px 4px!important;flex:1;min-width:0}.pg-i input:focus{outline:none!important;box-shadow:none!important}.pg-i:focus-within{border-color:var(--accent);box-shadow:0 0 0 1px var(--accent)}.pg-i button{border:0;background:none;color:var(--muted);cursor:pointer;padding:8px;font:inherit}.pg-m{justify-self:start;font:inherit;font-size:12.5px;background:none;border:0;padding:2px 0;color:var(--accent);cursor:pointer;text-decoration:underline}
      /* a caixa das legendas acompanha a tela (só em tela larga, com as duas colunas lado a lado) */
      @media (min-width:901px){.pt-segue>.pane:nth-child(2){position:sticky;top:56px}.pt-segue.pt-arg>.pane:nth-child(2){max-height:calc(100vh - 68px);overflow-y:auto}.pt-segue.pt-arg>.pane:nth-child(2)>.pane-h{position:sticky;top:0;z-index:2;background:var(--surface)}}
      .pt-res summary{cursor:pointer;font-weight:600;font-size:13.5px}
      .pt-sim{display:flex;flex-wrap:wrap;gap:10px;align-items:center;justify-content:space-between;background:#e6007a;color:#fff;border-radius:10px;padding:10px 14px;margin-bottom:14px;font-size:14px}.pt-sim button{font:inherit;font-weight:700;border:0;border-radius:8px;padding:8px 14px;background:#fff;color:#b8005f;cursor:pointer}
      .pg-c{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:6px}.pg-c .pg-i{color:var(--ink)}.pg-c .pg-i.falta{border-color:#d48806;box-shadow:0 0 0 1px #d48806}
      .pg-a{display:flex;flex-wrap:wrap;gap:6px}.pg-a button{font:inherit;font-size:12.5px;padding:6px 10px;border-radius:999px;border:1px solid var(--rule);background:var(--surface);color:var(--ink);cursor:pointer}.pg-a button.on{background:var(--ink);color:var(--surface);border-color:var(--ink)}.pg-a button:hover{border-color:var(--accent)}.pg-t{font-size:15px;font-weight:700;display:flex;justify-content:space-between}
      .pt-opc{display:flex;flex-wrap:wrap;gap:6px;align-items:center;margin-top:8px;font-size:12.5px;color:var(--muted)}
      .pt-chip{font:inherit;font-size:12.5px;padding:4px 10px;border-radius:999px;border:1px solid #d48806;background:transparent;color:var(--ink);cursor:pointer}.pt-chip.on{background:#d48806;color:#fff}
      .pt-fields input[readonly]{background:var(--surface-2);color:var(--ink);cursor:default;border-style:dashed}
      .pt-link{background:none;border:0;padding:0;margin-top:8px;font:inherit;font-size:12.5px;color:var(--accent);text-decoration:underline;cursor:pointer}
      .pt-in{width:100%;min-width:0;box-sizing:border-box;font:inherit;padding:8px 10px;border:1px solid var(--rule);border-radius:8px;background:var(--surface);color:var(--ink)}
      .pt-lt{width:100%;font-size:13px}.pt-lt tbody tr[data-c]{cursor:pointer}.pt-lt td{vertical-align:top}
      .pt-reg{font-size:12px;margin-top:6px}.pt-reg.err{color:#cf1322;font-weight:600}
      .pt-aut{display:flex;gap:6px;margin-top:8px;flex-wrap:wrap}.pt-aut input{width:170px;font:inherit;padding:6px 8px;border:1px solid var(--rule);border-radius:7px;background:var(--surface);color:var(--ink);letter-spacing:2px}
      .pt-autErr{display:block;margin-top:6px;font-weight:600}
      .pt-autbox{display:grid;gap:8px;padding:12px;border:1px solid var(--rule);border-radius:10px;background:var(--surface-2)}.pt-autbox .btn{justify-self:start}
      .pt-autcod{font-size:30px;font-weight:700;letter-spacing:4px;font-family:ui-monospace,Menlo,monospace}
      @media (max-width:600px){.pt-card{grid-template-columns:1fr}.pt-card img,.pt-card .pt-pdf{width:100%;max-height:240px}}
      .pt-mini{font-size:12px;color:var(--muted)}
      @media (prefers-color-scheme:dark){:root:not([data-theme="light"]) .pt-fields input.vf{background:#3a2a05}:root:not([data-theme="light"]) .pt-msg.w{background:#2b2111;color:#ffd591}:root:not([data-theme="light"]) .pt-msg.x{background:#2a1215;color:#ffa39e}}
    </style>
    ${SIM ? `<div class="pt-sim"><span>👁 Você está vendo o Portal como <b>${esc(SIM.p.nome)}</b> vê. ${SIM.p.acesso === "orcamentos" ? "<b>Atenção:</b> na Equipe, essa pessoa está como “Só orçamentos”, então não entra no Portal. " : ""}Aqui nada é registrado.</span><button type="button" id="ptSimSai">Voltar para o meu ADM</button></div>` : ""}
    <nav class="pt-sub" role="tablist"><button type="button" role="tab" data-sub="vendas" aria-selected="true">Lançar vendas</button><button type="button" role="tab" data-sub="postits" aria-selected="false">Post-its <span class="pt-badge" id="ptPostBadge" hidden></span></button>${podeCaixa() ? `<button type="button" role="tab" data-sub="caixa" aria-selected="false">💵 Caixa <span class="pt-badge" id="ptCaixaBadge" hidden></span></button>` : ""}${podeCambio() ? `<button type="button" role="tab" data-sub="cambio" aria-selected="false">💱 Câmbio</button>` : ""}${podeFin() ? `<button type="button" role="tab" data-sub="fin" aria-selected="false">🧾 Contas a pagar</button>` : ""}</nav>
    <div id="ptVendasWrap">
    <div class="pt-grid${novo() ? " pt-segue" : ""}">
      <section class="pane"><div class="pane-h"><h2>Lançar vendas</h2></div>
        <div class="sec pt-f">
          <p class="hint" id="ptHint">Mande os comprovantes da venda e o portal monta uma legenda para cada um, no padrão do grupo. A leitura é feita aqui no seu navegador: sem IA, sem limite de imagens.</p>
          <div class="seg${novo() ? " pt-tipos" : ""}" id="ptTipo" role="group" aria-label="Tipo de venda">${novo() ? tps.map(id => `<button type="button" data-v="${id}">${esc(nomeSetor(id))}</button>`).join("") : `<button type="button" data-v="agencia">Venda agência</button><button type="button" data-v="fisico">Venda físico</button>`}</div>
          <div class="pt-row"><label><span id="ptVendL">Seu nome</span><input id="ptVend" autocomplete="off"></label><label id="ptEqL">Equipe<input id="ptEq" autocomplete="off" placeholder="ex.: Predadores 🐾"></label><label id="ptDestL" hidden>Destino<input id="ptDest" list="ptDestList" autocomplete="off" placeholder="ex.: Atacama"><datalist id="ptDestList"><option value="Atacama"><option value="Bariloche"><option value="Buenos Aires"><option value="El Calafate"><option value="Ushuaia"></datalist></label></div>
          <label><span id="ptResL">Reserva (nome da reserva no sistema)</span><input id="ptRes" autocomplete="off"></label>
          <label id="ptAgL">Agência<input id="ptAg" list="ptAgList" autocomplete="off"><datalist id="ptAgList"></datalist></label>
          <label id="ptNumL">Nº da venda (se tiver)<input id="ptNum" autocomplete="off"></label>
          <div id="ptComL" class="pt-com"><label>Valor comissionado (total da venda, R$)<input id="ptCom" inputmode="decimal" autocomplete="off" placeholder="valor que você vendeu"></label>
            <label class="pt-chk"><input type="checkbox" id="ptComM"> É o mesmo valor dos comprovantes <span id="ptComT" class="pt-mini"></span></label>
            <span class="pt-mini">Quando a agência já desconta a comissão dela, o comprovante vem menor: aqui vai o valor total que você vendeu.</span></div>
          <div id="ptTaxa" class="pt-com" hidden><div class="pt-row"><label>Quantidade de pessoas<input id="ptQtd" type="number" min="1" step="1" inputmode="numeric" autocomplete="off" placeholder="ex.: 2"></label><label>Data do voo<input id="ptVoo" type="date"></label></div>
            <div class="pt-row"><label>Vendedor (quem vendeu)<input id="ptVendTx" autocomplete="off" placeholder="ex.: Lidiane"></label><label>Equipe do vendedor<input id="ptEqTx" autocomplete="off" placeholder="ex.: Predadores"></label></div></div>
          <div id="ptAdic" class="pt-com" hidden><label>Produto<input id="ptProd" autocomplete="off" placeholder="ex.: Entrada de parque"></label><div class="pg-a" id="ptProdB">${PRODUTOS.map(p => `<button type="button" data-prod="${p}">＋ ${p}</button>`).join("")}</div><label>Obs (se tiver)<input id="ptObsAd" autocomplete="off"></label></div>
          <div id="ptArg" class="pt-com" hidden><div class="pt-row"><label>OS<input id="ptOs" inputmode="numeric" autocomplete="off" placeholder="ex.: 27545"></label><label id="ptFatL" hidden>Fatura (se tiver)<input id="ptFat" autocomplete="off" placeholder="vazio = sem fatura"></label></div>
            <div class="pt-com"><label>Recebido por (quem pegou o pagamento)<input id="ptRec" autocomplete="off" placeholder="nome de quem recebeu"></label><label class="pt-chk"><input type="checkbox" id="ptRecEu"> Eu mesmo</label></div>
            <div class="pg" id="ptCots"><b>Cotação do dia</b><span class="pt-mini">Quantos pesos vale 1 de cada moeda. Fica salva até você mudar.</span><div class="pg-c">${[["BRL", "Real", "R$", "260"], ["USD", "Dólar", "US$", "1.500"], ["EUR", "Euro", "€", "1.600"]].map(([m, n, sb, ex]) => `<label>${n} (${sb} 1)<span class="pg-i"><span>AR$</span><input id="ptC${m}" inputmode="decimal" autocomplete="off" placeholder="${ex}"></span></label>`).join("")}</div><span class="pt-mini" id="ptCotD"></span></div>
            <div class="pg"><b>Como o cliente pagou?</b><span class="pt-mini">Clique na forma e coloque o valor. Se passou mais de uma vez, coloque um valor em cada caixinha.</span><div id="ptPags" style="display:grid;gap:10px"></div><span id="ptTrocoN" class="pt-mini">Quando tiver dinheiro físico, aparece aqui a pergunta do troco.</span><div id="ptTroco" class="pt-row" hidden><label>Teve troco?<select id="ptTr"><option value="">escolha…</option><option value="nao">Não</option><option value="sim">Sim</option></select></label><label data-tr hidden>Valor do troco (AR$)<input id="ptTrV" inputmode="decimal" autocomplete="off" placeholder="0 se não teve"></label></div><div class="pg-t"><span id="ptPagL">Total</span><span id="ptPagT"></span></div></div>
            <label>Obs (se tiver)<input id="ptObs" autocomplete="off"></label></div>
          <div class="pt-row" id="ptAerL"><label>Tem aéreo?<select id="ptAer"><option value="nao">Não</option><option value="sim">Sim</option></select></label>
          <label id="ptCotL" hidden>Cotação do peso (pesos por R$ 1)<input id="ptCot" inputmode="decimal" placeholder="ex.: 260"></label></div>
          <div class="pt-drop" id="ptDrop" tabindex="0" role="button" aria-label="Adicionar comprovantes"><b id="ptDropT">＋ Adicionar comprovantes</b><br><span class="pt-mini" id="ptDropS">Clique, arraste as imagens ou PDFs aqui, ou cole (Ctrl+V). Um comprovante por imagem, na ordem das partes.</span></div>
          <input type="file" id="ptFile" accept="image/*,application/pdf" multiple hidden>
          
          <div id="ptAutBox" class="pt-autbox" hidden><b>Autorizar comprovante de outro mês</b><span class="pt-mini">Quando um vendedor pedir, gere um código e mande para ele. Cada código libera 1 comprovante e vence em 2 horas.</span><button class="btn sm" type="button" id="ptAutGen">Gerar código</button><div id="ptAutCod" class="pt-autcod" hidden></div><span class="pt-mini" id="ptAutSt"></span></div>
          <p class="pt-mini" style="margin:0">Mudou algum dado acima? As legendas já se atualizam sozinhas, sem precisar mandar os comprovantes de novo. O botão ↻ Atualizar legendas, ao lado de Legendas, força a atualização.</p>
        </div></section>
      <section class="pane"><div class="pane-h"><h2>Legendas</h2><span style="display:flex;flex-wrap:wrap;justify-content:flex-end;gap:8px 12px;align-items:center"><span class="count" id="ptCount"></span><button class="btn sm" type="button" id="ptUpd">↻ Atualizar legendas</button><button type="button" id="ptSlack" class="pt-slack" hidden><svg viewBox="0 0 24 24" width="15" height="15" aria-hidden="true"><path fill="currentColor" d="M2 21 23 12 2 3v7l15 2-15 2z"/></svg><span id="ptSlackT">Postar no Slack</span></button><button type="button" id="ptClear" class="pt-clear">Nova venda (limpar)</button></span></div>
        <div class="sec"><div id="ptTop"></div><div id="ptList"><p class="hint">Os comprovantes que você adicionar aparecem aqui, com a legenda pronta para copiar.</p></div></div></section>
    </div>
    <section class="pane" id="ptLanc" hidden style="margin-top:18px"><div class="pane-h"><h2 id="ptLTit">Lançamentos pelo portal</h2><span class="count" id="ptLInfo"></span></div>
      <div class="sec"><p class="hint">Toda legenda copiada ou enviada pelo portal fica registrada aqui com o código dela. Para conferir uma venda do grupo, busque o código: se ele não aparecer, a legenda não saiu do portal. Clique numa linha para ver a legenda original.</p>
        <div class="pt-row" style="margin-bottom:10px"><label class="pt-mini" style="display:grid;gap:4px">Buscar (código, vendedor, reserva, pagador)<input id="ptLBusca" class="pt-in" placeholder="ex.: BU-7K3P9X"></label><label class="pt-mini" style="display:grid;gap:4px">Dia (deixe vazio para todos)<input id="ptLDia" class="pt-in" type="date"></label></div>
        ${novo() ? `<div class="pt-row" style="margin-bottom:10px"><label class="pt-mini" style="display:grid;gap:4px" id="ptLSupL" hidden>Equipe de qual supervisor<select id="ptLSup" class="pt-in"></select></label><label class="pt-mini" style="display:grid;gap:4px">Vendedor<select id="ptLVen" class="pt-in"><option value="">Todos</option></select></label></div><p class="pt-mini" id="ptLEqN" style="margin:0 0 10px"></p><details id="ptLRes" class="pt-res" style="margin-bottom:12px"><summary>Resumo por vendedor</summary><div id="ptLResB" style="overflow:auto;margin-top:8px"></div></details>` : ""}
        <div class="pt-acts" style="margin-bottom:10px"><button class="btn sm" type="button" id="ptLCsv">Baixar planilha (Excel)</button><span class="pt-mini" style="align-self:center">Baixa os lançamentos que estão na lista, com o filtro de dia e busca que estiver acima.</span><button class="btn sm ghost danger" type="button" id="ptZerar" hidden style="margin-left:auto">Zerar todos os lançamentos</button></div>
        <div id="ptZBox" class="pt-msg x" hidden></div>
        <div style="overflow:auto"><table class="t pt-lt"><thead><tr><th>Quando</th><th>Código</th><th>Vendedor</th><th>Venda</th><th>Reserva</th><th>Pagador</th><th>Valor</th><th>Forma</th><th>Data comp.</th><th>Parte</th><th></th></tr></thead><tbody id="ptLBody"></tbody></table></div></div></section>
    </div>
    <div id="ptPostWrap" hidden></div><div id="ptCaixaWrap" hidden></div><div id="ptCambioWrap" hidden></div><div id="ptFinWrap" hidden></div>`;
    const p = perfil();
    $("#ptVend").value = LS.get("vend", p.nome || ""); $("#ptEq").value = LS.get("equipe", "");
    const bindIn = (id, key, ls) => { const el = $(id); el.addEventListener("input", () => { P[key] = el.value; if (ls) LS.set(ls, el.value); render() }) };
    bindIn("#ptRes", "reserva"); bindIn("#ptAg", "agencia"); bindIn("#ptNum", "num"); bindIn("#ptCot", "cot"); bindIn("#ptOs", "os"); bindIn("#ptFat", "fatura"); bindIn("#ptRec", "rec"); bindIn("#ptObs", "obs"); iniciaArg(); bindIn("#ptProd", "produto"); bindIn("#ptObsAd", "obsAd"); bindIn("#ptDest", "destino"); bindIn("#ptQtd", "qtd"); bindIn("#ptVoo", "voo"); bindIn("#ptVendTx", "vendTx"); bindIn("#ptEqTx", "eqTx");
    $("#ptProdB").addEventListener("click", e => { const b = e.target.closest("[data-prod]"); if (!b) return; const l = P.produto.split("+").map(x => x.trim()).filter(Boolean), k = l.findIndex(x => norm(x) === norm(b.dataset.prod)); if (k < 0) l.push(b.dataset.prod); else l.splice(k, 1); P.produto = $("#ptProd").value = l.join(" + "); render() });
    $("#ptVend").addEventListener("input", e => { LS.set("vend", e.target.value); render() }); $("#ptEq").addEventListener("input", e => { LS.set("equipe", e.target.value); render() });
    $("#ptCom").addEventListener("input", e => { P.com = e.target.value; render() });
    $("#ptComM").addEventListener("change", e => { P.comMesmo = e.target.checked; render() });
    $("#ptAer").addEventListener("change", e => { P.aereo = e.target.value; render() });
    $("#ptTipo").addEventListener("click", e => { const b = e.target.closest("[data-v]"); if (!b) return; const antes = arg(); P.tipo = b.dataset.v; if (antes !== arg()) [P.items, P.outros] = [P.outros, P.items]; LS.set("tipo", P.tipo); syncTipo(); render() });
    const drop = $("#ptDrop"), inp = $("#ptFile");
    drop.addEventListener("click", () => inp.click()); drop.addEventListener("keydown", e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); inp.click() } });
    inp.addEventListener("change", () => { addFiles([...inp.files]); inp.value = "" });
    ["dragenter", "dragover"].forEach(t => drop.addEventListener(t, e => { e.preventDefault(); drop.classList.add("on") }));
    ["dragleave", "drop"].forEach(t => drop.addEventListener(t, e => { e.preventDefault(); drop.classList.remove("on") }));
    drop.addEventListener("drop", e => addFiles([...(e.dataTransfer.files || [])]));
    document.addEventListener("paste", e => { if ($('[data-view="portal"]').hidden) return; const fs = [...(e.clipboardData && e.clipboardData.files || [])]; if (fs.length) { e.preventDefault(); addFiles(fs) } });
    $("#ptSlack").addEventListener("click", postaVenda);
    $("#ptClear").addEventListener("click", () => { P.items.forEach(it => it.url && URL.revokeObjectURL(it.url)); P.items = []; ["#ptRes", "#ptAg", "#ptNum", "#ptCot", "#ptOs", "#ptFat", "#ptRec", "#ptObs", "#ptProd", "#ptObsAd", "#ptDest", "#ptQtd", "#ptVoo", "#ptVendTx", "#ptEqTx"].forEach(s => $(s).value = ""); $("#ptTr").value = ""; $("#ptRecEu").checked = false; $("#ptTrV").value = ""; Object.assign(P, { os: "", fatura: "", rec: "", obs: "", troco: "", trocoV: "", recEu: false, pags: [], produto: "", obsAd: "", destino: "", qtd: "", voo: "", vendTx: "", eqTx: "", reserva: "", agencia: "", num: "", cot: "", aereo: "nao", com: "", comMesmo: false }); $("#ptAer").value = "nao"; $("#ptCom").value = ""; $("#ptComM").checked = false; desenhaPags(); render() });
    $("#ptUpd").addEventListener("click", e => { ["#ptRes", "#ptAg", "#ptNum", "#ptCot"].forEach(sel => { const el = $(sel); const k = { "#ptRes": "reserva", "#ptAg": "agencia", "#ptNum": "num", "#ptCot": "cot" }[sel]; P[k] = el.value }); P.aereo = $("#ptAer").value; LS.set("vend", $("#ptVend").value); LS.set("equipe", $("#ptEq").value); render(); const b = e.currentTarget, o = b.textContent; b.textContent = "Legendas atualizadas ✓"; setTimeout(() => b.textContent = o, 1500) });
    $("#ptList").addEventListener("input", onCardInput);
    // a legenda só sai pelo botão (é ele que registra o código)
    const nega = e => { const cap = e.target.closest && e.target.closest("#ptList .pt-cap"); const sel = window.getSelection && String(window.getSelection()); const dentro = cap || (sel && [...document.querySelectorAll("#ptList .pt-cap")].some(c => { const r = window.getSelection().rangeCount && window.getSelection().getRangeAt(0); return r && c.contains(r.commonAncestorContainer) }));
      if (!dentro) return; e.preventDefault(); const c = cap || $("#ptList .pt-cap"); const card = c && c.closest(".pt-card"); if (card && !card.querySelector(".pt-nocopy")) { const m = document.createElement("p"); m.className = "pt-nocopy"; m.textContent = "Use o botão Copiar legenda (ou Enviar com a imagem): é ele que registra o código da venda."; c.after(m); setTimeout(() => m.remove(), 4000) } };
    ["copy", "cut"].forEach(t => document.addEventListener(t, nega, true));
    $("#ptList").addEventListener("contextmenu", e => { if (e.target.closest(".pt-cap")) nega(e) });
    $("#ptList").addEventListener("mousedown", e => { if (e.target.closest(".pt-cap")) nega({ target: e.target, preventDefault() {} }) });
    $("#ptList").addEventListener("touchstart", e => { if (e.target.closest(".pt-cap")) nega({ target: e.target, preventDefault() {} }) }, { passive: true });
    $("#ptList").addEventListener("selectstart", e => { const t = e.target.nodeType === 3 ? e.target.parentNode : e.target; if (t && t.closest && t.closest(".pt-cap")) nega({ target: t, preventDefault: () => e.preventDefault() }) });
    $("#ptList").addEventListener("click", onCardClick);
    $("#ptTop").addEventListener("change", e => { const c = e.target.closest("[data-ok]"); if (!c) return; const [k, id] = c.dataset.ok.split(":"); P.items.filter(i => String(i.id) === id || k === "dup").forEach(i => { if (k === "conta" && String(i.id) === id) i.contaOk = c.checked; if (k === "dup" && i.dupKey === id) i.dupOk = c.checked }); render() });
    $("#ptTop").addEventListener("click", e => { const b = e.target.closest("[data-copyall]"); if (b) { copyText(caps().map((c, i) => `— LEGENDA DA IMAGEM ${i + 1} —\n${c}`).join("\n\n"), b); registra(P.items.filter(i => i.status !== "lendo")) } });
    $("#ptTop").addEventListener("click", e => { const b = e.target.closest("[data-softvai]"); const it = b && P.items.find(i => String(i.id) === b.dataset.softvai); if (it) levaParaArg(it, b.dataset.t) });
    $("#ptAutGen").addEventListener("click", gerarCodigo);
    $("#ptTop").addEventListener("click", e => { const b = e.target.closest("[data-cancedit]"); if (!b) return; const it = P.items.find(i => String(i.id) === b.dataset.cancedit); if (it) { it.pedeEdit = false; render() } });
    $("#ptTop").addEventListener("change", e => { const c = e.target.closest("[data-jaok]"); if (!c) return; const it = P.items.find(i => String(i.id) === c.dataset.jaok); if (it && c.checked) { it.jaOk = true; it.codigo = it.ja.codigo; render() } });
    $("#ptTop").addEventListener("input", e => { const c = e.target.closest("[data-autcod]"); if (!c) return; const it = P.items.find(i => String(i.id) === c.dataset.autcod); if (it) it.autTxt = c.value });
    $("#ptTop").addEventListener("keydown", e => { const c = e.target.closest("[data-autcod]"); if (c && e.key === "Enter") { const it = P.items.find(i => String(i.id) === c.dataset.autcod); if (it) usarCodigo(it) } });
    $("#ptTop").addEventListener("click", e => { const b = e.target.closest("[data-autok]"); if (!b) return; const it = P.items.find(i => String(i.id) === b.dataset.autok); if (it) { b.disabled = true; b.textContent = "Conferindo…"; usarCodigo(it) } });
    v.querySelector(".pt-sub").addEventListener("click", e => { const b = e.target.closest("[data-sub]"); if (!b) return; v.querySelectorAll(".pt-sub [data-sub]").forEach(x => x.setAttribute("aria-selected", x === b ? "true" : "false")); $("#ptVendasWrap").hidden = b.dataset.sub !== "vendas"; $("#ptPostWrap").hidden = b.dataset.sub !== "postits"; $("#ptCaixaWrap").hidden = b.dataset.sub !== "caixa"; $("#ptCambioWrap").hidden = b.dataset.sub !== "cambio"; $("#ptFinWrap").hidden = b.dataset.sub !== "fin"; if (window.__postitsShow && !SIM) window.__postitsShow(b.dataset.sub === "postits") });
    if (window.__postitsInit && !SIM) window.__postitsInit();
    if (novo()) { $("#ptList").addEventListener("change", e => { const f = e.target.closest("[data-foto]"); if (!f || !f.files[0]) return; const it = P.items.find(i => String(i.id) === f.closest(".pt-card").dataset.id); if (it) fotoCaixa(it, f.files[0]) }); if (podeCaixa() && window.__caixaInit) window.__caixaInit(SIM ? SIM.p : null); if (podeCambio() && window.__cambioInit) window.__cambioInit(SIM ? SIM.p : null); if (podeFin() && window.__finInit) window.__finInit() }
    if (SIM) { $("#ptSimSai").addEventListener("click", simSai); $("#ptPostWrap").innerHTML = `<p class="hint">Os Post-its são de cada pessoa e não aparecem aqui.</p>` }
    if (semSetor()) { const g = v.querySelector(".pt-grid"); g.style.display = "none"; g.insertAdjacentHTML("beforebegin", `<div class="pt-msg x">Nenhum setor de vendas foi liberado para você ainda. Fale com o Vitor Barros.</div>`) }
    syncTipo(); fillAgencias(); buildAut(); buildLanc(); render();
  }
  function fillAgencias() { try { const L = window.__LIVE && window.__LIVE.agencias || []; $("#ptAgList").innerHTML = L.map(a => `<option value="${esc(a.nome)}">`).join("") } catch (e) {} setTimeout(fillAgencias, 15000) }
  function syncTipo() { [...$("#ptTipo").children].forEach(b => b.setAttribute("aria-pressed", String(b.dataset.v === P.tipo))); [...$("#ptTipo").children].forEach(b => b.classList.toggle("on", b.dataset.v === P.tipo)); $("#ptAgL").hidden = P.tipo !== "agencia"; $("#ptNumL").hidden = P.tipo !== "agencia"; $("#ptComL").hidden = P.tipo !== "agencia"; $("#ptEqL").hidden = P.tipo !== "fisico"; $("#ptDestL").hidden = !bpa();
    const a = arg(); $("#ptArg").hidden = !a; $("#ptFatL").hidden = !temFat(); $("#ptList").closest(".pt-grid").classList.toggle("pt-arg", a); $("#ptAerL").hidden = a || adic() || taxa(); $("#ptTaxa").hidden = !taxa(); $("#ptVendL").textContent = taxa() ? "Seu nome (quem está lançando)" : "Seu nome"; $("#ptAdic").hidden = !adic(); $("#ptResL").textContent = taxa() ? "Passageiro" : a || adic() ? "PAX (nome do passageiro)" : "Reserva (nome da reserva no sistema)";
    $("#ptDropT").textContent = a ? "＋ Print da venda no Soft Tour" : "＋ Adicionar comprovantes"; $("#ptDropS").textContent = a ? "Cole com Ctrl+V (Cmd+V no Mac), arraste ou clique. O portal lê a OS, o nome e o total." : "Clique, arraste as imagens ou PDFs aqui, ou cole (Ctrl+V). Um comprovante por imagem, na ordem das partes.";
    $("#ptHint").textContent = a ? "Mande o print da venda no Soft Tour e informe cada pagamento. Os comprovantes continuam só no Soft Tour. Sai uma legenda por venda." : "Mande os comprovantes da venda e o portal monta uma legenda para cada um, no padrão do grupo. A leitura é feita aqui no seu navegador: sem IA, sem limite de imagens.";
    $("#ptHint").style.order = $("#ptTipo").style.order = a ? -2 : ""; $("#ptDrop").style.order = a ? -1 : "" }

  /* ---------- Argentina: print do Soft Tour + pagamentos ---------- */
  let pagSeq = 0;
  function iniciaArg() {
    // a cotação fica guardada neste aparelho até a pessoa mudar (não sai com "Nova venda" nem de um dia para o outro)
    let c = {}; try { c = JSON.parse(LS.get("cotarg", "{}")) || {} } catch (e) {} P.cotDia = c.dia || "";
    ["BRL", "USD", "EUR"].forEach(m => { const el = $("#ptC" + m); if (c[m]) P["c" + m] = el.value = c[m]; el.addEventListener("input", () => { P["c" + m] = el.value; P.cotDia = hoje(); LS.set("cotarg", JSON.stringify({ dia: P.cotDia, BRL: P.cBRL, USD: P.cUSD, EUR: P.cEUR })); render() }) });
    $("#ptOs").addEventListener("input", () => { clearTimeout(iniciaArg.t); iniciaArg.t = setTimeout(checaOS, 600) });
    const box = $("#ptPags"), foco = id => { const i = box.querySelector(`[data-pg="${id}"]`); if (i) i.focus() };
    const mais = f => { const p = { id: ++pagSeq, f, v: "" }; P.pags.push(p); desenhaPags(); render(); foco(p.id) };
    box.addEventListener("click", e => { const a = e.target.closest("[data-pgmais]"), x = e.target.closest("[data-pgx]"); if (a) mais(a.dataset.pgmais); if (x) { P.pags = P.pags.filter(p => String(p.id) !== x.dataset.pgx); desenhaPags(); render() } });
    box.addEventListener("input", e => { const p = P.pags.find(p => String(p.id) === e.target.dataset.pg); if (p) { p.v = e.target.value; render() } });
    box.addEventListener("keydown", e => { if (e.key !== "Enter") return; const p = P.pags.find(p => String(p.id) === e.target.dataset.pg); if (p && parseNum(p.v) > 0) { e.preventDefault(); mais(p.f) } });
    $("#ptRecEu").addEventListener("change", e => { P.recEu = e.target.checked; if (!P.recEu) { P.rec = ""; $("#ptRec").value = "" } render(); if (!P.recEu) $("#ptRec").focus() });
    $("#ptTr").addEventListener("change", e => { P.troco = e.target.value; render(); if (P.troco === "sim") $("#ptTrV").focus() }); $("#ptTrV").addEventListener("input", e => { P.trocoV = e.target.value; render() });
    desenhaPags();
  }
  // só redesenha quando entra ou sai uma caixinha (para não atrapalhar quem está digitando); os totais são atualizados no render
  function desenhaPags() {
    const usa = FORMAS_ARG.filter(f => P.pags.some(p => p.f === f[0])), resto = FORMAS_ARG.filter(f => !usa.includes(f));
    const bt = l => l.map(f => `<button type="button" data-pgmais="${f[0]}">＋ ${f[1]}</button>`).join("");
    $("#ptPags").innerHTML = usa.map(f => `<div class="pg-g"><b>${f[1]}<span data-pgsub="${f[0]}"></span></b><div class="pg-v">${P.pags.filter(p => p.f === f[0]).map((p, i) => `<div class="pg-i"><span>${MOEDAS[f[2]].s}</span><input data-pg="${p.id}" inputmode="decimal" autocomplete="off" aria-label="${f[1]}, pagamento ${i + 1}" value="${esc(p.v)}"><button type="button" data-pgx="${p.id}" aria-label="Tirar este pagamento">✕</button></div>`).join("")}</div><button type="button" class="pg-m" data-pgmais="${f[0]}">＋ mais um ${f[1]}</button></div>`).join("")
      + `<div class="pg-a">${bt(resto)}</div>`;
  }
  function renderArg() {
    const gs = grupos(); document.querySelectorAll("[data-pgsub]").forEach(el => { const g = gs.find(g => g.f === el.dataset.pgsub); el.textContent = g ? `${MOEDAS[g.m].s} ${brl(g.tot)}` : "" });
    const t = totalPesos(); $("#ptPagT").textContent = !gs.length ? "AR$ 0,00" : isFinite(t) ? `AR$ ${brl(t)}` : "falta a cotação";
    ["BRL", "USD", "EUR"].forEach(m => $("#ptC" + m).parentNode.classList.toggle("falta", usaMoeda(m) && !(cotArg(m) > 0)));
    { const d = $("#ptCotD"), tem = P.cBRL || P.cUSD || P.cEUR, velha = tem && P.cotDia && P.cotDia !== hoje(); d.textContent = !tem ? "" : velha ? `⚠️ Última mudança em ${P.cotDia}. Confira se ainda vale.` : "Atualizada hoje."; d.style.color = velha ? "#d48806" : "" }
    $("#ptTroco").hidden = !abriuFisico(); $("#ptTrocoN").hidden = abriuFisico(); { const i = $("#ptRec"); i.readOnly = P.recEu; if (P.recEu) i.value = $("#ptVend").value } document.querySelectorAll("#ptTroco [data-tr]").forEach(l => l.hidden = P.troco !== "sim"); $("#ptPagL").textContent = troco() ? "Total (já sem o troco)" : "Total";
  }
  // print do Soft Tour colocado em outro setor: o portal reconhece e leva para Ushuaia ou El Calafate
  const ehSoft = t => [/viajante/i, /\bPDV\b/i, /inclu[ií]do por/i, /contato\s*:/i, /pago\s*P\s*[$S5]/i].filter(x => x.test(t)).length >= 2;
  const setoresArg = () => tiposPermitidos().filter(t => t === "ushuaia" || t === "calafate");
  const setorDoPrint = t => { const u = /ushuaia/i.test(t), c = /calafate/i.test(t), s = u && !c ? "ushuaia" : c && !u ? "calafate" : ""; return setoresArg().includes(s) ? s : "" };
  function levaParaArg(it, tipo) { P.items = P.items.filter(i => i !== it); if (!arg()) [P.items, P.outros] = [P.outros, P.items]; P.tipo = tipo; LS.set("tipo", tipo); if (it.url) URL.revokeObjectURL(it.url); syncTipo(); addSoft(it.file, `Reconheci um print do Soft Tour e mudei para ${nomeSetor(tipo)}. Se não for, troque o setor ao lado.`) }
  async function addSoft(f, nota) {
    if (P.items[0] && P.items[0].salvo) $("#ptClear").click(); // a venda anterior já foi registrada: print novo é venda nova, com código novo
    let it = P.items[0]; const nova = !it; if (nova) { it = { id: ++seq, soft: true, status: "lendo", codigo: novoCodigo() }; P.items = [it] } else if (it.url) URL.revokeObjectURL(it.url);
    Object.assign(it, { file: f, name: f.name, isPdf: false, url: URL.createObjectURL(f), status: "lendo", hash: await sha(f), lido: null, nota: nota || "" }); if (it.slack === "ok") it.slack = ""; const vez = it.vez = (it.vez || 0) + 1; render();
    let l = {}; try { l = await lerSoft(f) } catch (e) { l = { erro: true } }
    if (it.vez !== vez || !P.items.concat(P.outros).includes(it)) return; it.lido = l; it.status = "ok";
    // só preenche o que está vazio ou o que o próprio portal tinha preenchido antes
    const poe = (sel, k, v) => { if (v && (!P[k].trim() || P[k] === it["auto_" + k])) { P[k] = it["auto_" + k] = v; $(sel).value = v } }; poe("#ptOs", "os", l.os); poe("#ptRes", "reserva", l.pax);
    render(); checaOS();
  }
  async function lerSoft(f) {
    const im = await fileToImg(f), w = await getWorker(), rs = [];
    for (const modo of [1, 2]) { rs.push(analisaSoft((await w.recognize(upscale(im, modo))).data.text)); const r = rs[rs.length - 1]; if (r.os && r.pax && r.total > 0) break }
    const osEt = await lerEtiquetaOS(im).catch(() => ""); if (osEt) rs.forEach(r => r.os = osEt);
    const pega = k => (rs.find(r => r[k] || r[k] === 0) || {})[k]; return { os: pega("os") || "", pax: pega("pax") || "", total: pega("total") || 0, pago: pega("pago"), moeda: pega("moeda") || "", texto: rs[0].texto };
  }
  // a OS fica em letra branca numa etiqueta cinza: acha a etiqueta pela cor, inverte e lê só os números
  async function lerEtiquetaOS(im) {
    const W = im.naturalWidth, H = im.naturalHeight, c = document.createElement("canvas"); c.width = W; c.height = H; const g = c.getContext("2d", { willReadFrequently: true }); g.drawImage(im, 0, 0); const d = g.getImageData(0, 0, W, H).data;
    const cinza = (x, y) => { const i = (y * W + x) * 4; return Math.abs(d[i] - 108) < 16 && Math.abs(d[i + 1] - 117) < 16 && Math.abs(d[i + 2] - 125) < 16 }; const cx = [];
    for (let y = 0; y < H; y++) for (let x = 0, ini = -1; x <= W; x++) { if (x < W && cinza(x, y)) { if (ini < 0) ini = x } else if (ini >= 0) { if (x - ini >= 30) { const b = cx.find(b => ini < b.x1 && x > b.x0 && y - b.y1 < 45); if (b) { b.x0 = Math.min(b.x0, ini); b.x1 = Math.max(b.x1, x); b.y1 = y } else cx.push({ x0: ini, x1: x, y0: y, y1: y }) } ini = -1 } }
    const wd = await getDigitos();
    for (const b of cx.filter(b => b.y1 - b.y0 >= 8 && b.x1 - b.x0 < W * .6).sort((a, b) => a.y0 - b.y0 || a.x0 - b.x0).slice(0, 4)) {
      const w = b.x1 - b.x0, h = b.y1 - b.y0 + 1, votos = {};
      for (const alvo of [60, 80, 100]) { const k = alvo / h, o = document.createElement("canvas"); o.width = Math.round(w * k) + 40; o.height = alvo + 40; const q = o.getContext("2d", { willReadFrequently: true }); q.fillStyle = "#6c757d"; q.fillRect(0, 0, o.width, o.height); q.imageSmoothingQuality = "high"; q.drawImage(im, b.x0, b.y0, w, h, 20, 20, Math.round(w * k), alvo);
        const id = q.getImageData(0, 0, o.width, o.height), e = id.data; for (let i = 0; i < e.length; i += 4) { const v = 255 - Math.max(0, Math.min(255, (e[i] - 115) * 255 / 120)); e[i] = e[i + 1] = e[i + 2] = v } q.putImageData(id, 0, 0);
        const m = (await wd.recognize(o)).data.text.replace(/\D/g, "").match(/^0{2,4}(\d{4,6})$/); if (m) { votos[m[1]] = (votos[m[1]] || 0) + 1; if (votos[m[1]] >= 2) return m[1] } }
    }
    return "";
  }
  function analisaSoft(t) {
    const r = { texto: t }; let m = t.match(/\b0{2,4}(\d{4,6})\b/); if (m) r.os = m[1];
    m = t.match(/viajante\s*[:;.]?\s*([^\n]+)/i) || t.match(/\b[A-Z]{2}\d{5,7}\s*[-–—]\s*([^\n]+)/); if (m) { const n = (m[1].match(/^[A-Za-zÀ-ÿ'.\- ]+/) || [""])[0].replace(/\b(pago|total|pendente|inclu[ií]do)\b.*$/i, "").replace(/\s+/g, " ").trim(); if (n.split(" ").length >= 2) r.pax = n }
    const val = k => { const x = t.match(new RegExp(k + "\\s*[:;]?\\s*(P|R|US|AR|U)?\\s*[$S5§]?\\s*(\\d{1,3}(?:[.\\s]\\d{3})*,\\d{2})", "i")); return x && { m: (x[1] || "").toUpperCase(), v: parseNum(x[2].replace(/\s/g, "")) } };
    const a = val("total"), b = val("pago"); if (a && isFinite(a.v)) { r.total = a.v; r.moeda = a.m === "R" ? "BRL" : a.m === "US" || a.m === "U" ? "USD" : "ARS" } if (b && isFinite(b.v)) r.pago = b.v; return r;
  }
  // a mesma OS já foi lançada? (só avisa: o cliente pode pagar o resto depois)
  async function checaOS() {
    const it = P.items[0], os = P.os.trim(); if (!arg() || !it || !it.soft) return; if (!os || !fsx()) { it.osJa = null; return render() }
    try { const s = await fsx().collection("lancamentos").where("os", "==", os).limit(10).get(); if (P.os.trim() !== os) return; const d = s.docs.map(d => Object.assign({ codigo: d.id }, d.data())).filter(d => d.criadoEm && d.codigo !== it.codigo)[0]; it.osJa = d ? { codigo: d.codigo, vendedor: d.vendedor, quando: fmtQuando(d.criadoEm), total: d.valorPesos } : null; render() } catch (e) {}
  }
  async function fotoCaixa(it, f) {
    it.fotoErr = "";
    try {
      const im = await fileToImg(f); let q = .75, lado = 1280, g = encolhe(im, lado, q); while (g.url.length > 650000 && lado > 500) { lado -= 200; q = .65; g = encolhe(im, lado, q) }
      it.foto = g.url; it.mini = encolhe(im, 180, .6).url; it.fotoHash = await sha(f); it.fotoSalva = false; it.fotoJa = null;
      if (fsx()) try { const s = await fsx().collection("lancamentos").where("fotoHash", "==", it.fotoHash).limit(5).get(); const d = s.docs.find(d => d.id !== it.codigo); if (d) it.fotoJa = d.id } catch (e) {}
    } catch (e) { it.fotoErr = "Não consegui abrir essa foto. Tente tirar de novo ou mandar em JPG." }
    render();
  }
  function problemsArg() {
    const out = { block: [], warn: [] }, it = P.items[0], gs = grupos(); if (!it && !gs.length && !P.reserva.trim() && !P.os.trim()) return out;
    if (!it) out.block.push({ t: "Adicione o print da venda no Soft Tour." }); else if (it.status === "lendo") out.block.push({ t: "Lendo o print do Soft Tour…" });
    if (!$("#ptVend").value.trim()) out.block.push({ t: "Preencha seu nome." }); if (!P.reserva.trim()) out.block.push({ t: "Preencha o PAX (nome do passageiro)." }); if (!P.os.trim()) out.block.push({ t: "Preencha a OS." }); if (!recebeu()) out.block.push({ t: "Preencha quem recebeu o pagamento (ou marque “Eu mesmo”)." });
    if (!gs.length) out.block.push({ t: "Informe como o cliente pagou e os valores." }); else if (P.pags.some(p => p.v.trim() && !(parseNum(p.v) > 0))) out.block.push({ t: "Tem um pagamento com valor que não entendi. Confira as caixinhas." });
    for (const m of ["BRL", "USD", "EUR"]) if (usaMoeda(m) && !(cotArg(m) > 0)) out.block.push({ t: `Tem pagamento em ${MOEDAS[m].n}: preencha o ${MOEDAS[m].n} em “Cotação do dia”.` });
    if (temFisico() && !P.troco) out.block.push({ t: "Tem dinheiro físico: responda se teve troco." });
    if (P.troco === "sim" && temFisico() && parseNum(P.trocoV) !== 0) { const tr = troco(), din = soma(gs.filter(g => g.fis).map(g => g.ars)); if (!tr) out.block.push({ t: "Preencha o valor do troco (0 se não teve)." }); else if (tr.ars > din + .5) out.block.push({ t: "O troco está maior que o dinheiro recebido. Confira o valor." }) }
    if (it && it.status === "ok") {
      if (temFisico() && !it.foto) out.block.push({ t: "Tem dinheiro físico: tire a foto do dinheiro com o papel." }); if (temFisico() && it.fotoJa) out.block.push({ t: `Essa foto do dinheiro já foi usada no lançamento ${it.fotoJa}. Tire uma foto nova.` });
      const l = it.lido || {}; if (l.os && P.os.trim().replace(/^0+/, "") !== l.os && P.os.trim()) out.warn.push({ t: `⚠️ No print, a OS parece ser ${l.os}, e aqui está ${P.os.trim()}. Confira.` });
      if (it.osJa) out.warn.push({ t: `ℹ️ A OS ${P.os.trim()} já tem um lançamento de ${it.osJa.vendedor || "?"} em ${it.osJa.quando || "?"}, código ${it.osJa.codigo}${it.osJa.total ? `, AR$ ${brl(it.osJa.total)}` : ""}. Se é o restante do pagamento, pode seguir normal.` });
    }
    return out;
  }
  function capsArg() {
    if (!P.items.length || P.items[0].status === "lendo") return []; const vend = $("#ptVend").value.trim(), gs = grupos(), tr = troco(), ok = x => (x && String(x).trim()) || "[VERIFICAR]", pes = v => `AR$ ${brl(v)}`;
    const linha = g => { const s = MOEDAS[g.m].s, um = g.vs.length === 1; return `• ${g.f}${um ? "" : ` (${g.vs.length} pagamentos)`}: ${g.vs.map(v => `${s} ${brl(v)}`).join(" + ")}${um ? "" : ` = ${s} ${brl(g.tot)}`}${g.m === "ARS" ? "" : ` (${pes(g.ars)})`}` };
    const cots = ["BRL", "USD", "EUR"].filter(usaMoeda).map(m => `${MOEDAS[m].s} 1 = ${pes(cotArg(m))}`);
    return [[`*${(SET().find(x => x.id === P.tipo) || {}).titulo || "VENDA"}*`, `*VENDEDOR:* ${ok(vend)}`, `*PAX:* ${ok(P.reserva)}`, `*OS:* ${ok(P.os)}`, ...(temFat() ? [`*FATURA:* ${fatura() || "sem fatura"}`] : []), `*DATA:* ${hoje()}`, "*PAGAMENTO:*", ...gs.map(linha), ...(cots.length ? [`*COTAÇÃO:* ${cots.join(" | ")}`] : []), ...(tr ? [`*TROCO:* AR$ ${brl(tr.v)}`] : []), `*TOTAL${tr ? " (já sem o troco)" : ""}:* ${pes(totalPesos())}`, `*RECEBIDO POR:* ${ok(recebeu())}`, ...(P.obs.trim() ? [`*OBS:* ${P.obs.trim()}`] : []), `*CÓDIGO:* ${P.items[0].codigo}`].join("\n").toLocaleUpperCase("pt-BR")];
  }
  /* Registra a venda num documento e, se teve dinheiro físico, um documento por moeda (BU-XXXXXX-USD) e um para o troco (BU-XXXXXX-TROCO) para a aba Caixa conferir.
     Os do caixa não têm criadoEm, para não aparecerem na lista de lançamentos. */
  async function registraArg(it) {
    const em = new Date().toISOString(), vend = $("#ptVend").value.trim(), gs = grupos(), tot = Math.round(totalPesos() * 100) / 100, c = it.codigo, tr = troco(), fis = {};
    gs.filter(g => g.fis).forEach(g => fis[g.m] = { m: g.m, v: g.tot }); if (tr) fis.TROCO = { m: tr.m, v: -tr.v, troco: true }; /* o troco sai do caixa: valor negativo */ const base = { uid: uid(), vendedor: vend, venda: P.tipo, reserva: P.reserva.trim(), os: P.os.trim(), recebidoPor: recebeu() };
    const d = Object.assign({}, base, { equipe: "", agencia: "", numVenda: "", valorComissionado: null, pagador: P.reserva.trim(), valor: null, valorOriginal: "", moeda: "ARS", valorPesos: tot, forma: gs.map(g => g.f).join(" + "), pagamentos: gs.map(g => ({ forma: g.f, moeda: g.m, valores: g.vs, total: g.tot, pesos: Math.round(g.ars * 100) / 100 })), cotacao: ["BRL", "USD", "EUR"].filter(usaMoeda).map(m => `${MOEDAS[m].s} ${P["c" + m]}`).join(" | "), obs: P.obs.trim(), troco: tr ? { moeda: tr.m, valor: tr.v, pesos: Math.round(tr.ars * 100) / 100 } : null,
      softOs: (it.lido || {}).os || "", softTotal: (it.lido || {}).total || null, dataComp: hoje(), parte: "1/1", hash: it.hash || "", fotoHash: temFisico() ? it.fotoHash : "", caixaMoedas: Object.keys(fis), txid: "", autorizadoPor: "", preenchidoPeloVendedor: [], legenda: capsArg()[0] || "", atualizadoEm: em });
    if (temFat()) d.fatura = fatura();
    if (!it.salvo) { d.criadoEm = em; d.dia = hoje(); it.dia = d.dia; it.em = em } else d.editado = true;
    try {
      const col = n => fsx().doc("lancamentos/" + n); if (temFisico() && !it.fotoSalva) { await col(c + "-FOTO").set({ uid: uid(), fotoDe: c, foto: it.foto }); it.fotoSalva = true }
      await col(c).set(d, { merge: true }); it.salvo = true; it.cx = it.cx || {};
      for (const m of new Set([...Object.keys(it.cx), ...Object.keys(fis)])) {
        if (!(m in fis)) { await col(`${c}-${m}`).set({ dinheiro: false, caixaStatus: "cancelado" }, { merge: true }); delete it.cx[m]; continue }
        const x = Object.assign({}, base, { dinheiro: true, troco: !!fis[m].troco, codigoVenda: c, moeda: fis[m].m, valorMoeda: fis[m].v, valorPesos: Math.round(fis[m].v * cotArg(fis[m].m) * 100) / 100, cotacao: fis[m].m === "ARS" ? "" : P["c" + fis[m].m], fotoMini: it.mini || "", dia: it.dia, lancadoEm: it.em }); const chave = fis[m].m + fis[m].v; if (it.cx[m] !== chave) x.caixaStatus = "pendente";
        await col(`${c}-${m}`).set(x, { merge: true }); it.cx[m] = chave;
      }
      it.regErr = "";
    } catch (e) { it.regErr = "Não registrou o código (" + (e.code || e.message || e) + "). Copie de novo; se continuar, avise o Vitor." }
    render();
  }
  function cartaoArg(it, cap) {
    const esconde = !it.salvo, l = it.lido, fis = grupos().filter(g => g.fis);
    return `<div class="pt-card${it.status === "lendo" ? " pt-blk" : ""}" data-id="${it.id}" style="grid-template-columns:1fr"><div style="min-width:0">
      ${it.nota ? `<div class="pt-msg w" style="margin-top:0">${esc(it.nota)}</div>` : ""}
      ${cap ? `<div class="pt-cap">${esc(esconde ? cap.replace(it.codigo, "BU-●●●●●●") : cap)}</div>` : `<p class="pt-mini" style="margin:0 0 8px">${it.status === "lendo" ? "Lendo o print… (pode levar alguns segundos)" : "A legenda aparece quando os avisos em vermelho forem resolvidos."}</p>`}
      <div class="pt-acts">${cap ? `<button class="btn sm" type="button" data-ptcopy>Copiar legenda</button>${navigator.share ? `<button class="btn sm ghost" type="button" data-share>Enviar com a imagem</button>` : ""}` : ""}<button class="btn sm ghost danger" type="button" data-del>Remover</button></div>
      ${it.regErr ? `<div class="pt-reg err">⛔ ${esc(it.regErr)}</div>` : it.salvo ? `<div class="pt-reg">${SIM ? "👁 Simulação: a venda não foi registrada." : `✓ Registrado com o código ${esc(it.codigo)}`}</div>` : cap ? `<div class="pt-reg">🔒 O código só aparece depois que você copia ou posta a legenda. Venda sem código não é válida.</div>` : ""}${it.slackErr ? `<div class="pt-reg err">⛔ ${esc(it.slackErr)}</div>` : it.slack === "indo" ? `<div class="pt-reg">Postando no Slack…</div>` : it.slack === "ok" ? `<div class="pt-reg">✓ ${it.slackJa ? "Já estava no Slack, não postei de novo" : "Postado no Slack"}</div>` : ""}
      ${fis.length ? `<div class="pt-papel">✍️ Escreva num papel <b class="c">${esc(it.codigo)}</b> e ${fis.map(g => `<b>${MOEDAS[g.m].s} ${brl(g.tot)}</b>`).join(" + ")}. Coloque o papel ao lado do dinheiro e tire uma foto só, com as notas aparecendo.<div style="display:flex;gap:12px;align-items:center;margin-top:10px">${it.mini ? `<img src="${it.mini}" alt="Foto do dinheiro" style="width:90px">` : ""}<label class="${it.mini ? "pt-link" : "pt-foto"}" style="position:relative${it.mini ? "" : ";min-height:90px"}">📷 ${it.mini ? "Trocar a foto" : "Foto do dinheiro"}<input type="file" accept="image/*" capture="environment" data-foto></label></div></div>${it.fotoErr ? `<div class="pt-reg err">⛔ ${esc(it.fotoErr)}</div>` : ""}` : ""}
      <div class="pt-h" style="margin-top:16px"><b>Print do Soft Tour</b>${it.status === "lendo" ? `<span class="pt-tag">lendo…</span>` : ""}</div><img src="${it.url}" alt="Print do Soft Tour" data-zoom style="width:100%;max-height:260px">
      ${l ? `<p class="pt-mini" style="margin:8px 0 0">${l.os || l.pax || l.total ? `Li no print: ${[l.os && "OS " + esc(l.os), l.pax && esc(l.pax), l.total && `total ${l.moeda === "ARS" ? "AR$" : l.moeda === "BRL" ? "R$" : "US$"} ${brl(l.total)}`].filter(Boolean).join(" · ")}. Confira.` : "Não consegui ler esse print. Preencha a OS e o PAX ao lado."}</p>` : ""}
    </div></div>`;
  }

  async function addFiles(files) {
    if (arg()) { const f = files.find(f => /^image\//.test(f.type)); if (f) addSoft(f); return }
    files = files.filter(f => /^image\//.test(f.type) || f.type === "application/pdf" || /\.pdf$/i.test(f.name));
    for (const f of files) { const it = { id: ++seq, file: f, name: f.name, isPdf: f.type === "application/pdf" || /\.pdf$/i.test(f.name), url: "", status: "lendo", aereo: "", pagador: "", valorTxt: "", forma: "", data: "", tipo: "", hash: await sha(f) }; if (!it.isPdf) it.url = URL.createObjectURL(f); P.items.push(it) }
    render(); for (const it of P.items.filter(i => i.status === "lendo" && !i.busy)) { it.busy = true; read(it) }
  }
  /* dinheiro físico só existe em Ushuaia e El Calafate (ver FORMAS_ARG e fotoCaixa) */
  function encolhe(im, lado, q) { const w = im.naturalWidth, h = im.naturalHeight, k = Math.min(1, lado / Math.max(w, h)); const c = document.createElement("canvas"); c.width = Math.max(1, Math.round(w * k)); c.height = Math.max(1, Math.round(h * k)); const g = c.getContext("2d"); g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height); g.drawImage(im, 0, 0, c.width, c.height); return { url: c.toDataURL("image/jpeg", q), c } }
  // lê com mais de um tratamento de imagem; o valor é confirmado lendo de perto só o recorte do número (só dígitos)
  async function ocrModo(w, it, modo, comPalavras) {
    const fontes = it.isPdf ? (it._cs || (it._cs = await pdfToCanvases(it.file))) : [it._img || (it._img = await fileToImg(it.file))];
    if (it.isPdf && !it.thumb) it.thumb = fontes[0].toDataURL("image/jpeg", .7);
    let text = ""; const cands = [];
    for (const f of fontes) {
      const cv = modo ? upscale(f, modo) : f; const r = await w.recognize(cv, {}, comPalavras ? { text: true, blocks: true } : { text: true }); text += r.data.text + "\n";
      if (comPalavras) {
        const ws = []; (r.data.blocks || []).forEach(b => (b.paragraphs || []).forEach(p => (p.lines || []).forEach(l => (l.words || []).forEach(x => ws.push(x)))));
        ws.forEach(x => { x.src = cv }); (it._ws || (it._ws = [])).push(...ws);
        ws.forEach((x, k) => { if (!/\d[\d.,]*[.,]\d{2}\b/.test(x.text) || /\d{2}\/\d{2}/.test(x.text)) return; const b = Object.assign({}, x.bbox), pv = ws[k - 1]; if (pv && /R\s?[$S5]|^\$$|AR\$/.test(pv.text) && Math.abs(pv.bbox.y0 - b.y0) < (b.y1 - b.y0)) b.x0 = Math.min(b.x0, pv.bbox.x0); cands.push({ t: x.text, b, src: cv, f }) });
      }
    }
    return { text, cands };
  }
  const numDe = t => { t = String(t || "").replace(/[^\d.,]/g, ""); const m = t.match(/^(\d[\d.,]*?)[.,](\d{2})$/); if (!m) return NaN; return parseFloat(m[1].replace(/[.,]/g, "") + "." + m[2]) };
  let wdP = null;
  const getDigitos = () => wdP || (wdP = loadScript("ocr/tesseract.min.js").then(() => Tesseract.createWorker(["por"], 1, { workerPath: "ocr/worker.min.js", corePath: "ocr/", langPath: "ocr", gzip: true, workerBlobURL: false })).then(async w => { await w.setParameters({ tessedit_char_whitelist: "0123456789.,R$", tessedit_pageseg_mode: "7" }); return w }));
  function recorte(src, b, k) { const pw = (b.y1 - b.y0) * 0.6; const x0 = Math.max(0, b.x0 - pw), y0 = Math.max(0, b.y0 - pw), x1 = Math.min(src.width, b.x1 + pw), y1 = Math.min(src.height, b.y1 + pw); const c = document.createElement("canvas"); c.width = Math.max(1, Math.round((x1 - x0) * k)); c.height = Math.max(1, Math.round((y1 - y0) * k)); const g = c.getContext("2d"); g.imageSmoothingQuality = "high"; g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height); g.drawImage(src, x0, y0, x1 - x0, y1 - y0, 0, 0, c.width, c.height); return c }
  let w7P = null;
  const getLinha = () => w7P || (w7P = loadScript("ocr/tesseract.min.js").then(() => Tesseract.createWorker(["por", "spa"], 1, { workerPath: "ocr/worker.min.js", corePath: "ocr/", langPath: "ocr", gzip: true, workerBlobURL: false })).then(async w => { await w.setParameters({ tessedit_pageseg_mode: "7" }); return w }));
  // nome do pagador: lê de perto só o trecho do nome (corrige "rn" lido como "m" etc.)
  async function confirmaNome(ws, nome) {
    if (!nome || !ws || !ws.length) return null; const toks = nome.split(/\s+/).map(norm); if (toks.length < 2) return null;
    const i = ws.findIndex((x, k) => norm(x.text) === toks[0] && ws[k + 1] && norm(ws[k + 1].text) === toks[1]); if (i < 0) return null;
    const seg = ws.slice(i, i + toks.length).filter(x => x.src === ws[i].src); const b = { x0: Math.min(...seg.map(x => x.bbox.x0)), y0: Math.min(...seg.map(x => x.bbox.y0)), x1: Math.max(...seg.map(x => x.bbox.x1)), y1: Math.max(...seg.map(x => x.bbox.y1)) };
    const w7 = await getLinha(); const h = b.y1 - b.y0; const m = new Map(); let n = 0;
    for (const t of [40, 55, 70, 90]) { const tx = cleanName((await w7.recognize(recorte(ws[i].src, b, t / h))).data.text.replace(/\n/g, " ")); if (!looksName(tx)) continue; n++; const k = norm(tx); m.set(k, { v: tx, c: ((m.get(k) || {}).c || 0) + 1 }) }
    const top = [...m.values()].sort((a, b) => b.c - a.c)[0]; if (!top || top.c < 3) return null;
    if (Math.abs(top.v.split(/\s+/).length - toks.length) > 1) return null; return top.v;
  }
  async function confirmaValor(cands, aprox, reler) {
    if (!cands.length) return null;
    const lidos = cands.map(c => ({ c, v: numDe(c.t) })); let alvo = lidos[0];
    if (isFinite(aprox)) { const sc = x => isFinite(x.v) ? Math.abs(x.v - aprox) / Math.max(1, aprox) : 9; alvo = lidos.slice().sort((a, b) => sc(a) - sc(b))[0]; if (sc(alvo) > 0.5) return null }
    const wd = await getDigitos(); const c = alvo.c, h = c.b.y1 - c.b.y0; const vs = [];
    for (const tgt of (reler ? [36, 48, 60, 72, 90] : [40, 60, 80])) { const r = await wd.recognize(recorte(c.src, c.b, tgt / h)); vs.push(numDe(r.data.text)) }
    const m = new Map(); vs.filter(isFinite).forEach(v => m.set(v, (m.get(v) || 0) + 1)); const top = [...m.entries()].sort((a, b) => b[1] - a[1]);
    return { valor: top.length && top[0][1] > vs.length / 2 ? top[0][0] : NaN, lidos: top.map(x => x[0]) };
  }
  function vota(rs) {
    const conta = (f, k) => { const m = new Map(); rs.forEach(r => { const v = f(r); if (v === "" || v == null || (typeof v === "number" && !isFinite(v))) return; const kk = k ? k(v) : v; m.set(kk, (m.get(kk) || { v, n: 0 })); m.get(kk).n++ }); return [...m.values()].sort((a, b) => b.n - a.n) };
    const nota = r => (r.pagador ? 1 : 0) + (isFinite(r.valor) ? 1 : 0) + (r.data ? 1 : 0) + (r.tipo !== "Não identificado" ? 1 : 0);
    const base = Object.assign({}, rs.slice().sort((a, b) => nota(b) - nota(a))[0]);
    const vs = conta(r => r.valor); base.valor = vs.length && vs[0].n >= 2 ? vs[0].v : NaN; base.duvida = !isFinite(base.valor) && vs.length ? vs.map(x => x.v) : null;
    const bom = v => { v = String(v || "").trim(); return looksName(v) && /^[A-Za-zÀ-ÿ'.\- ]+$/.test(v) && v.split(/\s+/).filter(w => w.length >= 2).length >= 2 };
    const ps = conta(r => bom(r.pagador) ? r.pagador : "", v => norm(v)); if (ps.length && (ps[0].n >= 2 || !bom(base.pagador))) base.pagador = ps[0].v; else if (!bom(base.pagador) && !base.semPagador) base.pagador = "";
    const ds = conta(r => r.data); if (ds.length) base.data = ds[0].v;
    const ts = conta(r => r.tipo !== "Não identificado" ? r.tipo : ""); if (ts.length) { const t = rs.find(r => r.tipo === ts[0].v); const fs = conta(r => r.tipo === ts[0].v ? r.forma : ""); Object.assign(base, { tipo: t.tipo, moeda: t.moeda, semPagador: t.semPagador, contaTipo: t.contaTipo }); if (fs.length) base.forma = fs[0].v }
    if (rs.some(r => r.conta === true)) base.conta = true; else if (rs.some(r => r.conta === false)) base.conta = false;
    base.txid = (conta(r => r.txid)[0] || {}).v || ""; base.hora = (conta(r => r.hora)[0] || {}).v || "";
    return base;
  }
  async function read(it, reler) {
    try {
      it._ws = null; const w = await getWorker(); const modos = reler ? [1, 2, 3, 0] : [1, 2]; const rs = [], txt = []; let cands = [];
      for (const m of modos) { const o = await ocrModo(w, it, m, m === 1 || (reler && m === 2)); txt.push(o.text); rs.push(analisa(o.text)); cands = cands.concat(o.cands);
        if (novo() && setoresArg().length && ehSoft(o.text)) { it._ws = null; it._img = null; it.busy = false; it.softPrint = true; if (!P.items.includes(it)) return; const s = setorDoPrint(o.text); if (s) return levaParaArg(it, s); it.status = "ok"; it.tipo = "Print do Soft Tour"; it.codigo = it.codigo || novoCodigo(); render(); return } }
      const a = vota(rs);
      // valor: confirma lendo de perto o recorte do número
      const ref = isFinite(a.valor) ? a.valor : (a.duvida ? a.duvida[0] : rs.map(r => r.valor).find(isFinite));
      const cv = await confirmaValor(cands.filter(c => c.src === cands[0].src), ref, reler).catch(() => null);
      if (cv && isFinite(cv.valor)) { a.valor = cv.valor; a.duvida = null }
      else if (cv && cv.lidos.length) { a.valor = NaN; a.duvida = cv.lidos }
      const nm = await confirmaNome(it._ws, a.pagador).catch(() => null); if (nm) a.pagador = nm;
      it._ws = null; it.text = txt.join("\n-----\n");
      Object.assign(it, a, { aut: it.aut }); it.codigo = it.codigo || novoCodigo();
      it.dataLida = a.data; it.pagador = a.pagador; it.valorTxt = isFinite(a.valor) ? brl(a.valor) : ""; it.forma = a.forma; it.data = a.data; it.status = "ok";
      // o que não deu para ler com certeza fica aberto para o vendedor escolher entre as leituras mais próximas ou digitar
      const uniq = arr => [...new Map(arr.filter(v => v !== "" && v != null).map(v => [norm(String(v)), v])).values()];
      it.livre = new Set(); it.opc = {}; it.manual = new Set();
      if (!it.pagador && !it.semPagador) { it.livre.add("pagador"); it.opc.pagador = uniq(rs.map(r => r.pagador)).slice(0, 4) }
      if (!isFinite(a.valor)) { it.livre.add("valorTxt"); it.opc.valorTxt = uniq([...((cv && cv.lidos) || []), ...(a.duvida || []), ...rs.map(r => r.valor)].filter(v => isFinite(v) && v > 0).map(brl)).slice(0, 4) }
      if (!it.forma) { it.livre.add("forma"); it.opc.forma = uniq(rs.map(r => r.forma)).slice(0, 4) }
      if (!it.data) { it.livre.add("data"); it.opc.data = uniq(rs.map(r => r.data)).slice(0, 4) }
    } catch (e) { it.status = "erro"; it.err = String(e && e.message || e) }
    if (it.status === "erro") it.codigo = it.codigo || novoCodigo();
    it.busy = false; it.relendo = false; render(); if (it.status === "ok" && !it.ja) checaJaLancado(it);
  }

  /* ---------- regras ---------- */
  const isPeso = it => it.moeda === "ARS";
  const cot = () => parseNum(P.cot);
  const valorReais = it => { const v = parseNum(it.valorTxt); if (!isFinite(v)) return NaN; if (estrangeira(it)) { const c = parseNum(it.cot); return c > 0 ? v * c : NaN } return isPeso(it) ? (isFinite(cot()) && cot() > 0 ? v / cot() : NaN) : v };
  function dupGroups() {
    const ok = P.items.filter(i => i.status === "ok"); const gs = [];
    for (let a = 0; a < ok.length; a++) for (let b = a + 1; b < ok.length; b++) {
      const x = ok[a], y = ok[b]; const same = x.hash === y.hash || (x.txid && x.txid === y.txid) || (x.pagador && norm(x.pagador) === norm(y.pagador) && x.valorTxt && x.valorTxt === y.valorTxt && x.data && x.data === y.data && x.hora && x.hora === y.hora);
      if (same) gs.push([x, y]);
    }
    return gs;
  }
  function problems() {
    if (arg()) return problemsArg();
    const out = { block: [], warn: [] }; const idx = it => P.items.indexOf(it) + 1;
    if (!P.items.length) return out;
    if (P.items.some(i => i.status === "lendo")) out.block.push({ t: "Lendo os comprovantes…" });
    if (!P.reserva.trim()) out.block.push({ t: taxa() ? "Preencha o PASSAGEIRO." : adic() ? "Preencha o PAX (nome do passageiro)." : "Preencha a RESERVA." });
    if (taxa()) {
      if (!(parseInt(P.qtd, 10) > 0)) out.block.push({ t: "Preencha a QUANTIDADE de pessoas." }); if (!P.vendTx.trim()) out.block.push({ t: "Preencha o VENDEDOR (quem vendeu)." });
      if (!vooBr()) out.block.push({ t: "Preencha a DATA DO VOO." }); else { const d = new Date(); if (P.voo < `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`) out.warn.push({ t: `⚠️ A data do voo (${vooBr()}) já passou. Confira o dia e o ano.` }) }
    }
    if (bpa() && !P.destino.trim()) out.block.push({ t: "Preencha o DESTINO." });
    if (adic() && !P.produto.trim()) out.block.push({ t: "Preencha o PRODUTO." });
    if (P.tipo === "agencia") { const c = comissionado(); if (!(c > 0)) out.block.push({ t: "Preencha o VALOR COMISSIONADO da venda (ou marque “É o mesmo valor dos comprovantes”)." }); else if (!P.items.some(i => i.status === "lendo") && c + 0.001 < totalComp()) out.warn.push({ t: `⚠️ O valor comissionado (R$ ${brl(c)}) é menor que a soma dos comprovantes (R$ ${brl(totalComp())}). Confira.` }) }
    if (P.tipo === "agencia" && !P.agencia.trim()) out.block.push({ t: "Preencha a AGÊNCIA." });
    if (!$("#ptVend").value.trim()) out.block.push({ t: "Preencha seu nome." });
    for (const [a, b] of dupGroups()) { const key = a.id + "-" + b.id; a.dupKey = b.dupKey = key; const ok = a.dupOk || b.dupOk; (ok ? out.warn : out.block).push({ x: !ok, html: `⛔ As imagens ${idx(a)} e ${idx(b)} parecem ser o mesmo comprovante. Envie cada comprovante só uma vez.<label><input type="checkbox" data-ok="dup:${key}"${ok ? " checked" : ""}> São pagamentos diferentes</label>` }) }
    for (const it of P.items) if (it.ja) {
      const j = it.ja, pode = j.uid === uid() || perfil().admin || perfil().master;
      const info = `${esc(j.vendedor || "?")} em ${esc(j.quando || "?")}, reserva ${esc(j.reserva || "?")}, código <b>${esc(j.codigo)}</b>`;
      if (it.jaOk) out.warn.push({ t: `⚠️ O comprovante ${idx(it)} é correção do lançamento ${j.codigo}: a legenda usa o mesmo código.` });
      else out.block.push({ x: true, html: `⛔ O comprovante ${idx(it)} já foi lançado pelo portal: ${info}. Um comprovante só pode ser lançado uma vez. ${pode ? `<label><input type="checkbox" data-jaok="${it.id}"> Estou corrigindo esse lançamento (mantém o código ${esc(j.codigo)})</label>` : "Se for engano, fale com o financeiro."}` });
    }
    if (P.items.some(isPeso) && !(cot() > 0)) { out.block.push({ t: "Tem comprovante em pesos: informe a cotação (pesos por R$ 1)." }) }
    for (const it of P.items) if (it.dinheiro) {
      const f = []; if (!(parseNum(it.valorTxt) > 0)) f.push("o valor"); if (!it.pagador.trim()) f.push("quem pagou"); if (estrangeira(it) && !(parseNum(it.cot) > 0)) f.push(`a cotação do ${MOEDAS[it.moeda].n}`); if (!it.foto) f.push("a foto do dinheiro com o papel");
      if (f.length) out.block.push({ t: `Dinheiro (comprovante ${idx(it)}): falta ${f.join(", ")}.` });
    }
    const softs = P.items.filter(i => i.softPrint); if (softs.length) return { block: softs.map(i => ({ x: true, html: `Isto é um print do Soft Tour, não um comprovante. De onde é a venda?<span class="pt-aut">${setoresArg().map(t => `<button class="btn sm" type="button" data-softvai="${i.id}" data-t="${t}">${esc(nomeSetor(t))}</button>`).join("")}</span>` })), warn: [] };
    for (const it of P.items) if (it.status === "ok") {
      if (aer()) { const ae = parseNum(it.aereo); if (it.aereo === "" || !isFinite(ae)) out.block.push({ t: `Informe o aéreo do comprovante ${idx(it)} (${it.pagador || "?"} – R$ ${isFinite(valorReais(it)) ? brl(valorReais(it)) : "?"}). Sem aéreo, coloque 0.` }); else if (ae > valorReais(it) + 0.001) out.block.push({ t: `O aéreo do comprovante ${idx(it)} é maior que o valor dele. Confira.` }) }
      if (it.dinheiro) continue; const falta = []; if (!taxa() && !it.pagador && !it.semPagador) falta.push("o pagador"); if (!isFinite(parseNum(it.valorTxt))) falta.push("o valor"); if (!taxa() && !it.forma) falta.push("a forma de pagamento"); if (!it.data) falta.push("a data");
      const motivos = [];
      if (contaRuim(it) && !it.aut) motivos.push(`o recebedor não é a conta da empresa (${it.contaTipo === "AR" ? "tem que ser Mario Sergio Alves Correa de Barros ou Brasileiros" : "tem que ser a Brasileiros na Neve, CNPJ 65.353.698/0001-74, Safra ag. 0211 c/c 133001"}). Se o dinheiro caiu em outra conta, <b>não lance e fale com o financeiro</b>`);
      if (foraDoMes(it) && !it.aut) motivos.push(`a data (${esc(it.dataLida || it.data)}) é de fora do mês atual`);
      if (motivos.length) out.block.push({ x: true, html: `⛔ Comprovante ${idx(it)}: ${motivos.join("; ")}. Para lançar, peça um <b>código de autorização</b> ${LIBERADO || contaRuim(it) ? "para o <b>Vitor Barros</b>" : "a quem pode autorizar"} e digite aqui:<span class="pt-aut"><input data-autcod="${it.id}" inputmode="numeric" maxlength="20" placeholder="código de 6 números" value="${esc(it.autTxt || "")}"><button class="btn sm" type="button" data-autok="${it.id}">Liberar</button></span>${it.autErr ? `<span class="pt-autErr">${esc(it.autErr)}</span>` : ""}` });
      if (falta.length) out.block.push({ x: true, html: `⛔ Comprovante ${idx(it)}: não tive certeza ${falta.map(x => x.replace(/^o /, "do ").replace(/^a /, "da ")).join(", ")}. ${it.livre && it.livre.size ? "Escolha uma das opções no cartão ou digite nos campos em amarelo." : "Clique em <b>↻ Ler de novo</b> ou mande uma imagem mais nítida."}` });
      if (!foraDoMes(it) && it.data && it.data !== hoje()) out.warn.push({ t: `⚠️ O comprovante ${idx(it)} é de ${it.data}. As vendas devem ser lançadas no dia do pagamento.` });
      if (it.tipo === "Não identificado" && !falta.length) out.warn.push({ t: `⚠️ Não reconheci o tipo do comprovante ${idx(it)}. Confira a legenda antes de postar.` });
    }
    for (const it of P.items) if (it.status === "erro") out.block.push({ t: `Não consegui abrir o comprovante ${idx(it)} (${it.name}). Remova e tente outra imagem (print ou PDF do comprovante inteiro).` });
    return out;
  }
  function caps() {
    if (arg()) return capsArg();
    const items = P.items.filter(i => i.status !== "lendo"); const n = items.length; const total = items.reduce((s, i) => s + (isFinite(valorReais(i)) ? valorReais(i) : 0), 0);
    const vend = $("#ptVend").value.trim(), eq = $("#ptEq").value.trim(), fis = P.tipo !== "agencia"; // os setores novos usam o modelo do físico até o Vitor definir cada legenda
    const V = (s, x) => (s && String(s).trim()) || x || "[VERIFICAR]";
    return items.map((it, k) => {
      const vr = valorReais(it); const ae = aer() ? (parseNum(it.aereo) || 0) : 0; const terr = isFinite(vr) ? vr - ae : NaN;
      const money = x => isFinite(x) ? (fis ? `R$${brl(x)}` : `R$ ${brl(x)}`) : "[VERIFICAR]";
      const vTxt = estrangeira(it) ? `${MOEDAS[it.moeda].s} ${brl(parseNum(it.valorTxt))} (${money(vr)})` : isPeso(it) ? `AR$ ${isFinite(parseNum(it.valorTxt)) ? brl(parseNum(it.valorTxt)) : "[VERIFICAR]"} (${money(vr)})` : money(vr);
      const pag = it.semPagador && !it.pagador ? P.reserva : it.pagador;
      const forma = fis ? (it.forma || "").replace(/^PIX Safra$/, "Pix").replace(/^TED Safra$/, "TED") : it.forma;
      const extra = []; const dtx = taxa(); if (!dtx && it.data && it.data !== hoje()) extra.push(["DATA DO COMPROVANTE", it.data]); if (isPeso(it)) extra.push(["COTAÇÃO", P.cot]); if (estrangeira(it)) extra.push(["COTAÇÃO", `R$ ${it.cot}`]); if (it.aut) extra.push(["AUTORIZADO POR", it.aut.nome]);
      if (taxa()) return [["TAXA DE EMBARQUE"], ["PASSAGEIRO", V(P.reserva)], ["QUANTIDADE", parseInt(P.qtd, 10)], ["VALOR", vTxt], ...(n > 1 ? [["VALOR TOTAL", money(total)], ["PARTE", `${k + 1}/${n}`]] : []), ...(dtx ? [["DATA DO COMPROVANTE", V(it.data)]] : []), ["DATA DO VOO", vooBr()], ["VENDEDOR", V(P.vendTx)], ["EQUIPE", V(P.eqTx, "-")], ...extra, ["CÓDIGO", it.codigo]].map(([a, b]) => b === undefined ? `*${a}*` : `*${a}:* ${b}`).join("\n").toLocaleUpperCase("pt-BR");
      if (adic()) return [["VENDA ADICIONAL"], ["PRODUTO", V(P.produto)], ["PAX", V(P.reserva)], ["PAGADOR", V(pag)], ["VENDEDOR", V(vend)], ["VALOR DESTE COMPROVANTE", vTxt], ["FORMA", V(forma)], ["VALOR TOTAL DA VENDA", money(total)], ["PARTE", `${k + 1}/${n}`], ["DATA DA VENDA", hoje()], ...extra, ...(P.obsAd.trim() ? [["OBS", P.obsAd.trim()]] : []), ["CÓDIGO", it.codigo]].map(([a, b]) => b === undefined ? `*${a}*` : `*${a}:* ${b}`).join("\n").toLocaleUpperCase("pt-BR");
      if (fis) {
        const L0 = [[P.tipo === "fisico" ? "VENDA FÍSICO" : (SET().find(x => x.id === P.tipo) || {}).titulo || "VENDA"], ["RESERVA", V(P.reserva)], ["PAGADOR", V(pag)], ["VENDEDOR", V(vend)], ...(P.tipo === "fisico" ? [["EQUIPE", V(eq, "-")]] : bpa() ? [["DESTINO", V(P.destino)]] : []), ["VALOR DESTE COMPROVANTE", vTxt], ["FORMA", V(forma)], ["VALOR TERRESTRE", money(terr)], ["VALOR AÉREO", ae ? money(ae) : "-"], ["VALOR TOTAL DA VENDA", money(total)], ["PARTE", `${k + 1}/${n}`], ["DATA DE LANÇAMENTO", hoje()], ...extra]; const L = [...L0, ["CÓDIGO", it.codigo]];
        return L.map(([a, b]) => b === undefined ? `*${a}*` : `*${a}:* ${b}`).join("\n").toLocaleUpperCase("pt-BR");
      }
      const L0 = [["VENDA AGÊNCIA"], ["AGÊNCIA", V(P.agencia)], ["Nº DA VENDA", P.num.trim() || "não informado"], ["RESERVA", V(P.reserva)], ["PAGADOR", V(pag)], ["VENDEDORA", V(vend)], ["VALOR DESTE COMPROVANTE", vTxt], ["FORMA", V(forma)], ["VALOR TERRESTRE", money(terr)], ["VALOR AÉREO", money(ae)], ["VALOR COMISSIONADO (TOTAL)", money(comissionado())], ["PARTE", `${k + 1}/${n}`], ["DATA DE LANÇAMENTO", hoje()], ...extra]; const L = [...L0, ["CÓDIGO", it.codigo]];
      return L.map(([a, b]) => b === undefined ? a : `${a}: ${b}`).join("\n").toLocaleUpperCase("pt-BR");
    });
  }

  /* ---------- autorização de comprovante fora do mês ---------- */
  const mesAtual = () => { const d = new Date(); return `${pad(d.getMonth() + 1)}/${d.getFullYear()}` };
  const foraDoMes = it => { if (it.status !== "ok") return false; const ds = [it.dataLida, it.data].filter(Boolean); return ds.some(d => d.slice(3) !== mesAtual()) };
  const editavel = it => podeCorrigir();
  const contaRuim = it => !!(it.contaTipo && it.conta !== true);
  const podeEditar = (it, f) => podeCorrigir() || !!(it.livre && it.livre.has(f));
  // autorizar comprovante de outro mês: quando LIBERADO, só o master (Vitor Barros). Até lá, os outros continuam como antes
  const podeAutorizar = () => { const p = perfil(); return !!(p.master || (!LIBERADO && (p.admin || p.autoriza))) };
  // corrigir o que a leitura trouxe e ver os lançamentos de todos: admins
  const podeCorrigir = () => { const p = perfil(); return !!(p.admin || p.master || (!LIBERADO && p.autoriza)) };
  const fsx = () => window.firebase && firebase.firestore();
  const uid = () => { if (SIM) return SIM.id; try { return firebase.auth().currentUser.uid } catch (e) { return "" } };
  const VALIDADE_H = 2;
  async function gerarCodigo() {
    const st = $("#ptAutSt"); st.textContent = "Gerando…";
    for (let t = 0; t < 5; t++) {
      const cod = String(Math.floor(100000 + (crypto.getRandomValues(new Uint32Array(1))[0] % 900000)));
      const ref = fsx().doc("autorizacoes/" + cod);
      try {
        const ex = await ref.get(); if (ex.exists && !(ex.data().usado) && ex.data().validoAte > Date.now()) continue;
        await ref.set({ criadoPor: uid(), criadoNome: perfil().nome || "", master: !!perfil().master, criadoEm: new Date().toISOString(), validoAte: Date.now() + VALIDADE_H * 3600e3, usado: false });
        $("#ptAutCod").textContent = cod; $("#ptAutCod").hidden = false;
        st.textContent = `Mande este código para o vendedor. Vale para 1 comprovante, por ${VALIDADE_H} horas.`;
        try { if (gerarCodigo.off) gerarCodigo.off(); gerarCodigo.off = ref.onSnapshot(d => { const v = d.data(); if (v && v.usado) st.textContent = `✓ Usado por ${v.usadoNome || "?"} — reserva ${v.reserva || "?"}, ${v.valor || "?"}, comprovante de ${v.dataComp || "?"}.` }) } catch (e) {}
        return;
      } catch (e) { st.textContent = "Não consegui gerar o código (" + (e.code || e.message || e) + "). Fale com o Vitor."; return }
    }
  }
  async function usarCodigo(it) {
    const cod = String(it.autTxt || "").replace(/\D/g, ""); it.autErr = "";
    if (SIM) { it.autErr = "Simulação: o código não é usado aqui."; return render() }
    if (cod.length !== 6) { it.autErr = "O código tem 6 números."; return render() }
    try {
      const ref = fsx().doc("autorizacoes/" + cod); const d = await ref.get(); const v = d.exists ? d.data() : null;
      if (!v || v.para) it.autErr = "Código inválido.";
      else if (v.usado) it.autErr = "Este código já foi usado.";
      else if (!(v.validoAte > Date.now())) it.autErr = "Este código venceu. Peça outro.";
      else if ((LIBERADO || contaRuim(it)) && !v.master) it.autErr = LIBERADO ? "Só vale código gerado pelo Vitor Barros." : "Comprovante em outra conta só é liberado com código gerado pelo Vitor Barros.";
      else {
        const vr = valorReais(it);
        await ref.update({ usado: true, usadoPor: uid(), usadoNome: $("#ptVend").value.trim(), usadoEm: new Date().toISOString(), reserva: P.reserva.trim(), pagador: it.pagador || "", valor: isFinite(vr) ? "R$ " + brl(vr) : it.valorTxt || "", dataComp: it.dataLida || it.data || "" });
        it.aut = { nome: v.criadoNome || "autorizado", cod };
      }
    } catch (e) { it.autErr = "Não consegui conferir o código (" + (e.code || e.message || e) + ")." }
    render();
  }
  function buildAut() {
    const box = $("#ptAutBox"); if (!box) return; const ok = podeAutorizar(); box.hidden = !ok;
    if (!ok) setTimeout(buildAut, 3000);
  }

  /* ---------- registro dos lançamentos (código em cada legenda) ---------- */
  const ABC = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
  function novoCodigo() { const r = crypto.getRandomValues(new Uint32Array(6)); return "BU-" + [...r].map(x => ABC[x % ABC.length]).join("") }
  const diaLocal = d => `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()}`;
  const fmtQuando = iso => { try { const d = new Date(iso); return `${diaLocal(d)} ${pad(d.getHours())}:${pad(d.getMinutes())}` } catch (e) { return "" } };
  async function checaJaLancado(it) {
    if (!fsx()) return; const achou = [];
    try {
      const col = fsx().collection("lancamentos");
      const qs = [col.where("hash", "==", it.hash).limit(5).get()]; if (it.txid && it.txid.length >= 8 && (it.txid.match(/\d/g) || []).length >= 4) qs.push(col.where("txid", "==", it.txid).limit(5).get());
      for (const snap of await Promise.all(qs)) snap.docs.forEach(d => { const v = d.data(); const mesmoValor = () => { const vr = valorReais(it); return v.valor == null || !isFinite(vr) || Math.abs(v.valor - vr) < 0.01 };
        if (d.id !== it.codigo && (v.hash === it.hash || (it.txid && v.txid === it.txid && /\d{4}/.test(it.txid.replace(/\D/g, "")) && mesmoValor()))) achou.push(Object.assign({ codigo: d.id }, v)) });
    } catch (e) { it.jaErr = String(e.code || e.message || e); return }
    if (achou.length) { achou.sort((a, b) => String(a.criadoEm).localeCompare(String(b.criadoEm))); const j = achou[0]; it.ja = { codigo: j.codigo, uid: j.uid, vendedor: j.vendedor, reserva: j.reserva, quando: fmtQuando(j.criadoEm) }; render() }
  }
  async function registra(list) {
    if (SIM) { list.forEach(it => { it.salvo = true; it.regErr = "" }); return render() }
    if (arg()) return list[0] && registraArg(list[0]);
    const caps0 = caps(), all = P.items.filter(i => i.status !== "lendo"), vend = $("#ptVend").value.trim();
    await Promise.all(list.map(async it => {
      const k = all.indexOf(it); const vr = valorReais(it);
      const d = { uid: uid(), vendedor: vend, equipe: P.tipo === "fisico" ? $("#ptEq").value.trim() : "", venda: P.tipo, reserva: P.reserva.trim(), agencia: P.tipo === "agencia" ? P.agencia.trim() : "", numVenda: P.num.trim(), valorComissionado: P.tipo === "agencia" && comissionado() > 0 ? Math.round(comissionado() * 100) / 100 : null,
        pagador: it.pagador || (it.semPagador ? P.reserva.trim() : ""), valor: isFinite(vr) ? Math.round(vr * 100) / 100 : null, valorOriginal: it.valorTxt || "", moeda: it.moeda || "BRL", forma: it.forma || "", dataComp: it.dataLida || it.data || "",
        parte: `${k + 1}/${all.length}`, hash: it.hash || "", txid: it.txid || "", autorizadoPor: it.aut ? it.aut.nome : "", preenchidoPeloVendedor: it.manual ? [...it.manual].map(f => f === "valorTxt" ? "valor" : f) : [], legenda: caps0[k] || "", atualizadoEm: new Date().toISOString() };
      if (taxa()) Object.assign(d, { vendedor: P.vendTx.trim(), lancadoPor: vend, equipe: P.eqTx.trim(), quantidade: parseInt(P.qtd, 10) || null, dataVoo: vooBr() });
      if (bpa()) d.destino = P.destino.trim();
      if (adic()) { d.produto = P.produto.trim(); d.obs = P.obsAd.trim() }
      if (!it.salvo && !it.jaOk) { d.criadoEm = d.atualizadoEm; d.dia = diaLocal(new Date()) } else d.editado = true;
      if (it.dinheiro) {
        const chave = it.moeda + "|" + it.valorTxt; Object.assign(d, { dinheiro: true, valorMoeda: parseNum(it.valorTxt) || 0, cotacao: isPeso(it) ? P.cot : it.cot || "", fotoMini: it.mini || "" });
        if (it.caixaChave !== chave) { d.caixaStatus = "pendente"; it.caixaChave = chave }
      }
      try {
        // a foto grande fica num documento à parte (sem criadoEm, para não entrar nas listas nem gastar leitura à toa)
        if (it.dinheiro && !it.fotoSalva) { await fsx().doc("lancamentos/" + it.codigo + "-FOTO").set({ uid: uid(), fotoDe: it.codigo, foto: it.foto }); it.fotoSalva = true }
        await fsx().doc("lancamentos/" + it.codigo).set(d, { merge: true }); it.salvo = true; it.regErr = "" } catch (e) { it.caixaChave = null; it.regErr = "Não registrou o código (" + (e.code || e.message || e) + "). Copie de novo; se continuar, avise o Vitor." }
    }));
    render();
  }

  /* ---------- postar no Slack (pelo n8n; a chave do Slack fica só lá) ----------
     Todos veem o botão, mas só o master (Vitor Barros ADM) consegue clicar; para os outros, inclusive o perfil de teste, fica travado, "em breve". Tudo vai para o canal teste-robo.
     Para mandar aos canais de venda, ajuste os canais no n8n ("PORTAL - POSTAR VENDA NO SLACK"). */
  const SLACK_URL = "https://brasileirosemushuaia.app.n8n.cloud/webhook/portal-venda-slack";
  const podeSlack = () => !!perfil().master;
  async function postaSlack(it) {
    if (it.slack === "indo" || it.slack === "ok") return;
    it.slack = "indo"; it.slackErr = ""; render();
    try {
      await registra([it]); if (it.regErr) throw new Error("a venda não foi registrada no portal");
      const leg = caps()[P.items.filter(i => i.status !== "lendo").indexOf(it)] || "";
      const fd = new FormData(); fd.append("codigo", it.codigo); fd.append("legenda", leg); fd.append("venda", P.tipo); fd.append("vendedor", $("#ptVend").value.trim()); fd.append("token", await firebase.auth().currentUser.getIdToken()); fd.append("foto", it.file, it.file.name || "comprovante");
      const ctl = new AbortController(), tm = setTimeout(() => ctl.abort(), 60000); let j;
      try { const resp = await fetch(SLACK_URL, { method: "POST", body: fd, signal: ctl.signal }); j = await resp.json() } finally { clearTimeout(tm) }
      if (!j || !j.ok) throw new Error((j && j.erro) || "o Slack não respondeu");
      it.slack = "ok"; it.slackJa = !!j.ja;
    } catch (e) { it.slack = ""; it.slackErr = e.name === "AbortError" || e instanceof TypeError || e instanceof SyntaxError ? "Não tive resposta do Slack. Veja no canal se a venda chegou antes de tentar de novo." : "Não postou no Slack: " + (e.message || e) }
    render();
  }
  // botão do topo: posta todos os comprovantes da venda, um por vez, na ordem das partes
  let slackBusy = false;
  async function postaVenda() {
    if (!podeSlack() || slackBusy || problems().block.length || P.items.some(i => i.status === "lendo")) return;
    slackBusy = true; try { for (const it of P.items.slice()) { await postaSlack(it); if (it.slack !== "ok") break } } finally { slackBusy = false; render() }
  }
  function renderSlack(blocked) {
    const b = $("#ptSlack"); if (!b) return; b.hidden = false; if (!podeSlack()) { b.disabled = true; b.title = "Em breve: a venda vai direto para o Slack"; $("#ptSlackT").textContent = "Postar no Slack 🔒 em breve"; return } const n = P.items.length, ok = P.items.filter(i => i.slack === "ok").length, todos = n > 0 && ok === n;
    b.disabled = slackBusy || !n || blocked || todos || P.items.some(i => i.status === "lendo");
    b.title = !n ? arg() ? "Adicione o print do Soft Tour primeiro" : "Adicione os comprovantes primeiro" : blocked ? "Resolva os avisos em vermelho primeiro" : "Posta a foto e a legenda de cada comprovante no canal da venda";
    $("#ptSlackT").textContent = slackBusy ? (n > 1 ? `Postando ${Math.min(ok + 1, n)} de ${n}…` : "Postando…") : todos ? "Postado no Slack ✓" : ok ? `Postar no Slack (faltam ${n - ok})` : "Postar no Slack";
  }

  /* ---------- lista e conferência (admins e quem autoriza) ---------- */
  let LANC = [], lancOff = null, LROWS = [];
  /* Quem vê o quê nos lançamentos: admin vê tudo; supervisor vê as dele e as dos vendedores ligados a ele na aba Equipe (campo sup).
     O supervisor só passa a ver quando LIBERADO = true. O master pode escolher um supervisor e ver exatamente a lista dele. */
  let US = [];
  const soEquipe = () => novo() && !perfil().admin && !perfil().master && perfil().papel === "supervisor";
  const vePortalLanc = () => LIBERADO && !perfil().admin && !perfil().master ? soEquipe() : podeCorrigir();
  const timeDe = sup => [sup, ...US.filter(u => u.sup === sup).map(u => u.id)];
  const nomeU = id => (US.find(u => u.id === id) || {}).nome || "";
  const filtroEq = () => { const v = $("#ptLSup") ? $("#ptLSup").value : ""; if (soEquipe()) return new Set(timeDe(uid())); if (!v) return null; if (v === "sem") return new Set(US.filter(u => !u.sup && !u.admin && (u.papel || "vendedor") === "vendedor").map(u => u.id)); return new Set(timeDe(v)) };
  async function carregaUs() { try { const s = await fsx().collection("usuarios").get(); US = s.docs.map(d => Object.assign({ id: d.id }, d.data())).filter(u => u.ativo).sort((a, b) => String(a.nome).localeCompare(String(b.nome))) } catch (e) {} }
  function pintaVen() { const el = $("#ptLVen"); if (!el) return; const f = filtroEq(), v = el.value, l = US.filter(u => !f || f.has(u.id)); el.innerHTML = `<option value="">Todos (${l.length})</option>` + l.map(u => `<option value="${esc(u.id)}">${esc(u.nome)}</option>`).join(""); el.value = l.some(u => u.id === v) ? v : "" }
  async function iniciaEq() {
    if (!$("#ptLVen")) return; await carregaUs(); const mostra = !soEquipe(); $("#ptLSupL").hidden = !mostra;
    const sups = US.filter(u => !u.admin && u.papel === "supervisor"), sem = US.filter(u => !u.sup && !u.admin && (u.papel || "vendedor") === "vendedor").length; const v = $("#ptLSup").value;
    $("#ptLSup").innerHTML = `<option value="">Todos</option>` + sups.map(u => `<option value="${esc(u.id)}">${esc(u.nome)} (${timeDe(u.id).length - 1} vendedor${timeDe(u.id).length === 2 ? "" : "es"})</option>`).join("") + (sem ? `<option value="sem">Sem supervisor (${sem})</option>` : ""); $("#ptLSup").value = v; pintaVen();
    $("#ptLSup").onchange = () => { pintaVen(); renderLanc() }; $("#ptLVen").onchange = renderLanc;
  }
  function resumo(rows) {
    const el = $("#ptLResB"); if (!el) return; const g = new Map();
    rows.forEach(r => { const k = r.venda === "taxas" ? "Taxas de embarque" : nomeU(r.uid) || r.vendedor || "?"; const x = g.get(k) || { n: 0, r: 0, p: 0 }; x.n++; if (r.valorPesos != null) x.p += r.valorPesos; else x.r += r.valor || 0; g.set(k, x) });
    el.innerHTML = g.size ? `<table class="t pt-lt"><thead><tr><th>Vendedor</th><th>Lançamentos</th><th>Em reais</th><th>Em pesos</th></tr></thead><tbody>${[...g].sort((a, b) => b[1].n - a[1].n).map(([k, x]) => `<tr><td>${esc(k)}</td><td>${x.n}</td><td>${x.r ? "R$ " + brl(x.r) : "-"}</td><td>${x.p ? "AR$ " + brl(x.p) : "-"}</td></tr>`).join("")}</tbody></table>` : `<p class="pt-mini">Nada nesse filtro.</p>`;
    const f = filtroEq(), n = $("#ptLEqN"), sv = $("#ptLSup").value; n.textContent = soEquipe() ? (f.size > 1 ? "Aqui aparecem as suas vendas e as dos vendedores da sua equipe." : "Nenhum vendedor está ligado a você ainda. Fale com o Vitor.") : sv === "sem" ? "Vendedores sem supervisor marcado na aba Equipe: nenhum supervisor vê as vendas deles." : sv ? `É exatamente isto que ${nomeU(sv)} vê.` : "";
  }
  // supervisor: busca no banco só as vendas da equipe dele (em blocos de 30 pessoas), pelo dia escolhido
  let eqOffs = [];
  function ouveEquipe() {
    eqOffs.forEach(f => f()); eqOffs = []; const ids = timeDe(uid()), dia = $("#ptLDia").value ? $("#ptLDia").value.split("-").reverse().join("/") : "", partes = {}; LANC = [];
    for (let i = 0; i < ids.length; i += 30) { let q = fsx().collection("lancamentos").where("uid", "in", ids.slice(i, i + 30)); if (dia) q = q.where("dia", "==", dia);
      eqOffs.push(q.limit(1000).onSnapshot(s => { partes[i] = s.docs.map(d => Object.assign({ codigo: d.id }, d.data())).filter(r => r.criadoEm); LANC = Object.values(partes).flat().sort((a, b) => String(b.criadoEm).localeCompare(String(a.criadoEm))); renderLanc() }, e => { $("#ptLInfo").textContent = "Não consegui ler as vendas da equipe (" + (e.code || e.message || e) + ")." })) }
  }
  const podeExcluir = () => { const p = perfil(); return !!(p.master || p.admin) };
  async function zerar(passo) {
    const box = $("#ptZBox"); const col = n => fsx().collection(n);
    if (passo === 1) { box.hidden = false; box.innerHTML = "Contando…"; try { const [a, b] = await Promise.all([col("lancamentos").get(), col("autorizacoes").get()]); zerar.ids = { l: a.docs.map(d => d.id), a: b.docs.map(d => d.id) };
      box.innerHTML = `Isso apaga <b>${zerar.ids.l.length} lançamento(s)</b> e <b>${zerar.ids.a.length} código(s) de autorização</b>, de todos os vendedores. <b>Não dá para desfazer.</b> Se quiser guardar, baixe a planilha antes (com o dia vazio).<span class="pt-aut"><input id="ptZTxt" placeholder="digite ZERAR" autocomplete="off"><button class="btn sm danger" type="button" id="ptZOk">Apagar tudo</button><button class="btn sm ghost" type="button" id="ptZNo">Cancelar</button></span>` } catch (e) { box.textContent = "Não consegui contar (" + (e.code || e.message || e) + ")." } return }
    if ($("#ptZTxt").value.trim().toUpperCase() !== "ZERAR") { $("#ptZTxt").focus(); return }
    box.innerHTML = "Apagando…"; let ok = 0, err = 0; const todos = [...zerar.ids.l.map(id => "lancamentos/" + id), ...zerar.ids.a.map(id => "autorizacoes/" + id)];
    for (let i = 0; i < todos.length; i += 20) await Promise.all(todos.slice(i, i + 20).map(p => fsx().doc(p).delete().then(() => ok++, () => err++)));
    box.innerHTML = err ? `Apaguei ${ok}; ${err} não consegui apagar (permissão). Me avise.` : `Pronto: ${ok} registro(s) apagado(s). O portal começa do zero a partir de agora.`; LANC = []; renderLanc(); setTimeout(() => { if (!err) box.hidden = true }, 8000);
  }
  function baixaCsv() {
    const cols = [["Data e hora", r => fmtQuando(r.criadoEm)], ["Código", r => r.codigo], ["Vendedor", r => r.vendedor], ["Equipe", r => r.equipe], ["Venda", r => nomeSetor(r.venda)], ["Agência", r => r.agencia], ["Nº da venda", r => r.numVenda], ["Reserva", r => r.reserva], ["Pagador", r => r.pagador],
      ["Valor (R$)", r => r.valor != null ? brl(r.valor) : ""], ["Valor comissionado (R$)", r => r.valorComissionado != null ? brl(r.valorComissionado) : ""], ["Valor no comprovante", r => r.valorOriginal], ["Moeda", r => r.moeda], ["Forma", r => r.forma], ["Data do comprovante", r => r.dataComp], ["Parte", r => r.parte ? "'" + r.parte : ""], ["Autorizado por", r => r.autorizadoPor],
      ["Vendedor preencheu", r => (r.preenchidoPeloVendedor || []).join(", ")], ["Corrigido depois", r => r.editado ? "sim" : ""], ...(novo() ? [["Produto", r => r.produto], ["Destino", r => r.destino], ["Quantidade", r => r.quantidade], ["Fatura", r => r.venda === "calafate" ? r.fatura || (r.fatura === "" ? "sem fatura" : "") : ""], ["Data do voo", r => r.dataVoo], ["Lançado por", r => r.lancadoPor], ["OS", r => r.os], ["Recebido por", r => r.recebidoPor], ["Total em pesos (AR$)", r => r.valorPesos != null ? brl(r.valorPesos) : ""], ["Pagamentos", r => (r.pagamentos || []).map(p => `${p.forma}: ${p.valores.map(brl).join(" + ")}`).join(" | ")], ["Troco", r => r.troco ? `${MOEDAS[r.troco.moeda].s} ${brl(r.troco.valor)}` : ""], ["Cotação", r => r.cotacao], ["Obs", r => r.obs]] : []), ["Legenda", r => r.legenda]];
    const q = v => { v = String(v == null ? "" : v); return /[;"\n\r]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v };
    const csv = "\ufeff" + [cols.map(c => c[0]).join(";"), ...LROWS.map(r => cols.map(c => q(c[1](r))).join(";"))].join("\r\n");
    const dia = $("#ptLDia").value || "todos"; const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" })); a.download = `lancamentos-portal-${dia}.csv`; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove() }, 1000);
  }
  function buildLanc() {
    const box = $("#ptLanc"); if (!box) return; const ok = vePortalLanc(); box.hidden = !ok; if (!ok) return setTimeout(buildLanc, 3000);
    if (lancOff || !fsx()) return; { const d = new Date(); $("#ptLDia").value = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}` }
    iniciaEq().then(() => { if (soEquipe()) ouveEquipe(); else renderLanc() });
    if (soEquipe()) { lancOff = () => {}; $("#ptLTit").textContent = "Vendas da minha equipe"; $("#ptLDia").addEventListener("change", ouveEquipe) }
    else try { lancOff = fsx().collection("lancamentos").orderBy("criadoEm", "desc").limit(800).onSnapshot(s => { LANC = s.docs.map(d => Object.assign({ codigo: d.id }, d.data())); renderLanc() }, e => { $("#ptLInfo").textContent = "Não consegui ler os lançamentos (" + (e.code || e.message || e) + ")." }) } catch (e) {}
    $("#ptLBusca").addEventListener("input", renderLanc); $("#ptLCsv").addEventListener("click", baixaCsv);
    if (perfil().master) { $("#ptZerar").hidden = false; $("#ptZerar").addEventListener("click", () => zerar(1)); $("#ptZBox").addEventListener("click", e => { if (e.target.id === "ptZOk") zerar(2); if (e.target.id === "ptZNo") $("#ptZBox").hidden = true }) } $("#ptLDia").addEventListener("change", renderLanc);
    $("#ptLBody").addEventListener("click", async e => { const b = e.target.closest("[data-lix]"); if (!b) return; e.stopPropagation(); const c = b.dataset.lix;
      if (b.dataset.conf !== "1") { b.dataset.conf = "1"; b.textContent = "Excluir " + c + "?"; b.classList.add("on"); setTimeout(() => { if (b.isConnected && b.dataset.conf === "1") { b.dataset.conf = ""; b.textContent = "🗑"; b.classList.remove("on") } }, 5000); return }
      b.disabled = true; b.textContent = "Excluindo…"; try { const lx = LANC.find(r => r.codigo === c) || {}, din = lx.dinheiro || (lx.caixaMoedas || []).length; await fsx().doc("lancamentos/" + c).delete(); if (din) await Promise.all(["FOTO", ...(lx.os ? ["ARS", "BRL", "USD", "EUR", "TROCO"] : [])].map(x => fsx().doc("lancamentos/" + c + "-" + x).delete().catch(() => {}))); LANC = LANC.filter(r => r.codigo !== c); renderLanc() } catch (er) { b.disabled = false; b.textContent = "Não consegui (" + (er.code || er.message || er) + ")" } }, true);
    $("#ptLBody").addEventListener("click", e => { const tr = e.target.closest("tr[data-c]"); if (!tr) return; const nx = tr.nextElementSibling; if (nx && nx.classList.contains("pt-lleg")) nx.hidden = !nx.hidden });
  }
  async function renderLanc() {
    const q = norm($("#ptLBusca").value.trim()), dIn = $("#ptLDia").value; const dia = dIn ? dIn.split("-").reverse().join("/") : "";
    const fe = filtroEq(), fv = $("#ptLVen") ? $("#ptLVen").value : "", podeVer = r => (!fe || fe.has(r.uid)) && (!fv || r.uid === fv);
    let rows = LANC.filter(r => podeVer(r) && (!dia || r.dia === dia) && (!q || norm([r.codigo, r.vendedor, r.reserva, r.pagador, r.agencia, r.forma, r.os, r.fatura, r.produto, r.destino].join(" ")).includes(q)));
    const cod = $("#ptLBusca").value.trim().toUpperCase().replace(/^BU-?/, "BU-");
    if (!rows.length && /^BU-[A-Z0-9]{6}$/.test(cod)) { try { const d = await fsx().doc("lancamentos/" + cod).get(); if (d.exists && podeVer(d.data())) rows = [Object.assign({ codigo: d.id }, d.data())] } catch (e) {} }
    LROWS = rows; resumo(rows); const tot = rows.reduce((s, r) => s + (r.valor || 0), 0), totP = rows.reduce((s, r) => s + (r.valorPesos || 0), 0);
    $("#ptLInfo").textContent = rows.length ? `${rows.length} lançamento(s) · R$ ${brl(tot)}${totP ? ` + AR$ ${brl(totP)}` : ""}` : (q ? "Nenhum lançamento com esse código ou nome. Legenda com código que não aparece aqui não passou pelo portal." : "Nenhum lançamento nesse dia.");
    $("#ptLBody").innerHTML = rows.map(r => `<tr data-c="${esc(r.codigo)}"><td>${esc(fmtQuando(r.criadoEm))}</td><td><b>${esc(r.codigo)}</b>${r.editado ? ' <span class="pt-mini">(editado)</span>' : ""}${r.preenchidoPeloVendedor && r.preenchidoPeloVendedor.length ? `<br><span class="pt-mini" title="Campos que a leitura não teve certeza e o vendedor escolheu ou digitou">⚠ vendedor preencheu: ${esc(r.preenchidoPeloVendedor.join(", "))}</span>` : ""}</td><td>${esc(r.vendedor)}</td><td>${r.venda === "agencia" || !r.venda ? "Agência" + (r.agencia ? " · " + esc(r.agencia) : "") : esc(nomeSetor(r.venda))}</td><td>${esc(r.reserva)}${r.os ? `<br><span class="pt-mini">OS ${esc(r.os)}</span>` : ""}</td><td>${esc(r.pagador)}</td><td style="white-space:nowrap">${r.valorPesos != null ? "AR$ " + brl(r.valorPesos) : r.valor != null ? "R$ " + brl(r.valor) : esc(r.valorOriginal)}</td><td>${esc(r.forma)}</td><td>${esc(r.dataComp)}</td><td>${esc(r.parte)}</td><td>${podeExcluir() ? `<button class="pt-lix" type="button" data-lix="${esc(r.codigo)}" title="Excluir este lançamento">🗑</button>` : ""}</td></tr><tr class="pt-lleg" hidden><td colspan="11"><div class="pt-cap" style="margin:4px 0">${esc(r.legenda || "")}</div>${r.autorizadoPor ? `<span class="pt-mini">Comprovante de outro mês autorizado por ${esc(r.autorizadoPor)}.</span>` : ""}</td></tr>`).join("");
  }

  /* ---------- versão nova publicada: avisa e recarrega ---------- */
  const MINHA_V = (() => { const sc = [...document.scripts].find(x => /portal\.js\?v=/.test(x.src)); return sc ? sc.src.split("v=")[1] : "" })();
  async function checaVersao() {
    try { const h = await (await fetch("index.html?nc=" + Date.now(), { cache: "no-store" })).text(); const m = h.match(/portal\.js\?v=(\w+)/); if (!m || !MINHA_V || m[1] === MINHA_V) return;
      if (!P.items.length) { location.reload(); return }
      if (!$("#ptNova")) { const d = document.createElement("div"); d.id = "ptNova"; d.className = "pt-nova"; d.innerHTML = `Saiu uma versão nova do portal. <button type="button" class="btn sm">Atualizar agora</button>`; d.querySelector("button").onclick = () => location.reload(); document.body.appendChild(d) } } catch (e) {}
  }
  setInterval(checaVersao, 120000); setTimeout(checaVersao, 5000); document.addEventListener("visibilitychange", () => { if (!document.hidden) checaVersao() });

  /* ---------- tela ---------- */
  function render() {
    if (!built) return; const pr = problems(); const blocked = pr.block.length > 0; renderSlack(blocked); const C = blocked ? [] : caps();
    { const l = P.produto.split("+").map(x => norm(x.trim())); $("#ptProdB").querySelectorAll("[data-prod]").forEach(b => { const on = l.includes(norm(b.dataset.prod)); b.classList.toggle("on", on); b.setAttribute("aria-pressed", String(on)); b.textContent = (on ? "✓ " : "＋ ") + b.dataset.prod }) }
    renderArg(); $("#ptCotL").hidden = !P.items.some(isPeso);
    { const t = totalComp(), ci = $("#ptCom"); $("#ptComT").textContent = t > 0 ? `(R$ ${brl(t)})` : ""; ci.readOnly = P.comMesmo; if (P.comMesmo) ci.value = t > 0 ? brl(t) : ""; }
    $("#ptCount").textContent = arg() ? "" : P.items.length ? `${P.items.length} comprovante(s)` : "";
    const msg = m => `<div class="pt-msg ${m.x || (m.t && m.t.startsWith("⛔")) ? "x" : "w"}">${m.html || esc(m.t)}</div>`;
    $("#ptTop").innerHTML = (pr.block.length ? pr.block.map(m => msg(Object.assign({ x: true }, m))).join("") : "") + pr.warn.map(msg).join("") + (C.length > 1 ? `<div class="pt-acts" style="margin:6px 0 12px"><button class="btn sm ghost" type="button" data-copyall>Copiar todas as legendas</button></div>` : "");
    const ae = document.activeElement; if (ae && ae.dataset && ae.dataset.autcod) { const id = ae.dataset.autcod, pos = ae.selectionStart; setTimeout(() => { const el = $(`[data-autcod="${id}"]`); if (el) { el.focus(); try { el.setSelectionRange(pos, pos) } catch (e) {} } }, 0) }
    const keep = document.activeElement && document.activeElement.closest(".pt-card") ? { id: document.activeElement.closest(".pt-card").dataset.id, f: document.activeElement.dataset.f, s: document.activeElement.selectionStart } : null;
    if (!P.items.length) { $("#ptList").innerHTML = `<p class="hint">Os comprovantes que você adicionar aparecem aqui, com a legenda pronta para copiar.</p>`; return }
    if (arg()) { $("#ptList").innerHTML = cartaoArg(P.items[0], C[0]); return }
    $("#ptList").innerHTML = P.items.map((it, k) => {
      const vf = v => v ? "" : " vf"; const cap = C[k], esconde = novo() && !it.salvo && !it.jaOk;
      const pic = it.dinheiro ? (it.url ? `<img src="${it.url}" alt="Foto do dinheiro" data-zoom>` : `<label class="pt-foto"><span style="font-size:28px">📷</span>Foto do dinheiro com o papel<input type="file" accept="image/*" capture="environment" data-foto></label>`) : it.isPdf ? (it.thumb ? `<img src="${it.thumb}" alt="" data-zoom>` : `<div class="pt-pdf">PDF</div>`) : `<img src="${it.url}" alt="" data-zoom>`;
      const st = it.status === "lendo" ? `<span class="pt-tag">lendo…</span>` : it.status === "erro" ? `<span class="pt-tag">não li</span>` : `<span class="pt-tag">${esc(it.tipo || "")}</span>`;
      return `<div class="pt-card${it.status === "lendo" ? " pt-blk" : ""}" data-id="${it.id}">${pic}<div style="min-width:0">
        <div class="pt-h"><b>Comprovante ${k + 1} de ${P.items.length}</b>${st}</div>
        ${it.dinheiro ? `<div class="pt-fields">
          <label>Moeda<select data-f="moeda">${Object.keys(MOEDAS).map(m => `<option value="${m}"${it.moeda === m ? " selected" : ""}>${MOEDAS[m].n[0].toUpperCase() + MOEDAS[m].n.slice(1)} (${MOEDAS[m].s})</option>`).join("")}</select></label>
          <label>Valor recebido (${MOEDAS[it.moeda].s})<input data-f="valorTxt" class="${vf(parseNum(it.valorTxt) > 0)}" inputmode="decimal" autocomplete="off" value="${esc(it.valorTxt)}"></label>
          ${estrangeira(it) ? `<label>Cotação (R$ por ${MOEDAS[it.moeda].s} 1)<input data-f="cot" class="${vf(parseNum(it.cot) > 0)}" inputmode="decimal" autocomplete="off" value="${esc(it.cot)}" placeholder="ex.: 5,40"></label>` : ""}
          <label>Quem pagou<input data-f="pagador" class="${vf(it.pagador.trim())}" autocomplete="off" value="${esc(it.pagador)}"></label>
          ${aer() ? `<label>Aéreo neste (R$)<input data-f="aereo" class="${vf(it.aereo !== "")}" inputmode="decimal" value="${esc(it.aereo)}" placeholder="0"></label>` : ""}
        </div>
        <div class="pt-papel">✍️ Escreva num papel <b class="c">${esc(it.codigo)}</b> e o valor${parseNum(it.valorTxt) > 0 ? ` <b>${MOEDAS[it.moeda].s} ${brl(parseNum(it.valorTxt))}</b>` : ""}. Coloque o papel ao lado do dinheiro e tire a foto com as notas aparecendo.</div>
        ${it.url ? `<label class="pt-link" style="display:inline-block;position:relative">📷 Trocar a foto<input type="file" accept="image/*" capture="environment" data-foto></label>` : ""}${it.fotoErr ? `<div class="pt-reg err">⛔ ${esc(it.fotoErr)}</div>` : ""}` : `<div class="pt-fields">
          <label>Pagador<input data-f="pagador"${podeEditar(it, "pagador") ? "" : " readonly"} class="${vf(taxa() || it.pagador || it.semPagador)}" value="${esc(it.pagador)}" placeholder="${it.semPagador ? "usa a reserva" : ""}"></label>
          <label>Valor ${isPeso(it) ? "(AR$)" : "(R$)"}<input data-f="valorTxt"${podeEditar(it, "valorTxt") ? "" : " readonly"} class="${vf(isFinite(parseNum(it.valorTxt)))}" inputmode="decimal" value="${esc(it.valorTxt)}"></label>
          <label>Forma<input data-f="forma"${podeEditar(it, "forma") ? "" : " readonly"} class="${vf(taxa() || it.forma)}" value="${esc(it.forma)}" list="ptFormas"></label>
          <label>Data do comprovante<input data-f="data"${podeEditar(it, "data") ? "" : " readonly"} value="${esc(it.data)}" placeholder="dd/mm/aaaa"></label>
          ${aer() ? `<label>Aéreo neste (R$)<input data-f="aereo" class="${vf(it.aereo !== "")}" inputmode="decimal" value="${esc(it.aereo)}" placeholder="0"></label>` : ""}
        </div>`}
        ${it.livre && it.livre.size && it.status === "ok" ? [...it.livre].filter(f => !taxa() || (f !== "pagador" && f !== "forma")).map(f => { const L = { pagador: "Pagador", valorTxt: "Valor", forma: "Forma", data: "Data" }[f]; const o = (it.opc && it.opc[f]) || []; return `<div class="pt-opc"><span>${L}: não tive certeza.${o.length ? " É algum destes?" : " Digite no campo."}</span>${o.map(v => `<button type="button" class="pt-chip${String(it[f]) === String(v) ? " on" : ""}" data-opc="${f}" data-v="${esc(v)}">${f === "valorTxt" ? (isPeso(it) ? "AR$ " : "R$ ") : ""}${esc(v)}</button>`).join("")}${o.length ? `<span class="pt-mini">ou digite no campo</span>` : ""}</div>` }).join("") : ""}
        ${it.status !== "lendo" && !it.dinheiro ? `<button class="pt-link" type="button" data-reler style="margin-right:14px">↻ Ler de novo</button>` : ""}
        ${cap ? `<div class="pt-cap">${esc(esconde ? cap.replace(it.codigo, "BU-●●●●●●") : cap)}</div><div class="pt-acts"><button class="btn sm" type="button" data-ptcopy>Copiar legenda</button>${navigator.share ? `<button class="btn sm ghost" type="button" data-share>Enviar com a imagem</button>` : ""}<button class="btn sm ghost" type="button" data-up title="Subir">↑</button><button class="btn sm ghost" type="button" data-down title="Descer">↓</button><button class="btn sm ghost danger" type="button" data-del>Remover</button></div>${it.regErr ? `<div class="pt-reg err">⛔ ${esc(it.regErr)}</div>` : it.salvo ? `<div class="pt-reg">${SIM ? "👁 Simulação: a venda não foi registrada." : `✓ Registrado com o código ${esc(it.codigo)}`}</div>` : esconde ? `<div class="pt-reg">🔒 O código só aparece depois que você copia ou posta a legenda. Venda sem código não é válida.</div>` : `<div class="pt-reg pt-mini">O código é registrado quando você copia ou envia a legenda.</div>`}${it.slackErr ? `<div class="pt-reg err">⛔ ${esc(it.slackErr)}</div>` : it.slack === "indo" ? `<div class="pt-reg">Postando no Slack…</div>` : it.slack === "ok" ? `<div class="pt-reg">✓ ${it.slackJa ? "Já estava no Slack, não postei de novo" : "Postado no Slack"}</div>` : ""}`
          : `<p class="pt-mini" style="margin-top:10px">${it.status === "lendo" ? "Lendo o comprovante… (pode levar alguns segundos)" : "A legenda aparece quando os avisos em vermelho forem resolvidos."}</p><div class="pt-acts"><button class="btn sm ghost" type="button" data-up>↑</button><button class="btn sm ghost" type="button" data-down>↓</button><button class="btn sm ghost danger" type="button" data-del>Remover</button></div>`}
      </div></div>`;
    }).join("") + `<datalist id="ptFormas"><option value="PIX Safra"><option value="TED Safra"><option value="ValePay 1x"><option value="ValePay 10x"><option value="ValePay 12x"><option value="Transferência argentina"><option value="Payway 1x"><option value="Direto GTA"></datalist>`;
    if (keep && keep.f) { const el = $(`.pt-card[data-id="${keep.id}"] [data-f="${keep.f}"]`); if (el) { el.focus(); try { el.setSelectionRange(keep.s, keep.s) } catch (e) {} } }
  }
  function onCardInput(e) { const inp = e.target.closest("[data-f]"); if (!inp || inp.readOnly) return; const it = P.items.find(i => String(i.id) === inp.closest(".pt-card").dataset.id); if (!it) return; if (it.manual && it.livre && it.livre.has(inp.dataset.f)) it.manual.add(inp.dataset.f); it[inp.dataset.f] = inp.value; if (it.dinheiro && inp.dataset.f === "moeda") { it.forma = formaDin(it.moeda); it.cot = "" } if (inp.dataset.f === "pagador" && inp.value) it.semPagador = false; clearTimeout(onCardInput.t); onCardInput.t = setTimeout(render, 250) }
  function copyText(t, btn) { const done = () => { if (btn) { const o = btn.textContent; btn.textContent = "Copiado ✓"; setTimeout(() => btn.textContent = o, 1500) } }; if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(t).then(done, () => fallback()); else fallback(); function fallback() { const ta = document.createElement("textarea"); ta.value = t; document.body.appendChild(ta); ta.select(); try { document.execCommand("copy"); done() } catch (e) {} ta.remove() } }
  async function onCardClick(e) {
    const card = e.target.closest(".pt-card"); if (!card) return; const k = P.items.findIndex(i => String(i.id) === card.dataset.id); const it = P.items[k];
    if (e.target.closest("[data-zoom]")) { const src = e.target.src; const w = window.open(); if (w) w.document.write(`<img src="${src}" style="max-width:100%">`); return }
    const op = e.target.closest("[data-opc]"); if (op) { it[op.dataset.opc] = op.dataset.v; it.manual && it.manual.add(op.dataset.opc); render(); return }
    if (e.target.closest("[data-reler]")) { if (it.busy) return; it.busy = true; it.status = "lendo"; it.pedeEdit = false; it.ja = null; it.jaOk = false; render(); read(it, true); return }
    if (e.target.closest("[data-pedeedit]")) { it.pedeEdit = true; render(); return }
    if (e.target.closest("[data-del]")) { if (it.url) URL.revokeObjectURL(it.url); P.items.splice(k, 1); render(); return }
    if (e.target.closest("[data-up]") && k > 0) { P.items.splice(k - 1, 0, P.items.splice(k, 1)[0]); render(); return }
    if (e.target.closest("[data-down]") && k < P.items.length - 1) { P.items.splice(k + 1, 0, P.items.splice(k, 1)[0]); render(); return }
    const cap = caps()[k];
    if (e.target.closest("[data-ptcopy]")) { copyText(cap, e.target.closest("[data-ptcopy]")); registra([it]); return }
    if (e.target.closest("[data-share]")) {
      copyText(cap); registra([it]); const data = { text: cap }; try { if (navigator.canShare && navigator.canShare({ files: [it.file] })) data.files = [it.file] } catch (_) {}
      try { await navigator.share(data) } catch (_) {}
    }
  }

  window.__portalShow = build;
  window.__portalAnalisa = analisa; window.__portalPrep = upscale; window.__portalP = P; window.__portalSoft = analisaSoft; // usado nos testes
  document.addEventListener("click", e => { const b = e.target.closest('nav.tabs [data-tab="portal"]'); if (b) setTimeout(build, 0) });
  // depois de recarregar pelo "Ver como" (ou ao voltar dele), abre a aba certa sozinho
  let abriu = false;
  const abreSim = () => { if (abriu || !(window.BRUSH && window.BRUSH.perfil)) return; let alvo = ""; try { if (window.BRUSH.perfil.master) alvo = simId() ? "portal" : sessionStorage.getItem("voltaEquipe") ? "equipe" : ""; sessionStorage.removeItem("voltaEquipe") } catch (e) {} abriu = true; const b = alvo && document.querySelector(`nav.tabs [data-tab="${alvo}"]`); if (b) setTimeout(() => b.click(), 300) };
  const tryInit = () => { abreSim(); const v = $('[data-view="portal"]'); if (v && !v.hidden) build() }; setInterval(tryInit, 700);
})();
