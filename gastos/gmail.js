// Lectura de Gmail desde el teléfono de cada usuario (sin servidor): busca resúmenes y facturas,
// los lee con lector.js y los carga solos. El permiso de Gmail queda solo en este dispositivo.
const GM_CLIENT = '188623672985-agcv3ef531dgf5putlr434sn3a3t93rs.apps.googleusercontent.com';
const GM_SCOPE = 'https://www.googleapis.com/auth/gmail.readonly';
const GM_QUERY = 'newer_than:40d -in:sent -category:promotions -category:social ' +
  '(resumen OR factura OR vencimiento OR vence OR "a pagar" OR debitaremos OR "débito automático" OR cupón OR boleta OR liquidación OR "saldo total")';
const GM_MAX = 40;

// Bancos y servicios conocidos (por dominio del remitente) para mostrar un nombre lindo.
const GM_NOMBRES = {
  'bancogalicia': 'Galicia', 'galicia': 'Galicia', 'santander': 'Santander', 'bbva': 'BBVA', 'macro': 'Macro', 'bna': 'Banco Nación',
  'bancoprovincia': 'Provincia', 'bancoprovinciamail': 'Provincia', 'eresumen': 'Provincia', 'icbc': 'ICBC', 'hsbc': 'HSBC',
  'itau': 'Itaú', 'credicoop': 'Credicoop', 'bancociudad': 'Ciudad', 'supervielle': 'Supervielle', 'patagonia': 'Patagonia',
  'brubank': 'Brubank', 'uala': 'Ualá', 'naranjax': 'Naranja X', 'naranja': 'Naranja', 'mercadopago': 'Mercado Pago',
  'americanexpress': 'American Express', 'personal': 'Personal', 'claro': 'Claro', 'movistar': 'Movistar', 'telecentro': 'Telecentro',
  'edenor': 'Edenor', 'edesur': 'Edesur', 'edelap': 'Edelap', 'metrogas': 'Metrogas', 'naturgy': 'Naturgy', 'camuzzigas': 'Camuzzi',
  'aysa': 'AySA', 'absa': 'ABSA', 'flow': 'Flow', 'directv': 'DirecTV', 'telecom': 'Telecom', 'fibertel': 'Fibertel',
  'serviciosiro': 'Expensas', 'fiwind': 'Fiwind', 'arca': 'ARCA', 'afip': 'ARCA', 'osde': 'OSDE', 'swissmedical': 'Swiss Medical',
  'galeno': 'Galeno', 'medife': 'Medifé', 'omint': 'Omint'
};
// Remitentes de René: usan los conceptos que ya tiene creados.
const GM_PROPIOS = [
  [/e-resumen@bancogalicia/i, 'mc-galicia'], [/info@eresumen\.com/i, 'visa-provincia'], [/info@brubank\.com/i, 'visa-brubank'],
  [/facturacion@email\.personal/i, 'personal'], [/camuzzigas/i, 'camuzzi'], [/eprovincia@bancoprovinciamail/i, 'mc-provincia'],
  [/serviciosiro/i, 'expensas'], [/no-responder@mercadopago/i, 'mc-mp']
];

let GM = { token: null, exp: 0, busy: false, err: '', last: 0, prueba: null };
// ?gm=1: modo prueba para quien usa el script propio: lee su Gmail y muestra lo que encuentra, sin tocar sus datos.
const GM_PRUEBA = /[?&]gm=1/.test(location.search);
try { GM.last = +localStorage.getItem('gmLast') || 0; } catch (e) {}

function gmOn() { try { return localStorage.getItem('gmOn') === '1'; } catch (e) { return false; } }
function cargarScript(src) {
  return new Promise((ok, mal) => { if (document.querySelector('script[src="' + src + '"]')) return ok();
    const s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = () => mal(new Error('no cargó ' + src)); document.head.appendChild(s); });
}

// Pide el permiso de Gmail (ventanita de Google). Tiene que llamarse desde un toque del usuario.
async function gmPedirToken() {
  if (GM.token && Date.now() < GM.exp - 60e3) return GM.token;
  try { const t = JSON.parse(sessionStorage.getItem('gmTok') || 'null'); if (t && Date.now() < t.exp - 60e3) { GM.token = t.token; GM.exp = t.exp; return GM.token; } } catch (e) {}
  await cargarScript('https://accounts.google.com/gsi/client');
  const u = window.cloudUser;
  return new Promise((ok, mal) => {
    const tc = google.accounts.oauth2.initTokenClient({
      client_id: GM_CLIENT, scope: GM_SCOPE, hint: u && u.email || undefined,
      callback: r => {
        if (r.error || !r.access_token) return mal(new Error(r.error_description || r.error || 'sin permiso'));
        if (!google.accounts.oauth2.hasGrantedAllScopes(r, GM_SCOPE)) return mal(new Error('No se marcó el permiso para leer los mails.'));
        GM.token = r.access_token; GM.exp = Date.now() + (r.expires_in || 3600) * 1000;
        try { sessionStorage.setItem('gmTok', JSON.stringify({ token: GM.token, exp: GM.exp })); localStorage.setItem('gmOn', '1'); } catch (e) {}
        ok(GM.token);
      },
      error_callback: e => mal(new Error(e && e.type === 'popup_closed' ? 'Cerraste la ventana de Google.' : (e && e.message) || 'no se pudo abrir Google'))
    });
    tc.requestAccessToken({ prompt: gmOn() ? '' : 'consent' });
  });
}

async function gmApi(path) {
  const r = await fetch('https://gmail.googleapis.com/gmail/v1/users/me/' + path, { headers: { Authorization: 'Bearer ' + GM.token } });
  if (r.status === 401) { GM.token = null; try { sessionStorage.removeItem('gmTok'); } catch (e) {} throw new Error('El permiso venció, tocá "Buscar facturas".'); }
  if (!r.ok) throw new Error('Gmail ' + r.status);
  return r.json();
}
const b64 = s => { s = s.replace(/-/g, '+').replace(/_/g, '/'); const bin = atob(s); const u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); return u; };
const b64txt = s => new TextDecoder('utf-8').decode(b64(s));
function htmlATexto(h) {
  h = h.replace(/<(br|\/p|\/div|\/tr|\/h\d|\/li|\/table)[^>]*>/gi, '\n').replace(/<\/t[dh]>/gi, ' | ');
  const d = new DOMParser().parseFromString(h, 'text/html');
  d.querySelectorAll('style,script,head').forEach(x => x.remove());
  return (d.body ? d.body.textContent : '').replace(/[ \t ]+/g, ' ').replace(/\n\s*\n+/g, '\n');
}
function partes(p, out) { out = out || []; out.push(p); (p.parts || []).forEach(x => partes(x, out)); return out; }

let pdfjsListo = null;
function cargarPdfjs() {
  if (!pdfjsListo) pdfjsListo = cargarScript('https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js').then(() => {
    pdfjsLib.GlobalWorkerOptions.workerSrc = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js'; return pdfjsLib; });
  return pdfjsListo;
}

function gmNombre(de, marca, txt) {
  const mail = (de.match(/<([^>]+)>/) || [, de])[1].trim().toLowerCase();
  const dom = mail.split('@')[1] || '';
  const partesDom = dom.split('.');
  let nom = '';
  for (const p of partesDom) if (GM_NOMBRES[p]) { nom = GM_NOMBRES[p]; break; }
  if (!nom) {
    const disp = (de.match(/^"?([^"<]+?)"?\s*</) || [])[1] || '';
    nom = /^(info|no-?reply|noreply|e-?resumen|notificaciones|facturacion|avisos?|resumen|mail)$/i.test(disp.trim()) || !disp ? '' : disp.trim();
    if (!nom) { const raiz = partesDom.find(p => p.length > 3 && !/^(mail|email|e-mail|com|net|info|notificaciones)$/.test(p)) || partesDom[0] || 'Factura'; nom = raiz[0].toUpperCase() + raiz.slice(1); }
  }
  if (nom === 'Fiwind' && /ARCA|AFIP/.test(txt)) nom = 'Monotributo';
  if (marca && nom.toLowerCase().indexOf(marca.toLowerCase()) < 0) nom = (marca + ' ' + nom).trim();
  return { nom: nom.slice(0, 40), mail, dom };
}
const slug = s => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

// Lee un mail y devuelve las facturas que encuentra (0, 1 o 2 si hay dólares).
async function gmLeerMail(id) {
  const m = await gmApi('messages/' + id + '?format=full');
  const H = {}; (m.payload.headers || []).forEach(h => H[h.name.toLowerCase()] = h.value);
  const asunto = H.subject || '', de = H.from || '', recibido = new Date(+m.internalDate);
  const ps = partes(m.payload);
  let texto = '';
  const plano = ps.find(p => p.mimeType === 'text/plain' && p.body && p.body.data);
  const html = ps.find(p => p.mimeType === 'text/html' && p.body && p.body.data);
  if (html) texto = htmlATexto(b64txt(html.body.data)); else if (plano) texto = b64txt(plano.body.data);
  const deMail = Lector.analizar({ asunto, texto, recibido });
  let res = deMail;
  const pdf = ps.find(p => (p.mimeType === 'application/pdf' || /\.pdf$/i.test(p.filename || '')) && p.body && p.body.attachmentId && (p.body.size || 0) < 4e6);
  if (pdf) {
    try {
      const lib = await cargarPdfjs();
      const at = await gmApi('messages/' + id + '/attachments/' + pdf.body.attachmentId);
      const R = await Lector.renglonesPdf(lib, b64(at.data));
      const dePdf = Lector.analizar({ asunto, renglones: R, recibido });
      res = { ...dePdf, due: deMail.due || dePdf.due, amount: deMail.amount != null && deMail.due ? deMail.amount : dePdf.amount,
        usd: deMail.usd || dePdf.usd, marca: deMail.marca || dePdf.marca, tarjeta: deMail.tarjeta || dePdf.tarjeta };
    } catch (e) { console.warn('pdf', e); }     // PDF con clave u otro problema: queda lo que dice el mail
  }
  if (!res.due || res.amount == null) return [];
  const n = gmNombre(de, res.marca, asunto + ' ' + texto.slice(0, 2000));
  const propio = GM_PROPIOS.find(x => x[0].test(n.mail));
  const key = propio ? propio[1] : 'g-' + slug(n.dom.split('.').slice(0, 2).join('-') + (res.marca ? '-' + res.marca : ''));
  const base = { msgId: id, received: +recibido, due: res.due, kind: res.tarjeta ? 'Tarjeta de crédito' : 'Servicio', name: n.nom };
  const out = [{ ...base, key, amount: Math.round(res.amount * 100) / 100, currency: 'ARS', cuotas: res.cuotas, detalle: res.detalle }];
  if (res.usd > 0) out.push({ ...base, key: key + '-usd', name: n.nom + ' (USD)', amount: res.usd, currency: 'USD' });
  return out;
}

// Busca facturas nuevas. interactivo=true cuando viene de un toque (puede abrir la ventana de Google).
async function gmBuscar(interactivo) {
  if (GM.busy) return; GM.busy = true; GM.err = ''; renderSetup();
  try {
    if (interactivo) await gmPedirToken();
    else { try { const t = JSON.parse(sessionStorage.getItem('gmTok') || 'null'); if (t && Date.now() < t.exp - 60e3) { GM.token = t.token; GM.exp = t.exp; } } catch (e) {} if (!GM.token) return; }
    const lista = await gmApi('messages?maxResults=' + GM_MAX + '&q=' + encodeURIComponent(GM_QUERY));
    const ids = (lista.messages || []).map(x => x.id);
    let cache = {}; try { cache = JSON.parse(localStorage.getItem('gmCache') || '{}'); } catch (e) {}
    const nuevos = ids.filter(id => !(id in cache));
    for (let i = 0; i < nuevos.length; i += 4) {
      await Promise.all(nuevos.slice(i, i + 4).map(async id => { try { cache[id] = await gmLeerMail(id); } catch (e) { if (/venció/.test(e.message)) throw e; console.warn(id, e); } }));
    }
    const vivo = {}; ids.forEach(id => { if (cache[id]) vivo[id] = cache[id]; });
    try { localStorage.setItem('gmCache', JSON.stringify(vivo)); } catch (e) {}
    GM.last = Date.now(); try { localStorage.setItem('gmLast', String(GM.last)); } catch (e) {}
    gmAplicar(vivo);
  } catch (e) { GM.err = e.message || String(e); }
  finally { GM.busy = false; renderSetup(); }
}

// Se queda con la factura más reciente de cada concepto, crea los conceptos que falten y las pasa a la app.
function gmAplicar(cache) {
  if (!cache) { try { cache = JSON.parse(localStorage.getItem('gmCache') || '{}'); } catch (e) { cache = {}; } }
  const ult = {};
  Object.values(cache).flat().forEach(b => { if (!b) return; const k = b.key; if (!ult[k] || ult[k].received < b.received) ult[k] = b; });
  const bills = Object.values(ult);
  if (GM_PRUEBA && S.avisosUrl) { GM.prueba = bills.sort((a, b) => a.due.localeCompare(b.due)); renderSetup(); return; }
  let nuevo = false;
  const bloq = new Set(S.blocked || []);
  bills.forEach(b => {
    if (bloq.has(b.key)) return;
    if (!S.concepts.some(c => c.id === b.key)) {
      S.concepts.push({ id: b.key, name: b.name, kind: b.kind, currency: b.currency, day: +b.due.slice(8, 10), auto: true }); nuevo = true;
    }
  });
  if (nuevo) save();
  AV = bills.filter(b => !bloq.has(b.key));
  renderAvisos(); renderCuotas();
}

// ---------- tarjeta de primeros pasos para usuarios nuevos ----------
function esIphone() { return /iPhone|iPad/.test(navigator.userAgent); }
function enPantallaInicio() { return window.navigator.standalone === true || matchMedia('(display-mode: standalone)').matches; }
function renderSetup() {
  const el = document.getElementById('setup'); if (!el) return;
  if (S.avisosUrl && !GM_PRUEBA) { el.innerHTML = ''; return; }        // usa el script propio (René)
  if (S.avisosUrl && GM_PRUEBA) {
    el.innerHTML = `<div class="av"><h4><span>🧪 Prueba de lectura de Gmail</span></h4>
      <div class="btns" style="margin:0 0 8px"><button class="btn primary" id="gmb">${GM.busy ? 'Leyendo…' : 'Leer mi Gmail'}</button></div>
      ${GM.err ? `<div class="err">${esc(GM.err)}</div>` : ''}
      ${(GM.prueba || []).map(b => `<div class="avrow"><div class="body"><div class="name">${esc(b.name)} <small style="color:var(--muted)">${esc(b.key)}</small></div>
        <div class="sub">${money(b.amount, b.currency)} · vence ${fmtDate(b.due)}${b.cuotas && b.cuotas.length ? ' · cuotas ' + b.cuotas.map(x => nf.format(x)).join('/') : ''}${b.detalle && b.detalle.length ? ' · ' + b.detalle.map(x => esc(x.d) + ' ' + x.k + '/' + x.n).join(', ') : ''}</div></div></div>`).join('')}
      ${GM.prueba && !GM.prueba.length ? '<div class="sub">No encontré nada.</div>' : ''}</div>`;
    const b = document.getElementById('gmb'); if (b) b.onclick = () => gmBuscar(true);
    return;
  }
  const u = window.cloudUser;
  if (!u) { el.innerHTML = ''; return; }
  const pasos = [
    { ok: true, t: 'Entraste con Google' },
    { ok: gmOn(), t: 'Conectar tu Gmail', d: 'Para cargar solos los resúmenes y facturas. Google te va a avisar que la app no está verificada: tocá “Configuración avanzada” → “Ir a Gastos”.', b: 'gmc', bt: 'Conectar Gmail' },
    { ok: !!localStorage.getItem('pushOn'), t: 'Activar notificaciones', d: 'Te avisa el día anterior a cada vencimiento.', b: 'gmn', bt: 'Activar', need: !esIphone() || enPantallaInicio() },
    { ok: !esIphone() || enPantallaInicio(), t: 'Agregar a la pantalla de inicio', d: 'En Safari: botón Compartir → “Agregar a inicio”. Después abrí la app desde el ícono (iPhone lo pide para las notificaciones).' }
  ];
  const faltan = pasos.filter(p => !p.ok);
  let h = '';
  if (faltan.length) {
    h = `<div class="av"><h4><span>Primeros pasos</span><span>${pasos.length - faltan.length}/${pasos.length}</span></h4>` +
      pasos.map(p => `<div class="avrow"><div class="body"><div class="name">${p.ok ? '✅' : '◻️'} ${p.t}</div>
        ${!p.ok && p.d ? `<div class="sub">${p.d}</div>` : ''}</div>
        ${!p.ok && p.b && p.need !== false ? `<button class="btn primary" style="flex:none;padding:8px 12px" id="${p.b}">${p.bt}</button>` : ''}</div>`).join('') +
      `${GM.err ? `<div class="err">${esc(GM.err)}</div>` : ''}<div class="err" id="pushst" style="color:var(--muted)"></div></div>`;
  } else {
    const hace = GM.last ? Math.round((Date.now() - GM.last) / 36e5) : null;
    h = `<div class="btns" style="margin:0 0 14px"><button class="btn" id="gmb">${GM.busy ? 'Buscando en Gmail…' : '📬 Buscar facturas nuevas'}${!GM.busy && hace != null ? ` <small style="color:var(--muted);font-weight:400">· ${hace < 1 ? 'recién' : hace < 24 ? 'hace ' + hace + ' h' : 'hace ' + Math.round(hace / 24) + ' d'}</small>` : ''}</button></div>
      ${GM.err ? `<div class="err" style="margin:-8px 4px 12px">${esc(GM.err)}</div>` : ''}`;
  }
  el.innerHTML = h;
  const c = document.getElementById('gmc'); if (c) c.onclick = () => gmBuscar(true);
  const n = document.getElementById('gmn'); if (n) n.onclick = () => { enablePush(); setTimeout(renderSetup, 4000); };
  const b = document.getElementById('gmb'); if (b) b.onclick = () => gmBuscar(true);
}
