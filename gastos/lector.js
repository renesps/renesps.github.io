// Lector de resúmenes y facturas (corre en el teléfono de cada usuario).
// Recibe el texto de un mail y/o de su PDF y saca: monto, vencimiento, cuotas a vencer y compras en cuotas.
// No depende de cada banco: busca los rótulos típicos ("Vencimiento", "Saldo actual", "Total a pagar"…)
// y el valor que está al lado o debajo, alineado en la misma columna.
(function (G) {
  'use strict';
  const MES = { ene: 1, feb: 2, mar: 3, abr: 4, may: 5, jun: 6, jul: 7, ago: 8, sep: 9, set: 9, oct: 10, nov: 11, dic: 12,
    jan: 1, apr: 4, aug: 8, dec: 12 };
  const sinTilde = s => s.normalize('NFD').replace(/[̀-ͯ]/g, '');
  const mesDe = s => MES[sinTilde(String(s)).toLowerCase().slice(0, 3)] || 0;
  const pad = n => String(n).padStart(2, '0');
  const iso = (y, m, d) => y + '-' + pad(m) + '-' + pad(d);
  const DIA = 864e5;

  // ---------- montos ----------
  // "45.458,48"  "$207.130,00"  "- $ 83,01"  "22.438,96-"  "U$S 10,02"  "8416,19"
  const RE_MONTO = /(-\s*)?(U\$S|US\$|USD|u\$s|\$)?\s?(\d{1,3}(?:\.\d{3})+(?:,\d{1,2})?|\d+,\d{2}|\d{1,3}(?:,\d{3})+\.\d{2}|\d+)(-)?(?!\d)(?!\s?%)/g;
  function aNumero(t) {
    if (/,\d{1,2}$/.test(t)) return parseFloat(t.replace(/\./g, '').replace(',', '.'));
    if (/,\d{3}/.test(t) && /\.\d{2}$/.test(t)) return parseFloat(t.replace(/,/g, ''));
    if (/^\d{1,3}(\.\d{3})+$/.test(t)) return parseFloat(t.replace(/\./g, ''));
    return parseFloat(t);
  }
  function montos(s) {
    const out = []; let m; RE_MONTO.lastIndex = 0;
    while ((m = RE_MONTO.exec(s))) {
      const cur = m[2] || '', t = m[3];
      // sin signo de moneda solo vale si tiene decimales con coma (evita años, números de cuenta, etc.)
      if (!cur && !/,\d{2}$/.test(t)) continue;
      if (cur === '$' && /^\d+$/.test(t) && t.length > 9) continue;
      const v = aNumero(t); if (isNaN(v)) continue;
      out.push({ v: (m[1] || m[4]) ? -v : v, usd: /U|u/.test(cur), i: m.index });
    }
    return out;
  }

  // ---------- fechas ----------
  function fechas(s, ref) {
    const out = [], y0 = ref.getFullYear();
    const push = (y, mo, d, i) => {
      if (!(mo >= 1 && mo <= 12 && d >= 1 && d <= 31)) return;
      if (y == null) {               // sin año: el más cercano a la fecha del mail
        let best = null;
        [y0 - 1, y0, y0 + 1].forEach(yy => { const t = new Date(yy, mo - 1, d); if (best === null || Math.abs(t - ref) < Math.abs(best - ref)) best = t; });
        y = best.getFullYear();
      }
      y = +y; if (y < 100) y += 2000;
      if (y < 2000 || y > 2100) return;
      out.push({ iso: iso(y, mo, d), i });
    };
    let m;
    const r1 = /(?<![\d.,])(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{4}|\d{2})(?![\d.,]*\d)/g;
    while ((m = r1.exec(s))) push(m[3], +m[2], +m[1], m.index);
    const r2 = /(?<!\d)(20\d{2})-(\d{2})-(\d{2})(?!\d)/g;
    while ((m = r2.exec(s))) push(m[1], +m[2], +m[3], m.index);
    const r3 = /(?<![\d,.])(\d{1,2})(?:\s+de\s+|[\s\-]+)([A-Za-zÁÉÍÓÚáéíóú]{3,10})\.?(?:(?:\s+de\s+|[\s\-]+)(\d{4}|\d{2})(?![\d,]))?/g;
    while ((m = r3.exec(s))) { const mo = mesDe(m[2]); if (mo && (m[2].length <= 4 || /^(enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|setiembre|octubre|noviembre|diciembre)$/i.test(sinTilde(m[2])))) push(m[3] == null ? null : m[3], mo, +m[1], m.index); }
    return out.sort((a, b) => a.i - b.i);
  }

  // ---------- rótulos ----------
  const VENC = /vencimiento(?!s)(?:\s+actual)?|venc\.|\bvence(?:\s+el)?\b|\bvto\.?\b|fecha\s+l[ií]mite|fecha\s+de\s+pago|pag[aá]\s+antes|debitaremos|haremos\s+el\s+d[eé]bito|se\s+debitar[aá]|d[eé]bito\s+autom[aá]tico/i;
  const VENC_NO = /anterior|pr[oó]xim|siguiente|\b2\s*(?:do|°|º)\b|\b3\s*(?:er|°|º)\b|cierre/i;
  const MONTO_ROT = [
    /total\s+a\s+pagar/i, /saldo\s+a\s+pagar/i, /importe\s+a\s+pagar/i, /monto\s+a\s+pagar/i, /total\s+a\s+abonar/i,
    /saldo\s+actual/i, /balance\s+total\s+(?:en\s+)?pesos/i, /saldo\s+en\s+pesos/i, /total\s+en\s+pesos/i,
    /saldo\s+total/i, /importe\s+total/i, /total\s+(?:de\s+)?(?:tu|su)\s+(?:tarjeta|factura|resumen)/i,
    /monto\s+total/i, /total\s+factura/i, /saldo\s*\$/i, /\bimporte\b/i, /\btotal\b/i
  ];
  const MONTO_NO = /m[ií]nimo|anterior|l[ií]mite|pendiente|consumos|subtotal|d[oó]lares|u\$s|usd|financ|inter[eé]s|impuesto|iva\b|cuota|comisi|pagos?\s+en|bonif|promo|ahorr|descuento/i;
  const USD_ROT = /(?:saldo|total|balance)[^\n]{0,25}?(?:u\$s|usd|d[oó]lares)/i;

  // Arma renglones: [{items:[{s,x,w}]}]. Del PDF vienen con posición; del mail, un ítem por renglón.
  function renglonesTexto(t) {
    return String(t).split(/\n+/).map(l => l.replace(/\s+/g, ' ').trim()).filter(Boolean).map(l => ({ items: [{ s: l, x: 0, w: 0 }] }));
  }
  const centro = it => it.x + it.w / 2;

  // Valor (fecha o monto) que corresponde a un rótulo: a su derecha, o en el renglón de abajo/arriba alineado en la columna.
  function valorDe(R, li, ii, fin, sacar) {
    const L = R[li], it = L.items[ii];
    let v = sacar(it.s.slice(fin), it, fin); if (v) return v;
    for (let k = ii + 1; k < L.items.length && k <= ii + 3; k++) { v = sacar(L.items[k].s, L.items[k], 0); if (v) return v; }
    const posicional = it.w > 0;
    if (!posicional && fin > 0) {                       // en mails el valor a veces va justo antes del rótulo
      const antes = it.s.slice(Math.max(0, fin - 90), fin).replace(/[^\n]*$/, m => m);
      const ini = antes.search(/[^|.:;]*$/);
      v = sacar(antes.slice(Math.max(0, ini - 40)), it, 0, true); if (v) return v;
    }
    for (const d of [1, 2, -1]) {
      const R2 = R[li + d]; if (!R2) continue;
      if (posicional) {
        const c = centro(it), tol = Math.max(30, it.w / 2 + 18);
        const cand = R2.items.filter(x => Math.abs(centro(x) - c) <= tol).sort((a, b) => Math.abs(centro(a) - c) - Math.abs(centro(b) - c));
        for (const x of cand) { v = sacar(x.s, x, 0); if (v) return v; }
      } else if (d > 0) {
        v = sacar(R2.items.map(x => x.s).join(' '), null, 0); if (v) return v;
      }
    }
    return null;
  }

  function analizar(entrada) {
    // entrada: {texto, renglones?, asunto, de, recibido(Date)}
    const ref = entrada.recibido || new Date();
    const R = entrada.renglones && entrada.renglones.length ? entrada.renglones : renglonesTexto(entrada.texto || '');
    const asunto = entrada.asunto || '';
    if (asunto) R.unshift({ items: [{ s: asunto, x: 0, w: 0 }] });
    const plano = R.map(L => L.items.map(x => x.s).join(' ')).join('\n');
    const desde = new Date(ref.getTime() - 12 * DIA), hasta = new Date(ref.getTime() + 75 * DIA);
    const enRango = f => { const d = new Date(f + 'T12:00'); return d >= desde && d <= hasta; };

    // --- vencimiento ---
    let due = null, dueAt = null;
    const sacarFecha = (s) => { const f = fechas(s, ref).find(x => enRango(x.iso)); return f ? f.iso : null; };
    outer: for (let li = 0; li < R.length; li++) {
      const L = R[li];
      for (let ii = 0; ii < L.items.length; ii++) {
        const s = L.items[ii].s, re = new RegExp(VENC.source, 'gi'); let m;
        while ((m = re.exec(s))) {
          const antes = s.slice(Math.max(0, m.index - 12), m.index), despues = s.slice(m.index + m[0].length, m.index + m[0].length + 12);
          if (VENC_NO.test(antes.split(/vencimiento|venc\.|vto/i).pop()) || /^\s*(?:anterior|pr[oó]xim)/i.test(despues)) continue;
          // "vence el 10/12" puede estar antes o después en el mismo renglón
          const f = valorDe(R, li, ii, m.index + m[0].length, sacarFecha);
          if (f) { due = f; dueAt = { li, ii }; break outer; }
        }
      }
    }
    // sin rótulo: la primera fecha del resumen posterior al día en que llegó (y dentro de 40 días)
    if (!due && /resumen|tarjeta|factura|liquidaci|cup[oó]n|boleta/i.test(plano)) {
      const hoy = iso(ref.getFullYear(), ref.getMonth() + 1, ref.getDate()), lim = new Date(ref.getTime() + 40 * DIA);
      const f = fechas(plano, ref).map(x => x.iso).filter(x => x > hoy && new Date(x + 'T12:00') <= lim).sort()[0];
      if (f) due = f;
    }

    // --- monto en pesos ---
    let amount = null, amtLine = -1;
    const sacarMonto = (s) => { const a = montos(s).find(x => !x.usd); return a ? a : null; };
    for (const rot of MONTO_ROT) {
      for (let li = 0; li < R.length && amount === null; li++) {
        const L = R[li];
        for (let ii = 0; ii < L.items.length; ii++) {
          const s = L.items[ii].s, m = rot.exec(s); if (!m) continue;
          const ctx = s.slice(Math.max(0, m.index - 14), m.index + m[0].length + 12);
          if (MONTO_NO.test(ctx)) continue;
          const a = valorDe(R, li, ii, m.index + m[0].length, sacarMonto);
          if (a) { amount = Math.max(0, a.v); amtLine = li; break; }
        }
      }
      if (amount !== null) break;
    }
    // sin rótulo: el monto alineado debajo del vencimiento, o el más cercano al rótulo de vencimiento
    if (amount === null && dueAt) {
      const a = valorDe(R, dueAt.li, dueAt.ii, 0, s => { const x = montos(s).find(y => !y.usd && Math.abs(y.v) >= 1); return x || null; });
      if (a) amount = Math.max(0, a.v);
    }

    // --- dólares (tarjetas) ---
    let usd = 0;
    for (let li = 0; li < R.length; li++) {
      const L = R[li];
      for (let ii = 0; ii < L.items.length; ii++) {
        const s = L.items[ii].s, m = USD_ROT.exec(s); if (!m) continue;
        if (/m[ií]nimo|anterior|l[ií]mite|gastos|consumos|pagos?\s+en/i.test(s.slice(Math.max(0, m.index - 12), m.index + m[0].length + 8))) continue;
        const a = valorDe(R, li, ii, m.index + m[0].length, s2 => { const x = montos(s2); return x.length ? x[0] : null; });
        if (a) { usd = Math.max(0, a.v); break; }
      }
      if (usd) break;
    }
    if (!usd && amtLine >= 0) {             // "TOTAL A PAGAR 8.416,19 10,02" con columnas PESOS / DÓLARES
      const vals = montos(R[amtLine].items.map(x => x.s).join(' ')).filter(x => !x.usd);
      const hayCol = R.slice(Math.max(0, amtLine - 30), amtLine).some(L => /d[oó]lares/i.test(L.items.map(x => x.s).join(' ')) && /pesos/i.test(L.items.map(x => x.s).join(' ')));
      if (vals.length === 2 && hayCol) usd = Math.max(0, vals[1].v);
    }

    const tarjeta = /tarjeta|resumen|visa|master|american\s+express|amex|cabal|naranja/i.test(asunto + ' ' + plano.slice(0, 1500));
    return {
      due, amount, usd: Math.round(usd * 100) / 100,
      tarjeta, marca: marca(asunto + ' ' + plano.slice(0, 3000)),
      cuotas: cuotasAVencer(R, ref), detalle: comprasEnCuotas(R)
    };
  }

  function marca(t) {
    if (/american\s+express|\bamex\b/i.test(t)) return 'American Express';
    if (/mastercard|master\s*card/i.test(t)) return 'Mastercard';
    if (/\bvisa\b/i.test(t)) return 'Visa';
    if (/\bcabal\b/i.test(t)) return 'Cabal';
    if (/naranja/i.test(t)) return 'Naranja';
    return '';
  }

  // Tabla "Cuotas a vencer": montos de los próximos meses (el primero es el próximo resumen).
  function cuotasAVencer(R, ref) {
    const li = R.findIndex(L => /cuotas\s+a\s+vencer/i.test(L.items.map(x => x.s).join(' ')));
    if (li < 0) return [];
    const txt = R.slice(li, li + 14).map(L => L.items.map(x => x.s).join(' ')).join(' ').replace(/^.*?cuotas\s+a\s+vencer:?/i, '');
    const re = /([A-Za-zÁÉÍÓÚáéíóú]{3,10})[\-\/](\d{2})\b|\b(20\d{2})-(\d{2})(?!-\d)|(-?\$?\s?\d{1,3}(?:\.\d{3})*,\d{2})/g;
    const pend = [], pares = []; let m;
    while ((m = re.exec(txt)) && pares.length < 6) {
      if (m[1] && mesDe(m[1])) pend.push((2000 + +m[2]) + '-' + pad(mesDe(m[1])));
      else if (m[3]) pend.push(m[3] + '-' + m[4]);
      else if (m[5] && pend.length) pares.push([pend.shift(), aNumero(m[5].replace(/[$\s]/g, ''))]);
    }
    pend.forEach(k => pares.push([k, 0]));
    if (pares.length < 3) return [];
    pares.sort((a, b) => a[0] < b[0] ? -1 : 1);
    return pares.slice(0, 6).map(x => Math.max(0, Math.round(x[1] * 100) / 100));
  }

  // Compras en cuotas: renglones que empiezan con fecha y tienen "k/n" o "cuota k de n" y un monto al final.
  function comprasEnCuotas(R) {
    const out = [], vistos = {};
    const FECHA_INI = /^(\d{1,2}[.\-\/]\d{1,2}[.\-\/]\d{2,4}|\d{1,2}-[A-Za-z]{3}-\d{2,4}|20\d{2}-\d{2}-\d{2}|\d{1,2}\s+[A-Za-z]{3}\s+\d{2})\s+/;
    R.forEach(L => {
      const s = L.items.map(x => x.s).join(' ').replace(/\s+/g, ' ').trim();
      const f = s.match(FECHA_INI); if (!f) return;
      let rest = s.slice(f[0].length);
      const q = rest.match(/(?:\bcuota\s*|\bC\.)?(\d{1,2})\s*(?:\/|\bde\b)\s*(\d{1,2})(?!\d|[.,]\d)/i);
      if (!q) return;
      const k = +q[1], n = +q[2];
      if (!(k >= 1 && n >= k && n <= 60 && n > 1)) return;
      const tras = rest.slice(q.index + q[0].length);
      const ms = montos(tras).filter(x => !x.usd); if (!ms.length) return;
      const a = ms[ms.length - 1].v; if (!(a > 0)) return;
      let d = rest.slice(0, q.index)
        .replace(/\b\d{5,}\*?[A-Z]?\b/g, ' ').replace(/^[\s*\-]+/, '')       // comprobantes / referencias
        .replace(/\b(cuota|c\.)\s*$/i, '').replace(/\s+-\s*$/, '').replace(/[\s*\-]+$/, '').replace(/\s+/g, ' ').trim();
      if (!d || d.length < 2) return;
      d = d.slice(0, 40);
      const id = d + k + n + a; if (vistos[id]) return; vistos[id] = 1;
      out.push({ d, k, n, a: Math.round(a * 100) / 100 });
    });
    return out;
  }

  // ---------- PDF (pdf.js) ----------
  async function renglonesPdf(pdfjsLib, data) {
    const doc = await pdfjsLib.getDocument({ data, isEvalSupported: false }).promise;
    const R = [];
    const paginas = Math.min(doc.numPages, 6);
    for (let p = 1; p <= paginas; p++) {
      const tc = await (await doc.getPage(p)).getTextContent();
      const it = tc.items.filter(i => i.str && i.str.trim()).map(i => ({ s: i.str.trim(), x: i.transform[4], y: i.transform[5], w: i.width || 0 }));
      it.sort((a, b) => Math.abs(b.y - a.y) > 3 ? b.y - a.y : a.x - b.x);
      let cur = null;
      it.forEach(i => { if (!cur || Math.abs(i.y - cur.y) > 3) { cur = { y: i.y, items: [] }; R.push(cur); } cur.items.push(i); });
    }
    return R;
  }

  G.Lector = { analizar, renglonesPdf, renglonesTexto, montos, fechas, marca };
})(typeof window !== 'undefined' ? window : globalThis);
