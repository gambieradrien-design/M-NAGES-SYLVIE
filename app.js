'use strict';
/* =========================================================================
   Mes Ménages : suivi des ménages et factures mensuelles (micro-entreprise)
   Les données restent sur le téléphone (localStorage).
   ========================================================================= */

const STORE_KEY = 'menages.data.v1';
const CATEGORIES_DEP = ['Déplacement', 'Carburant', 'Produits', 'Matériel', 'Assurance', 'Téléphone', 'Banque', 'Communication', 'Autre'];
const MODES = ['Virement', 'Espèces', 'Chèque', 'Carte', 'Autre'];
const MOIS_COURT = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'];
const MOIS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];

const DEFAULT_SETTINGS = {
  nom: '', nomCommercial: '', adresse: '', siret: '', tel: '', email: '',
  iban: '', bic: '', delai: 30,
  prixMenage: 38, prixMachine: 5,
  libelleMenage: 'Prestation de ménage – location saisonnière',
  libelleMachine: 'Machine à laver (linge)',
  premierNumero: 1,
  mentionTVA: 'TVA non applicable, art. 293 B du CGI',
  mentionsLegales: "En cas de retard de paiement, pénalités au taux de 3 fois le taux d'intérêt légal et indemnité forfaitaire de 40 € pour frais de recouvrement (art. L441-10 du Code de commerce). Pas d'escompte pour paiement anticipé.",
  tauxCotis: 21.2, provision: 8.8, objectif: 0,
  lastBackup: null
};

/* ---------- Données ---------- */
let db = load();

function load() {
  let d = null;
  try { d = JSON.parse(localStorage.getItem(STORE_KEY)); } catch (e) { d = null; }
  return normalize(d || {});
}
function normalize(d) {
  return {
    settings: Object.assign({}, DEFAULT_SETTINGS, d.settings || {}),
    clients: d.clients || [],
    menages: d.menages || [],
    factures: d.factures || [],
    depenses: d.depenses || []
  };
}
function save() {
  try { localStorage.setItem(STORE_KEY, JSON.stringify(db)); }
  catch (e) { alert("Impossible d'enregistrer : la mémoire du téléphone est peut-être pleine."); }
}
// Demande au navigateur de ne pas effacer les données
if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});

/* ---------- Outils ---------- */
const $ = (s, el = document) => el.querySelector(s);
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const pad = (n, l = 2) => String(n).padStart(l, '0');
const num = (v) => { const n = parseFloat(String(v ?? '').replace(',', '.').replace(/\s/g, '')); return isFinite(n) ? n : 0; };
const round2 = (n) => Math.round((n + Number.EPSILON) * 100) / 100;
const sum = (arr) => round2(arr.reduce((a, b) => a + (+b || 0), 0));
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function eur(n, nbsp = ' ') {
  n = round2(+n || 0);
  const neg = n < 0;
  let [i, d] = Math.abs(n).toFixed(2).split('.');
  i = i.replace(/\B(?=(\d{3})+(?!\d))/g, nbsp);
  return (neg ? '-' : '') + i + ',' + d + nbsp + '€';
}
const eurPdf = (n) => eur(n, ' ');
const pct = (n) => String(round2(+n || 0)).replace('.', ',') + '\u00a0%';
const dec = (n) => round2(+n || 0).toFixed(2).replace('.', ',');

function today() { const d = new Date(); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
function toDate(iso) { const [y, m, d] = iso.split('-').map(Number); return new Date(y, m - 1, d || 1); }
function fmtDate(iso) { if (!iso) return ''; const [y, m, d] = iso.split('-'); return `${d}/${m}/${y}`; }
function fmtDay(iso) { return toDate(iso).toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short' }); }
function addDays(iso, n) { const d = toDate(iso); d.setDate(d.getDate() + n); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
function monthLabel(ym, cap = true) { const [y, m] = ym.split('-'); const s = MOIS[+m - 1] + ' ' + y; return cap ? s[0].toUpperCase() + s.slice(1) : s; }
function shiftMonth(ym, delta) { const [y, m] = ym.split('-').map(Number); const d = new Date(y, m - 1 + delta, 1); return d.getFullYear() + '-' + pad(d.getMonth() + 1); }
function daysBetween(a, b) { return Math.round((toDate(b) - toDate(a)) / 86400000); }

const clientById = (id) => db.clients.find((c) => c.id === id);
const clientName = (id) => (clientById(id) || {}).nom || 'Client supprimé';
const factureById = (id) => db.factures.find((f) => f.id === id);
function menageTotal(m) { return round2(num(m.prixMenage) + num(m.machines) * num(m.prixMachine) + num(m.supplement)); }
function menageLabel(m) {
  const parts = ['Ménage'];
  if (m.machines > 0) parts.push(m.machines + (m.machines > 1 ? ' machines' : ' machine'));
  if (num(m.supplement)) parts.push(m.supplementLabel || 'supplément');
  return parts.join(' + ');
}
const resteDu = (f) => round2(f.total - num(f.montantEncaisse));
const isOpen = (f) => f.statut === 'À payer' || f.statut === 'Partiellement payée';

function toast(msg) {
  const t = document.createElement('div');
  t.className = 'toast'; t.textContent = msg;
  document.body.appendChild(t);
  setTimeout(() => t.remove(), 2200);
}

/* ---------- Calculs du tableau de bord ---------- */
function caMois(ym) {
  return sum(db.factures.filter((f) => f.statut !== 'Annulée' && f.dateEncaissement && f.dateEncaissement.startsWith(ym)).map((f) => num(f.montantEncaisse)));
}
function depMois(ym) { return sum(db.depenses.filter((d) => d.date.startsWith(ym)).map((d) => num(d.montant))); }
function bilanMois(ym) {
  const s = db.settings;
  const ca = caMois(ym), dep = depMois(ym);
  const cotis = round2(ca * num(s.tauxCotis) / 100);
  const prov = round2(ca * num(s.provision) / 100);
  return { ca, dep, cotis, prov, cote: round2(cotis + prov), reste: round2(ca - cotis - dep) };
}

/* ---------- Partage / téléchargement de fichiers ---------- */
async function shareFile(blob, filename, title) {
  const file = new File([blob], filename, { type: blob.type });
  if (navigator.canShare && navigator.canShare({ files: [file] })) {
    try { await navigator.share({ files: [file], title: title || filename }); return true; }
    catch (e) { if (e && e.name === 'AbortError') return false; }
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = filename;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
  return true;
}

/* =========================================================================
   Routage
   ========================================================================= */
const TOP = ['accueil', 'menages', 'factures', 'plus'];
function route() {
  const parts = (location.hash.replace(/^#\/?/, '') || 'accueil').split('/');
  return { name: parts[0], arg: parts[1] ? decodeURIComponent(parts[1]) : '' };
}
function go(hash) { location.hash = hash; }

function render() {
  const r = route();
  const v = VIEWS[r.name] || VIEWS.accueil;
  const out = v(r.arg);
  $('#title').textContent = out.title;
  $('#view').innerHTML = out.html;
  const parent = out.parent;
  $('#back').hidden = !parent;
  $('#back').onclick = () => go(parent);
  const tab = TOP.includes(r.name) ? r.name : (out.tab || '');
  document.querySelectorAll('#tabbar a').forEach((a) => a.classList.toggle('on', a.dataset.tab === tab));
  document.querySelectorAll('.fab').forEach((f) => f.remove());
  if (out.fab) {
    const b = document.createElement('button');
    b.className = 'fab'; b.textContent = '+'; b.setAttribute('aria-label', 'Ajouter');
    b.onclick = out.fab;
    document.body.appendChild(b);
  }
  if (out.mount) out.mount();
}
window.addEventListener('hashchange', () => { render(); window.scrollTo(0, 0); });

// Délégation des clics sur [data-action]
document.addEventListener('click', (e) => {
  const el = e.target.closest('[data-action]');
  if (!el) return;
  const fn = ACTIONS[el.dataset.action];
  if (fn) { e.preventDefault(); fn(el.dataset, el); }
});

/* =========================================================================
   Vues
   ========================================================================= */
const VIEWS = {};

/* ---------- Accueil ---------- */
VIEWS.accueil = () => {
  const s = db.settings;
  const t = today(), ym = t.slice(0, 7);
  const mens = db.menages.filter((m) => m.date.startsWith(ym));
  const prest = sum(mens.map(menageTotal));
  const cote = round2(prest * num(s.tauxCotis) / 100);
  let h = '';

  // Premiers pas
  const todo = [];
  if (!s.nom || !s.siret || !s.adresse) todo.push(`<li><a href="#/reglages">Remplir tes informations</a> (nom, adresse, SIRET) pour les factures</li>`);
  if (!db.clients.length) todo.push(`<li><a href="#" data-action="edit-client">Ajouter ton client</a> (le propriétaire du logement)</li>`);
  if (todo.length) h += `<div class="card"><h2>Pour commencer</h2><ol class="steps">${todo.join('')}</ol></div>`;

  // Rappel de sauvegarde
  const hasData = db.menages.length || db.factures.length;
  if (hasData && (!s.lastBackup || daysBetween(s.lastBackup, t) > 30)) {
    h += `<div class="banner warn"><div>💾 <b>Pense à faire une sauvegarde.</b> ${s.lastBackup ? 'Dernière : ' + fmtDate(s.lastBackup) + '.' : 'Aucune sauvegarde pour le moment.'}
      Si le téléphone est perdu ou changé, la sauvegarde permet de tout récupérer.
      <a class="btn small" href="#/sauvegarde">Faire une sauvegarde</a></div></div>`;
  }

  h += `<button class="btn" data-action="edit-menage" style="margin-bottom:14px;padding:16px">＋ Ajouter un ménage</button>`;

  h += `<div class="card"><h2>${monthLabel(ym)}</h2><div class="stats">
    <div class="stat"><div class="v">${mens.length}</div><div class="l">ménage${mens.length > 1 ? 's' : ''} réalisé${mens.length > 1 ? 's' : ''}</div></div>
    <div class="stat"><div class="v">${eur(prest)}</div><div class="l">de prestations</div></div>
    <div class="stat hl"><div class="v">${eur(prest - cote)}</div><div class="l">net pour toi</div></div>
    <div class="stat"><div class="v">${eur(cote)}</div><div class="l">à mettre de côté (${pct(s.tauxCotis)})</div></div>
  </div>
  ${num(s.objectif) > 0 ? `<p class="small muted" style="margin:10px 0 0">Objectif : ${eur(s.objectif)} · ${Math.round(prest / num(s.objectif) * 100)} % atteint</p>` : ''}
  </div>`;

  // À facturer
  const groups = {};
  db.menages.filter((m) => !m.factureId).forEach((m) => {
    const k = m.clientId + '|' + m.date.slice(0, 7);
    (groups[k] = groups[k] || []).push(m);
  });
  const keys = Object.keys(groups).sort((a, b) => a.split('|')[1].localeCompare(b.split('|')[1]));
  if (keys.length) {
    h += `<div class="section-title">À facturer</div><div class="list">`;
    keys.forEach((k) => {
      const [cid, m] = k.split('|');
      const g = groups[k];
      const fini = m < ym;
      h += `<button class="item" data-action="new-facture" data-client="${esc(cid)}" data-month="${m}">
        <div class="main"><div class="t">${monthLabel(m)} · ${esc(clientName(cid))}</div>
        <div class="s">${g.length} ménage${g.length > 1 ? 's' : ''} ${fini ? '· mois terminé' : '· mois en cours'}</div></div>
        <div class="amt">${eur(sum(g.map(menageTotal)))}<br>${fini ? '<span class="badge b-warn">À facturer</span>' : '<span class="badge b-muted">En cours</span>'}</div></button>`;
    });
    h += `</div>`;
  }

  // Impayés
  const open = db.factures.filter(isOpen).sort((a, b) => a.echeance.localeCompare(b.echeance));
  if (open.length) {
    h += `<div class="section-title">En attente de paiement · ${eur(sum(open.map(resteDu)))}</div><div class="list">`;
    open.forEach((f) => {
      const late = f.echeance < t;
      h += `<a class="item" href="#/facture/${f.id}" style="text-decoration:none;color:inherit">
        <div class="main"><div class="t">${esc(f.numero)} · ${monthLabel(f.mois)}</div>
        <div class="s">${esc(f.client.nom)} · échéance ${fmtDate(f.echeance)}</div></div>
        <div class="amt">${eur(resteDu(f))}<br><span class="badge ${late ? 'b-danger' : 'b-warn'}">${late ? 'En retard' : f.statut}</span></div></a>`;
    });
    h += `</div>`;
  }

  h += `<a class="btn ghost" href="#/bilan/${t.slice(0, 4)}">📊 Bilan de l'année ${t.slice(0, 4)}</a>`;
  return { title: s.nomCommercial || 'Mes Ménages', html: h };
};

/* ---------- Ménages (liste par mois) ---------- */
VIEWS.menages = (arg) => {
  const ym = /^\d{4}-\d{2}$/.test(arg) ? arg : today().slice(0, 7);
  const list = db.menages.filter((m) => m.date.startsWith(ym)).sort((a, b) => b.date.localeCompare(a.date) || (b.created || 0) - (a.created || 0));
  let h = monthNav('#/menages/', ym);
  const machines = list.reduce((a, m) => a + (+m.machines || 0), 0);
  h += `<div class="card"><div class="stats">
    <div class="stat"><div class="v">${list.length}</div><div class="l">ménage${list.length > 1 ? 's' : ''} · ${machines} machine${machines > 1 ? 's' : ''}</div></div>
    <div class="stat hl"><div class="v">${eur(sum(list.map(menageTotal)))}</div><div class="l">total du mois</div></div></div></div>`;
  if (!list.length) h += `<div class="list"><div class="empty">Aucun ménage en ${monthLabel(ym, false)}.<br>Appuie sur <b>+</b> pour en ajouter un.</div></div>`;
  else {
    h += `<div class="list">`;
    list.forEach((m) => {
      const f = m.factureId && factureById(m.factureId);
      h += `<button class="item" data-action="edit-menage" data-id="${m.id}">
        <div class="main"><div class="t">${fmtDay(m.date)}</div>
        <div class="s">${esc(m.logement || clientName(m.clientId))} · ${esc(menageLabel(m))}</div></div>
        <div class="amt">${eur(menageTotal(m))}<br>${f ? `<span class="badge b-ok">${esc(f.numero)}</span>` : '<span class="badge b-muted">À facturer</span>'}</div></button>`;
    });
    h += `</div>`;
    const unb = list.filter((m) => !m.factureId);
    if (unb.length) {
      const cids = [...new Set(unb.map((m) => m.clientId))];
      cids.forEach((cid) => {
        h += `<button class="btn secondary" data-action="new-facture" data-client="${esc(cid)}" data-month="${ym}" style="margin-bottom:10px">Faire la facture de ${monthLabel(ym, false)}${cids.length > 1 ? ' · ' + esc(clientName(cid)) : ''}</button>`;
      });
    }
  }
  return { title: 'Ménages', html: h, fab: () => ACTIONS['edit-menage']({ date: ym === today().slice(0, 7) ? '' : ym + '-01' }) };
};

function monthNav(base, ym) {
  return `<div class="monthnav"><a href="${base}${shiftMonth(ym, -1)}" aria-label="Mois précédent">‹</a>
    <strong>${monthLabel(ym)}</strong><a href="${base}${shiftMonth(ym, 1)}" aria-label="Mois suivant">›</a></div>`;
}

/* ---------- Factures ---------- */
VIEWS.factures = () => {
  let h = `<button class="btn" data-action="new-facture" style="margin-bottom:14px">＋ Nouvelle facture mensuelle</button>`;
  if (!db.factures.length) {
    h += `<div class="list"><div class="empty">Aucune facture pour le moment.<br>Ajoute tes ménages au fil du mois, puis crée la facture à la fin du mois.</div></div>`;
  } else {
    const years = [...new Set(db.factures.map((f) => f.date.slice(0, 4)))].sort().reverse();
    years.forEach((y) => {
      const fs = db.factures.filter((f) => f.date.startsWith(y)).sort((a, b) => b.numero.localeCompare(a.numero));
      const tot = sum(fs.filter((f) => f.statut !== 'Annulée').map((f) => f.total));
      h += `<div class="section-title">${y} · ${eur(tot)} facturés</div><div class="list">`;
      fs.forEach((f) => {
        h += `<a class="item" href="#/facture/${f.id}" style="text-decoration:none;color:inherit">
          <div class="main"><div class="t">${esc(f.numero)} · ${monthLabel(f.mois)}</div>
          <div class="s">${esc(f.client.nom)} · ${f.menages.length} ménage${f.menages.length > 1 ? 's' : ''}</div></div>
          <div class="amt">${eur(f.total)}<br>${statutBadge(f)}</div></a>`;
      });
      h += `</div>`;
    });
  }
  return { title: 'Factures', html: h };
};

function statutBadge(f) {
  const cls = { 'Payée': 'b-ok', 'À payer': 'b-warn', 'Partiellement payée': 'b-accent', 'Annulée': 'b-muted' }[f.statut] || 'b-muted';
  const late = isOpen(f) && f.echeance < today();
  return `<span class="badge ${late ? 'b-danger' : cls}">${late ? 'En retard' : esc(f.statut)}</span>`;
}

VIEWS.facture = (id) => {
  const f = factureById(id);
  if (!f) return { title: 'Facture', parent: '#/factures', tab: 'factures', html: '<div class="empty">Facture introuvable.</div>' };
  let h = `<div class="card">
    <div class="kv"><span>Statut</span><span>${statutBadge(f)}</span></div>
    <div class="kv"><span>Client</span><span>${esc(f.client.nom)}</span></div>
    <div class="kv"><span>Période</span><span>${monthLabel(f.mois)}</span></div>
    <div class="kv"><span>Date de facture</span><span>${fmtDate(f.date)}</span></div>
    <div class="kv"><span>Échéance</span><span>${fmtDate(f.echeance)}</span></div>
    <div class="kv"><span><b>Total</b></span><span><b>${eur(f.total)}</b></span></div>
    ${num(f.montantEncaisse) ? `<div class="kv"><span>Encaissé</span><span>${eur(f.montantEncaisse)} le ${fmtDate(f.dateEncaissement)} (${esc(f.modePaiement)})</span></div>` : ''}
    ${isOpen(f) && num(f.montantEncaisse) ? `<div class="kv"><span>Reste dû</span><span>${eur(resteDu(f))}</span></div>` : ''}
  </div>`;

  h += `<div class="btns">
    <button class="btn" data-action="share-pdf" data-id="${f.id}">📤 Envoyer la facture (PDF)</button>
    ${f.statut !== 'Annulée' ? `<button class="btn secondary" data-action="payment" data-id="${f.id}">${isOpen(f) ? '💶 Enregistrer le paiement' : '💶 Modifier le paiement'}</button>` : ''}
  </div>`;

  h += `<div class="section-title">Détail</div><div class="card"><table class="t"><thead><tr><th>Désignation</th><th>Qté</th><th>Montant</th></tr></thead><tbody>`;
  f.lignes.forEach((l) => { h += `<tr><td style="white-space:normal">${esc(l.desc)}<div class="small muted">${eur(l.pu)} l'unité</div></td><td>${l.qte}</td><td>${eur(l.total)}</td></tr>`; });
  h += `<tr class="tot"><td>Total</td><td></td><td>${eur(f.total)}</td></tr></tbody></table></div>`;

  h += `<div class="section-title">Interventions</div><div class="card"><table class="t"><thead><tr><th>Date</th><th>Prestation</th><th>Montant</th></tr></thead><tbody>`;
  f.menages.forEach((m) => { h += `<tr><td>${fmtDate(m.date)}</td><td style="white-space:normal">${esc(menageLabel(m))}</td><td>${eur(m.total)}</td></tr>`; });
  h += `</tbody></table></div>`;

  if (f.statut !== 'Annulée') {
    const last = isLastOfYear(f);
    h += `<div class="btns">
      ${last ? `<button class="btn danger" data-action="delete-facture" data-id="${f.id}">Supprimer cette facture</button>
        <p class="hint" style="margin:0 6px">Possible car c'est la dernière facture émise : les ménages redeviennent « à facturer ».</p>`
      : `<button class="btn danger" data-action="cancel-facture" data-id="${f.id}">Annuler cette facture</button>
        <p class="hint" style="margin:0 6px">La facture reste dans la liste avec le statut « Annulée » (la numérotation ne doit pas avoir de trou) et ses ménages redeviennent « à facturer ».</p>`}
    </div>`;
  }
  return { title: 'Facture ' + f.numero, parent: '#/factures', tab: 'factures', html: h };
};

function isLastOfYear(f) {
  const y = f.numero.match(/(\d{4})-/);
  const same = db.factures.filter((x) => x.numero.includes(y ? y[1] + '-' : '____'));
  return same.every((x) => x.numero <= f.numero);
}

/* ---------- Plus ---------- */
VIEWS.plus = () => {
  const y = today().slice(0, 4);
  const row = (href, icon, t, s) => `<a class="item" href="${href}" style="text-decoration:none;color:inherit"><span style="font-size:22px">${icon}</span><div class="main"><div class="t">${t}</div><div class="s">${s}</div></div><span class="chev">›</span></a>`;
  const h = `<div class="list">
    ${row('#/bilan/' + y, '📊', 'Bilan annuel', 'Chiffre encaissé, cotisations, à mettre de côté')}
    ${row('#/depenses', '🧾', 'Dépenses', 'Produits, carburant, matériel…')}
    ${row('#/clients', '👤', 'Clients', db.clients.length + ' client' + (db.clients.length > 1 ? 's' : ''))}
  </div><div class="list">
    ${row('#/reglages', '⚙️', 'Mes infos et tarifs', 'Nom, SIRET, IBAN, prix du ménage et des machines')}
    ${row('#/sauvegarde', '💾', 'Sauvegarde et export', 'Sauvegarder, restaurer, exporter pour Excel')}
    ${row('#/aide', '📱', 'Installer sur l\'iPhone', 'Ajouter l\'app sur l\'écran d\'accueil')}
  </div>
  <p class="small muted" style="text-align:center">Les données sont enregistrées uniquement sur ce téléphone.</p>`;
  return { title: 'Plus', html: h };
};

/* ---------- Bilan annuel (comme l'onglet « Tableau de bord » du fichier Excel) ---------- */
VIEWS.bilan = (arg) => {
  const y = /^\d{4}$/.test(arg) ? arg : today().slice(0, 4);
  const cur = today().slice(0, 7);
  const s = db.settings;
  let rows = '', T = { ca: 0, cotis: 0, dep: 0, reste: 0, prov: 0, cote: 0 };
  for (let m = 1; m <= 12; m++) {
    const ym = y + '-' + pad(m);
    const b = bilanMois(ym);
    Object.keys(T).forEach((k) => { T[k] = round2(T[k] + b[k]); });
    rows += `<tr class="${ym === cur ? 'cur' : ''}"><td>${MOIS_COURT[m - 1]}</td><td>${eur(b.ca)}</td><td>${eur(b.cote)}</td><td>${eur(b.dep)}</td><td>${eur(b.reste)}</td></tr>`;
  }
  let h = `<div class="monthnav"><a href="#/bilan/${+y - 1}">‹</a><strong>${y}</strong><a href="#/bilan/${+y + 1}">›</a></div>`;
  h += `<div class="card"><div class="stats">
    <div class="stat hl"><div class="v">${eur(T.ca)}</div><div class="l">encaissé sur l'année</div></div>
    <div class="stat"><div class="v">${eur(T.cote)}</div><div class="l">à mettre de côté</div></div>
    <div class="stat"><div class="v">${eur(T.cotis)}</div><div class="l">cotisations estimées (${pct(s.tauxCotis)})</div></div>
    <div class="stat"><div class="v">${eur(T.reste)}</div><div class="l">reste après cotis. et dépenses</div></div>
  </div></div>`;
  h += `<div class="card" style="padding:10px 8px;overflow-x:auto"><table class="t" style="font-size:13px"><thead><tr><th>Mois</th><th>Encaissé</th><th>De côté</th><th>Dépenses</th><th>Reste</th></tr></thead>
    <tbody>${rows}<tr class="tot"><td>Total</td><td>${eur(T.ca)}</td><td>${eur(T.cote)}</td><td>${eur(T.dep)}</td><td>${eur(T.reste)}</td></tr></tbody></table></div>`;
  h += `<div class="banner info"><div><b>À retenir :</b> déclare chaque mois (ou trimestre) à l'URSSAF le chiffre d'affaires <b>encaissé</b>, même s'il est nul.
    « De côté » = cotisations estimées (${pct(s.tauxCotis)}) + provision (${pct(s.provision)}) pour l'impôt et les imprévus. Ces taux se changent dans « Mes infos et tarifs ».
    Ce sont des estimations, à vérifier dans ton espace URSSAF.</div></div>`;
  return { title: 'Bilan ' + y, parent: '#/plus', tab: 'plus', html: h };
};

/* ---------- Dépenses ---------- */
VIEWS.depenses = (arg) => {
  const ym = /^\d{4}-\d{2}$/.test(arg) ? arg : today().slice(0, 7);
  const list = db.depenses.filter((d) => d.date.startsWith(ym)).sort((a, b) => b.date.localeCompare(a.date));
  let h = monthNav('#/depenses/', ym);
  h += `<div class="total-line"><span>Total du mois</span><strong>${eur(sum(list.map((d) => d.montant)))}</strong></div>`;
  if (!list.length) h += `<div class="list"><div class="empty">Aucune dépense en ${monthLabel(ym, false)}.</div></div>`;
  else {
    h += `<div class="list">`;
    list.forEach((d) => {
      h += `<button class="item" data-action="edit-depense" data-id="${d.id}"><div class="main">
        <div class="t">${esc(d.description || d.categorie)}</div><div class="s">${fmtDay(d.date)} · ${esc(d.categorie)}${d.fournisseur ? ' · ' + esc(d.fournisseur) : ''}</div></div>
        <div class="amt">${eur(d.montant)}${d.justificatif === 'Non' ? '<br><span class="badge b-warn">Sans justificatif</span>' : ''}</div></button>`;
    });
    h += `</div>`;
  }
  h += `<p class="hint" style="margin:0 6px">En micro-entreprise, les dépenses ne réduisent pas les cotisations. Les noter permet juste de savoir ce qu'il te reste vraiment.</p>`;
  return { title: 'Dépenses', parent: '#/plus', tab: 'plus', html: h, fab: () => ACTIONS['edit-depense']({ date: ym === today().slice(0, 7) ? '' : ym + '-01' }) };
};

/* ---------- Clients ---------- */
VIEWS.clients = () => {
  let h = '';
  if (!db.clients.length) h += `<div class="list"><div class="empty">Aucun client.<br>Appuie sur <b>+</b> pour ajouter le propriétaire du logement.</div></div>`;
  else {
    h += `<div class="list">`;
    db.clients.forEach((c) => {
      const n = db.menages.filter((m) => m.clientId === c.id).length;
      h += `<button class="item" data-action="edit-client" data-id="${c.id}"><div class="main"><div class="t">${esc(c.nom)}</div>
        <div class="s">${esc(c.logement || c.adresse || '')}</div></div><div class="amt small muted">${n} ménage${n > 1 ? 's' : ''}<br>${eur(c.prixMenage ?? db.settings.prixMenage)}</div><span class="chev">›</span></button>`;
    });
    h += `</div>`;
  }
  return { title: 'Clients', parent: '#/plus', tab: 'plus', html: h, fab: () => ACTIONS['edit-client']({}) };
};

/* ---------- Réglages ---------- */
VIEWS.reglages = () => {
  const s = db.settings;
  const f = (k, label, type = 'text', attrs = '') => `<div class="field"><label for="s-${k}">${label}</label><input id="s-${k}" name="${k}" type="${type}" value="${esc(s[k])}" ${attrs}></div>`;
  const ta = (k, label, rows = 3) => `<div class="field col"><label for="s-${k}">${label}</label><textarea id="s-${k}" name="${k}" rows="${rows}">${esc(s[k])}</textarea></div>`;
  const money = 'inputmode="decimal" step="0.01" min="0"';
  const h = `<form id="settings-form">
    <div class="section-title">Mon entreprise (affiché sur les factures)</div>
    <div class="fields">
      ${f('nom', 'Prénom et nom', 'text', 'autocomplete="name" placeholder="Marie Dupont"')}
      ${f('nomCommercial', 'Nom commercial', 'text', 'placeholder="facultatif"')}
      ${ta('adresse', 'Adresse', 2)}
      ${f('siret', 'SIRET', 'text', 'inputmode="numeric" placeholder="14 chiffres"')}
      ${f('tel', 'Téléphone', 'tel', 'autocomplete="tel"')}
      ${f('email', 'E-mail', 'email', 'autocomplete="email"')}
    </div>
    <div class="section-title">Paiement</div>
    <div class="fields">
      ${f('iban', 'IBAN', 'text', 'autocapitalize="characters" placeholder="FR76 …"')}
      ${f('bic', 'BIC', 'text', 'autocapitalize="characters"')}
      ${f('delai', 'Délai de paiement (jours)', 'number', 'inputmode="numeric" min="0"')}
    </div>
    <div class="section-title">Tarifs par défaut</div>
    <div class="fields">
      ${f('prixMenage', 'Prix d\'un ménage (€)', 'number', money)}
      ${f('prixMachine', 'Prix d\'une machine (€)', 'number', money)}
      ${ta('libelleMenage', 'Libellé du ménage sur la facture', 2)}
      ${ta('libelleMachine', 'Libellé de la machine sur la facture', 2)}
    </div>
    <p class="hint">Chaque client peut avoir ses propres tarifs (dans Clients). Changer un tarif ne modifie pas les ménages déjà saisis.</p>
    <div class="section-title">Facturation</div>
    <div class="fields">
      ${f('premierNumero', 'N° de la 1re facture de l\'année', 'number', 'inputmode="numeric" min="1"')}
      ${ta('mentionTVA', 'Mention TVA', 2)}
      ${ta('mentionsLegales', 'Mentions en bas de facture', 4)}
    </div>
    <p class="hint">Les factures sont numérotées automatiquement : F${today().slice(0, 4)}-001, F${today().slice(0, 4)}-002… Si tu as déjà fait des factures cette année, indique le numéro de la prochaine.</p>
    <div class="section-title">Estimations URSSAF</div>
    <div class="fields">
      ${f('tauxCotis', 'Taux de cotisations (%)', 'number', 'inputmode="decimal" step="0.1" min="0"')}
      ${f('provision', 'Provision en plus (%)', 'number', 'inputmode="decimal" step="0.1" min="0"')}
      ${f('objectif', 'Objectif mensuel (€)', 'number', money)}
    </div>
    <p class="hint">21,2 % est le taux indicatif pour une prestation de services BIC. À vérifier dans ton espace URSSAF. La provision sert pour l'impôt et les imprévus : ce n'est pas un taux légal.</p>
    <button class="btn" type="submit">Enregistrer</button>
  </form>`;
  return {
    title: 'Mes infos et tarifs', parent: '#/plus', tab: 'plus', html: h,
    mount: () => {
      $('#settings-form').onsubmit = (e) => {
        e.preventDefault();
        const fd = new FormData(e.target);
        const numeric = ['prixMenage', 'prixMachine', 'delai', 'premierNumero', 'tauxCotis', 'provision', 'objectif'];
        for (const [k, v] of fd.entries()) db.settings[k] = numeric.includes(k) ? num(v) : String(v).trim();
        db.settings.premierNumero = Math.max(1, Math.round(db.settings.premierNumero));
        save(); toast('Enregistré ✓'); go('#/plus');
      };
    }
  };
};

/* ---------- Sauvegarde ---------- */
VIEWS.sauvegarde = () => {
  const s = db.settings;
  const h = `<div class="card"><h2>Sauvegarde</h2>
    <p class="small" style="margin-top:0">Les données sont sur ce téléphone uniquement. Fais une sauvegarde une fois par mois
    (après la facture, par exemple) et envoie-la-toi par e-mail ou enregistre-la dans iCloud Drive (« Enregistrer dans Fichiers »).</p>
    <p class="small muted">Dernière sauvegarde : ${s.lastBackup ? fmtDate(s.lastBackup) : 'jamais'}</p>
    <button class="btn" data-action="backup">💾 Faire une sauvegarde</button>
  </div>
  <div class="card"><h2>Restaurer</h2>
    <p class="small" style="margin-top:0">Pour récupérer tes données sur un nouveau téléphone : ouvre l'app, puis choisis le fichier de sauvegarde. <b>Les données actuelles seront remplacées.</b></p>
    <label class="btn ghost" for="restore-file">📂 Choisir un fichier de sauvegarde</label>
    <input type="file" id="restore-file" accept=".json,application/json" hidden>
  </div>
  <div class="card"><h2>Export pour Excel</h2>
    <p class="small" style="margin-top:0">Fichiers CSV (s'ouvrent dans Excel ou Numbers), avec les mêmes colonnes que ton tableau de gestion.</p>
    <div class="btns" style="margin-bottom:0">
      <button class="btn secondary" data-action="csv" data-kind="recettes">Livre des recettes</button>
      <button class="btn secondary" data-action="csv" data-kind="depenses">Dépenses</button>
      <button class="btn secondary" data-action="csv" data-kind="menages">Liste des ménages</button>
    </div>
  </div>
  <div class="card"><h2>Zone dangereuse</h2>
    <button class="btn danger" data-action="wipe">Effacer toutes les données</button>
  </div>`;
  return {
    title: 'Sauvegarde et export', parent: '#/plus', tab: 'plus', html: h,
    mount: () => {
      $('#restore-file').onchange = (e) => {
        const file = e.target.files[0];
        if (!file) return;
        const r = new FileReader();
        r.onload = () => {
          try {
            const d = JSON.parse(r.result);
            if (!d || !Array.isArray(d.menages) || !d.settings) throw new Error('format');
            const n = d.menages.length, nf = (d.factures || []).length;
            if (!confirm(`Restaurer cette sauvegarde (${n} ménages, ${nf} factures) ?\nLes données actuelles seront remplacées.`)) return;
            db = normalize(d); save(); toast('Données restaurées ✓'); go('#/accueil');
          } catch (err) { alert("Ce fichier n'est pas une sauvegarde valide de l'app."); }
        };
        r.readAsText(file);
      };
    }
  };
};

/* ---------- Aide à l'installation ---------- */
VIEWS.aide = () => {
  const standalone = window.navigator.standalone || matchMedia('(display-mode: standalone)').matches;
  const h = `${standalone ? '<div class="banner info"><div>✅ L\'app est déjà installée sur l\'écran d\'accueil.</div></div>' : ''}
  <div class="card"><h2>Installer l'app sur l'iPhone</h2><ol class="steps">
    <li>Ouvre cette page dans <b>Safari</b>.</li>
    <li>Appuie sur le bouton <b>Partager</b> (le carré avec une flèche vers le haut).</li>
    <li>Fais défiler et choisis <b>« Sur l'écran d'accueil »</b>.</li>
    <li>Appuie sur <b>Ajouter</b>. L'icône « Ménages » apparaît sur l'écran d'accueil.</li>
  </ol><p class="small muted">Ouvre toujours l'app avec cette icône : c'est là que tes données sont enregistrées. Elle marche aussi sans internet.</p></div>
  <div class="card"><h2>Utilisation au quotidien</h2><ol class="steps">
    <li>Après chaque ménage : <b>＋ Ajouter un ménage</b>, en indiquant le nombre de machines.</li>
    <li>En fin de mois : <b>Factures → Nouvelle facture mensuelle</b>, puis <b>Envoyer la facture</b> (mail, WhatsApp, SMS…).</li>
    <li>Quand le client paie : ouvre la facture, puis <b>Enregistrer le paiement</b>.</li>
    <li>Chaque mois : regarde le <b>Bilan</b> pour ta déclaration URSSAF, et fais une <b>sauvegarde</b>.</li>
  </ol></div>`;
  return { title: 'Aide', parent: '#/plus', tab: 'plus', html: h };
};

/* =========================================================================
   Feuilles (formulaires)
   ========================================================================= */
function openSheet(title, bodyHtml, onMount) {
  closeSheet();
  const ov = document.createElement('div');
  ov.className = 'overlay'; ov.id = 'overlay';
  ov.innerHTML = `<div class="sheet" role="dialog" aria-label="${esc(title)}"><div class="sheet-head"><button type="button" id="sheet-cancel">Annuler</button><h3>${esc(title)}</h3><span class="spacer"></span></div>
    <div class="sheet-body">${bodyHtml}</div></div>`;
  ov.addEventListener('click', (e) => { if (e.target === ov) closeSheet(); });
  document.body.appendChild(ov);
  document.body.style.overflow = 'hidden';
  $('#sheet-cancel').onclick = closeSheet;
  if (onMount) onMount(ov);
}
function closeSheet() {
  const ov = $('#overlay');
  if (ov) ov.remove();
  document.body.style.overflow = '';
}
function clientOptions(selected) {
  return db.clients.map((c) => `<option value="${c.id}" ${c.id === selected ? 'selected' : ''}>${esc(c.nom)}</option>`).join('');
}

const ACTIONS = {};

/* ---------- Ajouter / modifier un ménage ---------- */
ACTIONS['edit-menage'] = (ds) => {
  if (!db.clients.length) {
    alert("Ajoute d'abord ton client (le propriétaire du logement).");
    return ACTIONS['edit-client']({ then: 'menage' });
  }
  const s = db.settings;
  const existing = ds.id ? db.menages.find((m) => m.id === ds.id) : null;
  const locked = existing && existing.factureId && factureById(existing.factureId);
  const lastClient = db.menages.length ? db.menages[db.menages.length - 1].clientId : db.clients[0].id;
  const c0 = clientById(existing ? existing.clientId : lastClient) || db.clients[0];
  const m = existing || {
    date: ds.date || today(), clientId: c0.id, logement: c0.logement || '', machines: 0,
    prixMenage: c0.prixMenage ?? s.prixMenage, prixMachine: c0.prixMachine ?? s.prixMachine,
    supplement: '', supplementLabel: '', notes: ''
  };
  const dis = locked ? 'disabled' : '';
  const body = `<form id="menage-form">
    ${locked ? `<div class="banner info"><div>Ce ménage est sur la facture <b>${esc(locked.numero)}</b> : il ne peut plus être modifié. Pour le corriger, supprime ou annule d'abord la facture.</div></div>` : ''}
    <div class="fields">
      <div class="field"><label>Date</label><input type="date" name="date" value="${m.date}" required ${dis}></div>
      <div class="field"><label>Client</label><select name="clientId" ${dis}>${clientOptions(m.clientId)}</select></div>
      <div class="field"><label>Logement</label><input name="logement" value="${esc(m.logement)}" placeholder="facultatif" ${dis}></div>
    </div>
    <div class="fields">
      <div class="field"><label>Machines à laver</label>
        <div class="stepper"><button type="button" data-step="-1" ${dis}>−</button><output id="mach">${m.machines}</output><button type="button" data-step="1" ${dis}>+</button></div></div>
      <div class="field"><label>Prix du ménage (€)</label><input type="number" name="prixMenage" inputmode="decimal" step="0.01" min="0" value="${m.prixMenage}" ${dis}></div>
      <div class="field"><label>Prix par machine (€)</label><input type="number" name="prixMachine" inputmode="decimal" step="0.01" min="0" value="${m.prixMachine}" ${dis}></div>
    </div>
    <div class="fields">
      <div class="field"><label>Supplément (€)</label><input type="number" name="supplement" inputmode="decimal" step="0.01" value="${m.supplement ?? ''}" placeholder="0" ${dis}></div>
      <div class="field"><label>Motif du supplément</label><input name="supplementLabel" value="${esc(m.supplementLabel || '')}" placeholder="ex. vitres, produits…" ${dis}></div>
      <div class="field col"><label>Notes (pour toi, pas sur la facture)</label><textarea name="notes" rows="2" ${dis}>${esc(m.notes || '')}</textarea></div>
    </div>
    <div class="total-line"><span>Total</span><strong id="mtotal"></strong></div>
    ${locked ? '' : `<div class="btns"><button class="btn" type="submit">${existing ? 'Enregistrer' : 'Ajouter le ménage'}</button>
      ${existing ? '<button class="btn danger" type="button" id="del-menage">Supprimer ce ménage</button>' : ''}</div>`}
  </form>`;
  openSheet(existing ? 'Ménage' : 'Nouveau ménage', body, (ov) => {
    const form = $('#menage-form', ov);
    let machines = +m.machines || 0;
    const upd = () => {
      const fd = new FormData(form);
      $('#mtotal', ov).textContent = eur(menageTotal({ prixMenage: fd.get('prixMenage') ?? m.prixMenage, prixMachine: fd.get('prixMachine') ?? m.prixMachine, machines, supplement: fd.get('supplement') ?? m.supplement }));
    };
    form.querySelectorAll('[data-step]').forEach((b) => b.onclick = () => {
      machines = Math.max(0, machines + +b.dataset.step);
      $('#mach', ov).textContent = machines; upd();
    });
    form.oninput = upd;
    form.clientId && (form.clientId.onchange = () => {
      const c = clientById(form.clientId.value);
      form.prixMenage.value = c.prixMenage ?? s.prixMenage;
      form.prixMachine.value = c.prixMachine ?? s.prixMachine;
      form.logement.value = c.logement || '';
      upd();
    });
    upd();
    form.onsubmit = (e) => {
      e.preventDefault();
      if (locked) return;
      const fd = new FormData(form);
      const rec = existing || { id: uid(), created: Date.now(), factureId: null };
      Object.assign(rec, {
        date: fd.get('date'), clientId: fd.get('clientId'), logement: String(fd.get('logement')).trim(),
        machines, prixMenage: num(fd.get('prixMenage')), prixMachine: num(fd.get('prixMachine')),
        supplement: fd.get('supplement') === '' ? '' : num(fd.get('supplement')),
        supplementLabel: String(fd.get('supplementLabel')).trim(), notes: String(fd.get('notes')).trim()
      });
      if (!existing) db.menages.push(rec);
      save(); closeSheet(); render();
      toast(existing ? 'Ménage modifié ✓' : 'Ménage ajouté ✓ (' + eur(menageTotal(rec)) + ')');
    };
    const del = $('#del-menage', ov);
    if (del) del.onclick = () => {
      if (!confirm('Supprimer ce ménage ?')) return;
      db.menages = db.menages.filter((x) => x.id !== existing.id);
      save(); closeSheet(); render(); toast('Ménage supprimé');
    };
  });
};

/* ---------- Client ---------- */
ACTIONS['edit-client'] = (ds) => {
  const s = db.settings;
  const existing = ds.id ? clientById(ds.id) : null;
  const c = existing || { nom: '', adresse: '', email: '', tel: '', logement: '', prixMenage: s.prixMenage, prixMachine: s.prixMachine, consignes: '', notes: '' };
  const body = `<form id="client-form">
    <div class="fields">
      <div class="field"><label>Nom du client</label><input name="nom" value="${esc(c.nom)}" required placeholder="Propriétaire ou société"></div>
      <div class="field col"><label>Adresse de facturation</label><textarea name="adresse" rows="2">${esc(c.adresse)}</textarea></div>
      <div class="field"><label>E-mail</label><input type="email" name="email" value="${esc(c.email)}"></div>
      <div class="field"><label>Téléphone</label><input type="tel" name="tel" value="${esc(c.tel)}"></div>
    </div>
    <div class="fields">
      <div class="field"><label>Logement</label><input name="logement" value="${esc(c.logement)}" placeholder="ex. Appartement Vieux-Port"></div>
      <div class="field"><label>Prix du ménage (€)</label><input type="number" name="prixMenage" inputmode="decimal" step="0.01" min="0" value="${c.prixMenage ?? s.prixMenage}"></div>
      <div class="field"><label>Prix par machine (€)</label><input type="number" name="prixMachine" inputmode="decimal" step="0.01" min="0" value="${c.prixMachine ?? s.prixMachine}"></div>
      <div class="field col"><label>Fréquence / consignes</label><textarea name="consignes" rows="2">${esc(c.consignes || '')}</textarea></div>
      <div class="field col"><label>Notes</label><textarea name="notes" rows="2">${esc(c.notes || '')}</textarea></div>
    </div>
    <div class="btns"><button class="btn" type="submit">Enregistrer</button>
    ${existing ? '<button class="btn danger" type="button" id="del-client">Supprimer ce client</button>' : ''}</div>
  </form>`;
  openSheet(existing ? 'Client' : 'Nouveau client', body, (ov) => {
    const form = $('#client-form', ov);
    form.onsubmit = (e) => {
      e.preventDefault();
      const fd = new FormData(form);
      const rec = existing || { id: uid() };
      ['nom', 'adresse', 'email', 'tel', 'logement', 'consignes', 'notes'].forEach((k) => { rec[k] = String(fd.get(k) || '').trim(); });
      rec.prixMenage = num(fd.get('prixMenage')); rec.prixMachine = num(fd.get('prixMachine'));
      if (!existing) db.clients.push(rec);
      save(); closeSheet(); render(); toast('Client enregistré ✓');
      if (ds.then === 'menage') ACTIONS['edit-menage']({});
    };
    const del = $('#del-client', ov);
    if (del) del.onclick = () => {
      if (db.menages.some((m) => m.clientId === existing.id)) return alert('Ce client a des ménages enregistrés : il ne peut pas être supprimé.');
      if (!confirm('Supprimer ce client ?')) return;
      db.clients = db.clients.filter((x) => x.id !== existing.id);
      save(); closeSheet(); render();
    };
  });
};

/* ---------- Dépense ---------- */
ACTIONS['edit-depense'] = (ds) => {
  const existing = ds.id ? db.depenses.find((d) => d.id === ds.id) : null;
  const d = existing || { date: ds.date || today(), fournisseur: '', categorie: 'Produits', description: '', montant: '', mode: 'Carte', justificatif: 'Oui', notes: '' };
  const opts = (arr, sel) => arr.map((x) => `<option ${x === sel ? 'selected' : ''}>${x}</option>`).join('');
  const body = `<form id="dep-form"><div class="fields">
      <div class="field"><label>Date</label><input type="date" name="date" value="${d.date}" required></div>
      <div class="field"><label>Montant (€)</label><input type="number" name="montant" inputmode="decimal" step="0.01" min="0" value="${d.montant}" required></div>
      <div class="field"><label>Catégorie</label><select name="categorie">${opts(CATEGORIES_DEP, d.categorie)}</select></div>
      <div class="field"><label>Description</label><input name="description" value="${esc(d.description)}" placeholder="ex. produits ménage"></div>
      <div class="field"><label>Fournisseur</label><input name="fournisseur" value="${esc(d.fournisseur)}" placeholder="ex. Leclerc"></div>
      <div class="field"><label>Payé par</label><select name="mode">${opts(MODES, d.mode)}</select></div>
      <div class="field"><label>Ticket conservé ?</label><select name="justificatif">${opts(['Oui', 'Non'], d.justificatif)}</select></div>
      <div class="field col"><label>Notes</label><textarea name="notes" rows="2">${esc(d.notes)}</textarea></div>
    </div>
    <div class="btns"><button class="btn" type="submit">Enregistrer</button>
    ${existing ? '<button class="btn danger" type="button" id="del-dep">Supprimer</button>' : ''}</div></form>`;
  openSheet(existing ? 'Dépense' : 'Nouvelle dépense', body, (ov) => {
    const form = $('#dep-form', ov);
    form.onsubmit = (e) => {
      e.preventDefault();
      const fd = new FormData(form);
      const rec = existing || { id: uid() };
      ['date', 'categorie', 'description', 'fournisseur', 'mode', 'justificatif', 'notes'].forEach((k) => { rec[k] = String(fd.get(k) || '').trim(); });
      rec.montant = num(fd.get('montant'));
      if (!existing) db.depenses.push(rec);
      save(); closeSheet(); render(); toast('Dépense enregistrée ✓');
    };
    const del = $('#del-dep', ov);
    if (del) del.onclick = () => {
      if (!confirm('Supprimer cette dépense ?')) return;
      db.depenses = db.depenses.filter((x) => x.id !== existing.id);
      save(); closeSheet(); render();
    };
  });
};

/* ---------- Nouvelle facture mensuelle ---------- */
ACTIONS['new-facture'] = (ds) => {
  if (!db.clients.length) return alert("Ajoute d'abord ton client.");
  const s = db.settings;
  if (!s.nom || !s.siret || !s.adresse) {
    if (confirm("Tes informations (nom, adresse, SIRET) ne sont pas complètes : elles sont obligatoires sur une facture.\n\nLes compléter maintenant ?")) { go('#/reglages'); return; }
  }
  const unbilled = db.menages.filter((m) => !m.factureId);
  let clientId = ds.client || (unbilled[0] && unbilled[0].clientId) || db.clients[0].id;
  let ym = ds.month;
  if (!ym) {
    const months = unbilled.filter((m) => m.clientId === clientId).map((m) => m.date.slice(0, 7)).sort();
    ym = months[0] || shiftMonth(today().slice(0, 7), -1);
  }
  const body = `<form id="fact-form">
    <div class="fields">
      <div class="field"><label>Client</label><select name="clientId">${clientOptions(clientId)}</select></div>
      <div class="field"><label>Mois facturé</label><input type="month" name="mois" value="${ym}" required></div>
      <div class="field"><label>Date de la facture</label><input type="date" name="date" value="${today()}" required></div>
    </div>
    <div class="section-title">Ménages inclus</div>
    <div class="list" id="fact-list"></div>
    <div class="total-line"><span>Total de la facture</span><strong id="ftotal"></strong></div>
    <div class="btns"><button class="btn" type="submit" id="fact-submit">Créer la facture</button></div>
  </form>`;
  openSheet('Facture mensuelle', body, (ov) => {
    const form = $('#fact-form', ov);
    const refresh = () => {
      clientId = form.clientId.value; ym = form.mois.value;
      const ms = db.menages.filter((m) => !m.factureId && m.clientId === clientId && m.date.startsWith(ym)).sort((a, b) => a.date.localeCompare(b.date));
      $('#fact-list', ov).innerHTML = ms.length
        ? ms.map((m) => `<label class="check"><input type="checkbox" name="m" value="${m.id}" checked><div class="main" style="flex:1"><div class="t">${fmtDay(m.date)}</div><div class="s small muted">${esc(menageLabel(m))}</div></div><b>${eur(menageTotal(m))}</b></label>`).join('')
        : `<div class="empty">Aucun ménage à facturer pour ce client en ${ym ? monthLabel(ym, false) : 'ce mois'}.</div>`;
      updTotal();
    };
    const updTotal = () => {
      const ids = [...form.querySelectorAll('input[name=m]:checked')].map((i) => i.value);
      const t = sum(db.menages.filter((m) => ids.includes(m.id)).map(menageTotal));
      $('#ftotal', ov).textContent = eur(t);
      $('#fact-submit', ov).disabled = !ids.length;
    };
    form.clientId.onchange = refresh;
    form.mois.onchange = refresh;
    form.addEventListener('change', (e) => { if (e.target.name === 'm') updTotal(); });
    refresh();
    form.onsubmit = (e) => {
      e.preventDefault();
      const ids = [...form.querySelectorAll('input[name=m]:checked')].map((i) => i.value);
      if (!ids.length) return;
      const f = createFacture(clientId, ym, ids, form.date.value);
      closeSheet(); go('#/facture/' + f.id);
      toast('Facture ' + f.numero + ' créée ✓');
    };
  });
};

function nextNumero(year) {
  const re = new RegExp('^F' + year + '-(\\d+)$');
  const nums = db.factures.map((f) => (f.numero.match(re) || [])[1]).filter(Boolean).map(Number);
  const n = nums.length ? Math.max(...nums) + 1 : Math.max(1, num(db.settings.premierNumero) || 1);
  return 'F' + year + '-' + pad(n, 3);
}

function buildLignes(ms) {
  const s = db.settings;
  const lignes = [];
  const add = (desc, pu, qte) => {
    const l = lignes.find((x) => x.desc === desc && x.pu === pu);
    if (l) { l.qte += qte; l.total = round2(l.qte * l.pu); } else lignes.push({ desc, pu, qte, total: round2(qte * pu) });
  };
  ms.forEach((m) => add(s.libelleMenage, num(m.prixMenage), 1));
  ms.forEach((m) => { if (m.machines > 0) add(s.libelleMachine, num(m.prixMachine), +m.machines); });
  ms.forEach((m) => { if (num(m.supplement)) add('Supplément' + (m.supplementLabel ? ' – ' + m.supplementLabel : '') + ' (' + fmtDate(m.date) + ')', num(m.supplement), 1); });
  return lignes;
}

function createFacture(clientId, ym, ids, date) {
  const s = db.settings;
  const c = clientById(clientId);
  const ms = db.menages.filter((m) => ids.includes(m.id)).sort((a, b) => a.date.localeCompare(b.date));
  const lignes = buildLignes(ms);
  const f = {
    id: uid(), numero: nextNumero(date.slice(0, 4)), date, mois: ym,
    echeance: addDays(date, Math.max(0, Math.round(num(s.delai)))),
    clientId, client: { nom: c.nom, adresse: c.adresse, email: c.email, tel: c.tel },
    emetteur: { nom: s.nom, nomCommercial: s.nomCommercial, adresse: s.adresse, siret: s.siret, tel: s.tel, email: s.email, iban: s.iban, bic: s.bic, mentionTVA: s.mentionTVA, mentionsLegales: s.mentionsLegales, delai: s.delai },
    menages: ms.map((m) => ({ id: m.id, date: m.date, logement: m.logement, machines: m.machines, prixMenage: m.prixMenage, prixMachine: m.prixMachine, supplement: m.supplement, supplementLabel: m.supplementLabel, total: menageTotal(m) })),
    lignes, total: sum(lignes.map((l) => l.total)),
    statut: 'À payer', montantEncaisse: 0, dateEncaissement: '', modePaiement: '', created: Date.now()
  };
  db.factures.push(f);
  ms.forEach((m) => { m.factureId = f.id; });
  save();
  return f;
}

/* ---------- Paiement ---------- */
ACTIONS.payment = (ds) => {
  const f = factureById(ds.id);
  const already = num(f.montantEncaisse) > 0;
  const body = `<form id="pay-form"><div class="fields">
      <div class="field"><label>Montant reçu (€)</label><input type="number" name="montant" inputmode="decimal" step="0.01" min="0" value="${already ? f.montantEncaisse : f.total}" required></div>
      <div class="field"><label>Date de réception</label><input type="date" name="date" value="${f.dateEncaissement || today()}" required></div>
      <div class="field"><label>Mode de paiement</label><select name="mode">${MODES.map((x) => `<option ${x === (f.modePaiement || 'Virement') ? 'selected' : ''}>${x}</option>`).join('')}</select></div>
    </div>
    <p class="hint">Total de la facture : ${eur(f.total)}. La date de réception compte pour ta déclaration URSSAF (chiffre d'affaires encaissé).</p>
    <div class="btns"><button class="btn" type="submit">Enregistrer le paiement</button>
    ${already ? '<button class="btn ghost" type="button" id="unpay">Remettre « à payer »</button>' : ''}</div></form>`;
  openSheet('Paiement ' + f.numero, body, (ov) => {
    const form = $('#pay-form', ov);
    form.onsubmit = (e) => {
      e.preventDefault();
      const m = round2(num(form.montant.value));
      f.montantEncaisse = m;
      f.dateEncaissement = m > 0 ? form.date.value : '';
      f.modePaiement = m > 0 ? form.mode.value : '';
      f.statut = m <= 0 ? 'À payer' : (m >= f.total - 0.004 ? 'Payée' : 'Partiellement payée');
      save(); closeSheet(); render(); toast(f.statut === 'Payée' ? 'Facture payée ✓' : 'Paiement enregistré ✓');
    };
    const un = $('#unpay', ov);
    if (un) un.onclick = () => {
      Object.assign(f, { montantEncaisse: 0, dateEncaissement: '', modePaiement: '', statut: 'À payer' });
      save(); closeSheet(); render();
    };
  });
};

ACTIONS['delete-facture'] = (ds) => {
  const f = factureById(ds.id);
  if (!confirm(`Supprimer la facture ${f.numero} ?\nSes ménages redeviendront « à facturer ».`)) return;
  db.menages.forEach((m) => { if (m.factureId === f.id) m.factureId = null; });
  db.factures = db.factures.filter((x) => x.id !== f.id);
  save(); go('#/factures'); toast('Facture supprimée');
};
ACTIONS['cancel-facture'] = (ds) => {
  const f = factureById(ds.id);
  if (!confirm(`Annuler la facture ${f.numero} ?\nElle restera dans la liste avec le statut « Annulée ». Si le client l'a déjà reçue, préviens-le.`)) return;
  db.menages.forEach((m) => { if (m.factureId === f.id) m.factureId = null; });
  f.statut = 'Annulée';
  save(); render(); toast('Facture annulée');
};

/* =========================================================================
   PDF de la facture
   ========================================================================= */
function facturePdf(f) {
  const { jsPDF } = window.jspdf;
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  const E = f.emetteur, C = f.client;
  const W = 210, M = 18, R = W - M;
  const ACC = [15, 118, 110], GREY = [107, 114, 128], LINE = [229, 231, 235];
  let y = 20;

  const text = (t, x, yy, o = {}) => {
    doc.setFont('helvetica', o.bold ? 'bold' : 'normal');
    doc.setFontSize(o.size || 10);
    doc.setTextColor(...(o.color || [22, 24, 29]));
    doc.text(String(t), x, yy, { align: o.align || 'left', maxWidth: o.maxWidth });
  };
  const lines = (t, w, size) => { doc.setFontSize(size); return doc.splitTextToSize(String(t || ''), w); };

  // Émetteur (gauche)
  const titre = E.nomCommercial || E.nom || 'Votre nom';
  text(titre, M, y, { bold: true, size: 16, color: ACC });
  let ly = y + 6;
  const em = [];
  if (E.nomCommercial && E.nom) em.push(E.nom + ' – Entrepreneur individuel (EI)');
  else em.push('Entrepreneur individuel (EI)');
  (E.adresse || '').split('\n').forEach((l) => l.trim() && em.push(l.trim()));
  if (E.siret) em.push('SIRET : ' + E.siret);
  if (E.tel) em.push('Tél. : ' + E.tel);
  if (E.email) em.push(E.email);
  em.forEach((l) => { text(l, M, ly, { size: 9.5, color: [55, 65, 81] }); ly += 4.6; });

  // Titre facture (droite)
  text('FACTURE', R, y + 1, { bold: true, size: 22, align: 'right' });
  let ry = y + 9;
  [['N°', f.numero], ['Date', fmtDate(f.date)], ['Échéance', fmtDate(f.echeance)]].forEach(([k, v]) => {
    text(k, R - 32, ry, { size: 9.5, color: GREY, align: 'right' });
    text(v, R, ry, { size: 9.5, bold: true, align: 'right' }); ry += 5;
  });

  // Client
  y = Math.max(ly, ry) + 8;
  const bx = 112, bw = R - bx;
  const cl = [C.nom, ...(C.adresse || '').split('\n').map((s) => s.trim()).filter(Boolean)];
  if (C.email) cl.push(C.email);
  const bh = 10 + cl.length * 4.8;
  doc.setFillColor(243, 244, 246); doc.roundedRect(bx, y, bw, bh, 2, 2, 'F');
  text('FACTURÉ À', bx + 5, y + 6, { size: 8, bold: true, color: GREY });
  cl.forEach((l, i) => text(l, bx + 5, y + 11.5 + i * 4.8, { size: i ? 9.5 : 10.5, bold: !i, maxWidth: bw - 10 }));
  text('Objet', M, y + 6, { size: 8, bold: true, color: GREY });
  text('Prestations de ménage', M, y + 11.5, { size: 10.5, bold: true });
  text(monthLabel(f.mois), M, y + 16.3, { size: 9.5 });
  y += bh + 10;

  // Tableau des lignes
  const cols = { desc: M, qte: 128, pu: 155, tot: R };
  const head = (yy, labels) => {
    doc.setFillColor(...ACC); doc.rect(M, yy - 5, R - M, 8, 'F');
    labels.forEach(([t, x, al]) => text(t, al === 'right' ? x - 2 : x + 2, yy, { size: 9, bold: true, color: [255, 255, 255], align: al }));
    return yy + 8;
  };
  y = head(y, [['Désignation', cols.desc, 'left'], ['Qté', cols.qte, 'right'], ['Prix unitaire', cols.pu + 10, 'right'], ['Montant', cols.tot, 'right']]);
  f.lignes.forEach((l) => {
    const dl = lines(l.desc, 100, 10);
    doc.setFont('helvetica', 'normal');
    dl.forEach((t, i) => text(t, M + 2, y + i * 4.6, { size: 10 }));
    text(String(l.qte), cols.qte - 2, y, { size: 10, align: 'right' });
    text(eurPdf(l.pu), cols.pu + 8, y, { size: 10, align: 'right' });
    text(eurPdf(l.total), cols.tot - 2, y, { size: 10, align: 'right' });
    y += dl.length * 4.6 + 3;
    doc.setDrawColor(...LINE); doc.line(M, y - 2.5, R, y - 2.5);
  });

  // Total
  y += 3;
  doc.setFillColor(...[240, 253, 250]); doc.roundedRect(120, y - 5.5, R - 120, 11, 2, 2, 'F');
  text('TOTAL À PAYER', 124, y + 1.5, { size: 10, bold: true });
  text(eurPdf(f.total), R - 4, y + 1.5, { size: 13, bold: true, color: ACC, align: 'right' });
  y += 10;
  text(E.mentionTVA || '', R, y, { size: 9, color: GREY, align: 'right' });
  y += 10;

  // Paiement
  const pay = [];
  pay.push(num(E.delai) > 0 ? `À régler au plus tard le ${fmtDate(f.echeance)}.` : 'Paiement à réception de la facture.');
  if (E.iban) pay.push('Par virement – IBAN : ' + E.iban + (E.bic ? '  –  BIC : ' + E.bic : ''));
  pay.push('Merci d\'indiquer la référence ' + f.numero + ' avec votre paiement.');
  text('Règlement', M, y, { size: 10, bold: true }); y += 5;
  pay.forEach((l) => { text(l, M, y, { size: 9.5 }); y += 4.8; });
  y += 6;

  // Détail des interventions
  const ensure = (need) => { if (y + need > 275) { doc.addPage(); y = 20; return true; } return false; };
  ensure(25);
  text('Détail des interventions', M, y, { size: 10, bold: true }); y += 6;
  const dhead = () => head(y, [['Date', M, 'left'], ['Logement', 40, 'left'], ['Prestation', 88, 'left'], ['Montant', R, 'right']]);
  y = dhead();
  f.menages.forEach((m) => {
    if (ensure(7)) y = dhead();
    text(fmtDate(m.date), M + 2, y, { size: 9.5 });
    text(lines(m.logement || '–', 44, 9.5)[0], 42, y, { size: 9.5 });
    text(lines(menageLabel(m), 80, 9.5)[0], 90, y, { size: 9.5 });
    text(eurPdf(m.total), R - 2, y, { size: 9.5, align: 'right' });
    y += 6.2;
    doc.setDrawColor(...LINE); doc.line(M, y - 4, R, y - 4);
  });

  // Pied de page (toutes les pages)
  const foot = lines(E.mentionsLegales || '', R - M, 7.5);
  const pages = doc.getNumberOfPages();
  for (let p = 1; p <= pages; p++) {
    doc.setPage(p);
    let fy = 290 - foot.length * 3.3;
    foot.forEach((l) => { text(l, W / 2, fy, { size: 7.5, color: GREY, align: 'center' }); fy += 3.3; });
    if (pages > 1) text(`Page ${p}/${pages}`, R, 292, { size: 7.5, color: GREY, align: 'right' });
  }
  return doc.output('blob');
}

ACTIONS['share-pdf'] = async (ds) => {
  const f = factureById(ds.id);
  try {
    const blob = facturePdf(f);
    const name = `Facture ${f.numero} - ${monthLabel(f.mois)}.pdf`;
    await shareFile(blob, name, 'Facture ' + f.numero);
  } catch (e) {
    console.error(e);
    alert('Le PDF n\'a pas pu être créé : ' + e.message);
  }
};

/* =========================================================================
   Sauvegarde, exports CSV
   ========================================================================= */
ACTIONS.backup = async () => {
  db.settings.lastBackup = today();
  const blob = new Blob([JSON.stringify(db, null, 1)], { type: 'application/json' });
  const ok = await shareFile(blob, `Sauvegarde-menages-${today()}.json`, 'Sauvegarde Mes Ménages');
  if (ok) { save(); render(); toast('Sauvegarde créée ✓'); }
  else db.settings.lastBackup = load().settings.lastBackup;
};

function toCsv(rows) {
  return '﻿' + rows.map((r) => r.map((v) => {
    v = v == null ? '' : String(v);
    return /[";\n\r]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v;
  }).join(';')).join('\r\n');
}
ACTIONS.csv = (ds) => {
  let rows, name;
  if (ds.kind === 'recettes') {
    rows = [['Date facture', 'Date encaissement', 'Client', 'Logement / référence', 'Prestation', 'N° facture', 'Montant encaissé (€)', 'Mode de paiement', 'Statut', "Mois d'encaissement", 'Montant facturé (€)']];
    [...db.factures].sort((a, b) => a.numero.localeCompare(b.numero)).forEach((f) => {
      const logts = [...new Set(f.menages.map((m) => m.logement).filter(Boolean))].join(', ');
      rows.push([fmtDate(f.date), fmtDate(f.dateEncaissement), f.client.nom, logts, `Ménages ${monthLabel(f.mois, false)} (${f.menages.length})`, f.numero,
        num(f.montantEncaisse) ? dec(f.montantEncaisse) : '', f.modePaiement, f.statut, f.dateEncaissement ? monthLabel(f.dateEncaissement.slice(0, 7), false) : '', dec(f.total)]);
    });
    name = 'Livre-des-recettes';
  } else if (ds.kind === 'depenses') {
    rows = [['Date', 'Fournisseur', 'Catégorie', 'Description', 'Montant (€)', 'Mode de paiement', 'Justificatif conservé ?', 'Notes']];
    [...db.depenses].sort((a, b) => a.date.localeCompare(b.date)).forEach((d) => rows.push([fmtDate(d.date), d.fournisseur, d.categorie, d.description, dec(d.montant), d.mode, d.justificatif, d.notes]));
    name = 'Depenses';
  } else {
    rows = [['Date', 'Client', 'Logement', 'Machines', 'Prix ménage (€)', 'Prix machine (€)', 'Supplément (€)', 'Motif supplément', 'Total (€)', 'Facture', 'Notes']];
    [...db.menages].sort((a, b) => a.date.localeCompare(b.date)).forEach((m) => {
      const f = m.factureId && factureById(m.factureId);
      rows.push([fmtDate(m.date), clientName(m.clientId), m.logement, m.machines, dec(m.prixMenage), dec(m.prixMachine), num(m.supplement) ? dec(m.supplement) : '', m.supplementLabel, dec(menageTotal(m)), f ? f.numero : '', m.notes]);
    });
    name = 'Menages';
  }
  shareFile(new Blob([toCsv(rows)], { type: 'text/csv;charset=utf-8' }), `${name}-${today()}.csv`);
};

ACTIONS.wipe = () => {
  if (!confirm('Effacer TOUTES les données (ménages, factures, clients, réglages) ?')) return;
  if (!confirm('Vraiment ? Cette action est définitive. As-tu fait une sauvegarde ?')) return;
  localStorage.removeItem(STORE_KEY);
  db = load(); go('#/accueil'); render(); toast('Données effacées');
};

/* =========================================================================
   Démarrage
   ========================================================================= */
if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  window.addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
}
render();
