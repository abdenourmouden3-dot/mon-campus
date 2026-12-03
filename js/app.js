/* ==========================================================
   app.js — interface de l'application
   ========================================================== */
(function () {
  'use strict';

  var S = window.Store;
  var main = document.getElementById('main');
  var ui = {
    view: 'accueil',
    query: '',
    calMonth: null,      // Date du 1er du mois affiché
    calSelected: null,   // 'YYYY-MM-DD'
    calShowSessions: true,
    calShowLife: true,
    filters: {
      courses: { q: '', semester: '' },
      studium: { q: '', type: '', course: '', read: '' },
      tasks: { q: '', status: 'actives', course: '', priority: '', sort: 'due' }
    }
  };

  /* ---------- Libellés ---------- */
  var TASK_STATUS = { a_faire: 'À faire', en_cours: 'En cours', termine: 'Terminé' };
  var PRIORITY = { haute: 'Haute', moyenne: 'Moyenne', basse: 'Basse' };
  var ANN_TYPE = { annonce: 'Annonce', ressource: 'Ressource', devoir: 'Devoir', changement: 'Changement' };
  var EVENT_TYPE = { cours: 'Cours', examen: 'Examen', devoir: 'Devoir', perso: 'Personnel', studium: 'Événement Studium' };
  var DAYS = ['Dimanche', 'Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi'];

  /* ---------- Utilitaires ---------- */
  function esc(v) {
    return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function pad(n) { return String(n).padStart(2, '0'); }
  function ymd(d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  function today() { return ymd(new Date()); }
  function parseYmd(s) { var p = s.split('-'); return new Date(+p[0], +p[1] - 1, +p[2]); }
  function addDays(s, n) { var d = parseYmd(s); d.setDate(d.getDate() + n); return ymd(d); }
  function daysBetween(a, b) { return Math.round((parseYmd(b) - parseYmd(a)) / 86400000); }
  function fmtDate(s, opts) {
    if (!s) return '';
    return parseYmd(s).toLocaleDateString('fr-FR', opts || { weekday: 'short', day: 'numeric', month: 'short' });
  }
  function relDay(s) {
    if (!s) return 'Sans date';
    var n = daysBetween(today(), s);
    if (n === 0) return "Aujourd'hui";
    if (n === 1) return 'Demain';
    if (n === -1) return 'Hier';
    if (n < 0) return 'Il y a ' + (-n) + ' j';
    if (n < 7) return 'Dans ' + n + ' j';
    return fmtDate(s);
  }
  function safeUrl(u) { return /^https:\/\//i.test(u || '') ? u : ''; }
  function course(id) { return S.state.courses.find(function (c) { return c.id === id; }); }
  function courseName(id) { var c = course(id); return c ? c.name : ''; }
  function courseColor(id) { var c = course(id); return c ? c.color : ''; }
  function match(q, fields) {
    if (!q) return true;
    var hay = fields.join(' ').toLowerCase();
    return q.toLowerCase().split(/\s+/).every(function (w) { return hay.indexOf(w) >= 0; });
  }
  function courseOptions(withEmpty) {
    var opts = withEmpty ? [{ value: '', label: '— Aucun cours —' }] : [];
    return opts.concat(S.state.courses.map(function (c) { return { value: c.id, label: c.name }; }));
  }
  function sourceBadge(item) {
    if (item.source === 'demo') return '<span class="badge demo" title="Donnée fictive de démonstration">DÉMO</span>';
    if (item.source === 'ics' || item.source === 'studium') return '<span class="badge ics" title="Récupéré depuis votre calendrier Studium">Studium</span>';
    return '';
  }
  function courseTag(id) {
    var c = course(id);
    if (!c) return '';
    return '<span><span class="dot" style="background:' + esc(c.color) + '"></span> ' + esc(c.name) + '</span>';
  }
  function emptyState(title, text, actionsHtml) {
    return '<div class="empty"><strong>' + esc(title) + '</strong><p>' + esc(text) + '</p>' +
      (actionsHtml ? '<div class="actions">' + actionsHtml + '</div>' : '') + '</div>';
  }

  var toastTimer;
  function toast(msg) {
    var t = document.getElementById('toast');
    t.textContent = msg;
    t.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.classList.remove('show'); }, 3200);
  }

  /* ==========================================================
     Formulaires génériques (fenêtre modale)
     ========================================================== */
  var modal = document.getElementById('modal');
  var modalForm = document.getElementById('modal-form');
  var modalCtx = null;

  function fieldHtml(f, v) {
    var id = 'f_' + f.name;
    var req = f.required ? ' <span class="req" aria-hidden="true">*</span>' : '';
    var hint = f.hint ? '<p class="hint" id="' + id + '_h">' + esc(f.hint) + '</p>' : '';
    var aria = f.hint ? ' aria-describedby="' + id + '_h"' : '';
    var common = ' id="' + id + '" name="' + f.name + '"' + (f.required ? ' required' : '') + aria;
    var input;
    if (v === undefined || v === null) v = f.default !== undefined ? f.default : '';
    switch (f.type) {
      case 'textarea':
        input = '<textarea' + common + ' placeholder="' + esc(f.placeholder || '') + '">' + esc(v) + '</textarea>'; break;
      case 'select':
        input = '<select' + common + '>' + f.options.map(function (o) {
          return '<option value="' + esc(o.value) + '"' + (String(o.value) === String(v) ? ' selected' : '') + '>' + esc(o.label) + '</option>';
        }).join('') + '</select>'; break;
      case 'checkbox':
        return '<div class="field"><label class="check"><input type="checkbox"' + common + (v ? ' checked' : '') + '> ' + esc(f.label) + '</label>' + hint + '</div>';
      case 'schedule':
        return scheduleHtml(f, v || []);
      case 'file':
        input = '<input type="file"' + common + (f.accept ? ' accept="' + esc(f.accept) + '"' : '') + '>' + (v ? '<p class="hint">Fichier actuel : ' + esc(v) + ' (choisissez-en un autre pour le remplacer)</p>' : ''); break;
      default:
        input = '<input type="' + (f.type || 'text') + '"' + common + ' value="' + esc(v) + '"' +
          (f.placeholder ? ' placeholder="' + esc(f.placeholder) + '"' : '') +
          (f.min !== undefined ? ' min="' + f.min + '"' : '') + (f.max !== undefined ? ' max="' + f.max + '"' : '') +
          (f.step !== undefined ? ' step="' + f.step + '"' : '') + '>';
    }
    return '<div class="field" data-field="' + f.name + '"><label for="' + id + '">' + esc(f.label) + req + '</label>' + input + hint + '</div>';
  }

  function scheduleHtml(f, rows) {
    var html = '<fieldset class="field" style="border:0;padding:0;margin:0"><legend style="font-weight:600;font-size:.92rem;margin-bottom:5px">' + esc(f.label) + '</legend>';
    for (var i = 0; i < 8; i++) {
      var r = rows[i] || {};
      html += '<div class="field-row" style="grid-template-columns:1.2fr 1fr 1fr 1.4fr;margin-bottom:8px">' +
        '<select name="sch_day_' + i + '" aria-label="Jour du créneau ' + (i + 1) + '"><option value="">Jour…</option>' +
        [1, 2, 3, 4, 5, 6, 0].map(function (d) { return '<option value="' + d + '"' + (r.day === d ? ' selected' : '') + '>' + DAYS[d] + '</option>'; }).join('') +
        '</select><input type="time" name="sch_start_' + i + '" value="' + esc(r.start || '') + '" aria-label="Début du créneau ' + (i + 1) + '">' +
        '<input type="time" name="sch_end_' + i + '" value="' + esc(r.end || '') + '" aria-label="Fin du créneau ' + (i + 1) + '">' +
        '<input type="text" name="sch_room_' + i + '" value="' + esc(r.room || '') + '" placeholder="Salle" aria-label="Salle du créneau ' + (i + 1) + '"></div>';
    }
    return html + '<p class="hint">Jusqu\'à 8 créneaux hebdomadaires (laissez « Jour… » pour une ligne vide). Ils apparaissent dans le calendrier.</p></fieldset>';
  }

  function openForm(opts) {
    modalCtx = opts;
    document.getElementById('modal-title').textContent = opts.title;
    var body = document.getElementById('modal-body');
    var v = opts.values || {};
    body.innerHTML = (opts.intro || '') + opts.fields.map(function (f) {
      if (f.row) return '<div class="field-row">' + f.row.map(function (g) { return fieldHtml(g, v[g.name]); }).join('') + '</div>';
      return fieldHtml(f, v[f.name]);
    }).join('');
    document.getElementById('modal-delete').hidden = !opts.onDelete;
    document.getElementById('modal-submit').textContent = opts.submitLabel || 'Enregistrer';
    modal.showModal();
    var first = body.querySelector('input, select, textarea');
    if (first) first.focus();
  }

  function flatFields(fields) {
    var out = [];
    fields.forEach(function (f) { if (f.row) out = out.concat(f.row); else out.push(f); });
    return out;
  }

  modalForm.addEventListener('submit', function (e) {
    e.preventDefault();
    if (!modalCtx) return;
    var data = {};
    var ok = true;
    modalForm.querySelectorAll('.field.error').forEach(function (el) { el.classList.remove('error'); var er = el.querySelector('.err'); if (er) er.remove(); });
    flatFields(modalCtx.fields).forEach(function (f) {
      if (f.type === 'schedule') {
        var rows = [];
        for (var i = 0; i < 8; i++) {
          var day = modalForm.elements['sch_day_' + i].value;
          if (day === '') continue;
          rows.push({ day: +day, start: modalForm.elements['sch_start_' + i].value, end: modalForm.elements['sch_end_' + i].value, room: modalForm.elements['sch_room_' + i].value.trim() });
        }
        data[f.name] = rows;
        return;
      }
      var el = modalForm.elements[f.name];
      if (f.type === 'file') { data[f.name] = el.files && el.files[0] ? el.files[0] : null; return; }
      var val = f.type === 'checkbox' ? el.checked : el.value.trim();
      if (f.type === 'number' && val !== '') val = Number(val);
      var err = '';
      if (f.required && (val === '' || val === null)) err = 'Ce champ est obligatoire.';
      else if (f.type === 'url' && val && !/^https:\/\//i.test(val)) err = 'Le lien doit commencer par https://';
      if (err) {
        ok = false;
        var wrap = el.closest('.field');
        wrap.classList.add('error');
        wrap.insertAdjacentHTML('beforeend', '<p class="err">' + err + '</p>');
      }
      data[f.name] = val;
    });
    if (!ok) { var firstErr = modalForm.querySelector('.field.error input, .field.error select, .field.error textarea'); if (firstErr) firstErr.focus(); return; }
    var res = modalCtx.onSubmit(data);
    if (res === false) return;
    modal.close();
    modalCtx = null;
  });
  modalForm.querySelectorAll('[data-close]').forEach(function (b) { b.addEventListener('click', function () { modal.close(); modalCtx = null; }); });
  document.getElementById('modal-delete').addEventListener('click', function () {
    if (!modalCtx || !modalCtx.onDelete) return;
    if (!confirm(modalCtx.deleteConfirm || 'Supprimer cet élément ? Cette action est définitive.')) return;
    modalCtx.onDelete();
    modal.close();
    modalCtx = null;
  });

  /* ---------- Formulaires par type ---------- */
  function editCourse(c) {
    c = c || {};
    openForm({
      title: c.id ? 'Modifier le cours' : 'Ajouter un cours',
      values: Object.assign({}, c, { aliasesText: (c.aliases || []).join(', ') }),
      fields: [
        { name: 'name', label: 'Nom du cours', required: true, placeholder: 'ex. Matemáticas I' },
        { row: [
          { name: 'code', label: 'Code ou nom court', placeholder: 'ex. 106500' },
          { name: 'semester', label: 'Semestre', type: 'select', options: [{ value: '1er semestre', label: '1er semestre' }, { value: '2e semestre', label: '2e semestre' }, { value: 'Annuel', label: 'Annuel' }], default: '1er semestre' }
        ] },
        { row: [
          { name: 'professor', label: 'Professeur(e)', placeholder: 'Nom affiché sur Studium' },
          { name: 'color', label: 'Couleur', type: 'color', default: '#1f6f8b' }
        ] },
        { name: 'schedule', label: 'Horaires', type: 'schedule' },
        { name: 'aliasesText', label: 'Autres noms dans Studium', placeholder: 'ex. EGI - GIC', hint: 'Séparés par des virgules. Les dates Studium publiées sous ces noms seront rangées dans ce cours (au lieu de créer un doublon).' },
        { name: 'mergeFrom', label: 'Fusionner un doublon dans ce cours', type: 'select', options: [{ value: '', label: '— Aucun —' }].concat(S.state.courses.filter(function (x) { return x.id !== c.id; }).map(function (x) { return { value: x.id, label: x.name }; })), hint: 'Le cours choisi est supprimé : ses devoirs, examens, notes, thèmes et éléments de banque sont déplacés ici.' },
        { name: 'studiumUrl', label: 'Lien vers le cours sur Studium', type: 'url', placeholder: 'https://studium26.usal.es/course/view.php?id=…', hint: 'Copiez l\'adresse de la page du cours dans Studium pour l\'ouvrir en un clic.' },
        { name: 'notes', label: 'Notes', type: 'textarea' }
      ],
      onSubmit: function (d) {
        var mergeFrom = d.mergeFrom; delete d.mergeFrom;
        d.aliases = (d.aliasesText || '').split(',').map(function (s) { return s.trim(); }).filter(Boolean);
        delete d.aliasesText;
        d.id = c.id; d.source = c.source || 'manuel';
        var saved = S.upsert('courses', d);
        if (mergeFrom) {
          var src = course(mergeFrom);
          if (src && confirm('Fusionner « ' + src.name + ' » dans « ' + d.name + ' » ? « ' + src.name + ' » sera supprimé.')) {
            mergeCourses(saved.id, mergeFrom);
            toast('« ' + src.name + ' » fusionné dans « ' + d.name + ' ».');
            return;
          }
        }
        toast(c.id ? 'Cours modifié.' : 'Cours ajouté.');
      },
      onDelete: c.id ? function () { S.remove('courses', c.id); toast('Cours supprimé.'); } : null,
      deleteConfirm: 'Supprimer ce cours ? Les tâches, annonces et événements liés sont conservés mais ne seront plus rattachés à un cours.'
    });
  }

  // Déplace tout le contenu d'un cours (doublon) vers un autre, puis supprime le doublon.
  function mergeCourses(targetId, srcId) {
    var st = S.state;
    var tgt = st.courses.find(function (x) { return x.id === targetId; });
    var src = st.courses.find(function (x) { return x.id === srcId; });
    if (!tgt || !src || tgt === src) return;
    ['tasks', 'events', 'announcements', 'seances', 'cards', 'bank', 'studyLog'].forEach(function (k) {
      (st[k] || []).forEach(function (x) { if (x.courseId === srcId) x.courseId = targetId; });
    });
    tgt.topics = tgt.topics || [];
    (src.topics || []).forEach(function (t) {
      if (!tgt.topics.some(function (x) { return x.title.toLowerCase() === t.title.toLowerCase(); })) tgt.topics.push(t);
    });
    tgt.grades = (tgt.grades || []).concat(src.grades || []);
    tgt.schedule = (tgt.schedule || []).length ? tgt.schedule : (src.schedule || []);
    if (!tgt.sheet && src.sheet) tgt.sheet = src.sheet;
    tgt.aliases = tgt.aliases || [];
    [src.studiumCategory, src.name].concat(src.aliases || []).forEach(function (a) {
      if (a && a !== tgt.name && tgt.aliases.indexOf(a) < 0) tgt.aliases.push(a);
    });
    st.courses = st.courses.filter(function (x) { return x.id !== srcId; });
    S.save();
  }

  function editTask(t, preset) {
    t = t || Object.assign({ status: 'a_faire', priority: 'moyenne' }, preset || {});
    openForm({
      title: t.id ? 'Modifier la tâche' : 'Nouvelle tâche',
      values: t,
      fields: [
        { name: 'title', label: 'Titre', required: true, placeholder: 'ex. Rendre la feuille d\'exercices 3' },
        { name: 'courseId', label: 'Cours associé', type: 'select', options: courseOptions(true) },
        { row: [
          { name: 'due', label: 'Date limite', type: 'date' },
          { name: 'priority', label: 'Priorité', type: 'select', options: Object.keys(PRIORITY).map(function (k) { return { value: k, label: PRIORITY[k] }; }) }
        ] },
        { name: 'status', label: 'État', type: 'select', options: Object.keys(TASK_STATUS).map(function (k) { return { value: k, label: TASK_STATUS[k] }; }) },
        { name: 'description', label: 'Description', type: 'textarea' }
      ],
      onSubmit: function (d) { d.id = t.id; d.source = t.source || 'manuel'; d.doneAt = d.status === 'termine' ? (t.doneAt || today()) : ''; S.upsert('tasks', d); toast(t.id ? 'Tâche modifiée.' : 'Tâche ajoutée.'); },
      onDelete: t.id ? function () { S.remove('tasks', t.id); toast('Tâche supprimée.'); } : null
    });
  }

  function editAnnouncement(a) {
    a = a || { type: 'annonce', date: today() };
    openForm({
      title: a.id ? 'Modifier la nouveauté' : 'Ajouter une nouveauté (saisie manuelle)',
      intro: '<p class="notice info">Recopiez ici une information vue sur Studium (annonce, ressource, devoir, changement). Elle sera marquée comme <strong>saisie manuelle</strong> : l\'application ne la récupère pas automatiquement.</p>',
      values: a,
      fields: [
        { name: 'title', label: 'Titre', required: true },
        { row: [
          { name: 'type', label: 'Type', type: 'select', options: Object.keys(ANN_TYPE).map(function (k) { return { value: k, label: ANN_TYPE[k] }; }) },
          { name: 'date', label: 'Date de publication', type: 'date', required: true }
        ] },
        { name: 'courseId', label: 'Cours', type: 'select', options: courseOptions(true) },
        { name: 'body', label: 'Contenu ou résumé', type: 'textarea' },
        { name: 'link', label: 'Lien Studium', type: 'url', placeholder: 'https://studium26.usal.es/…', hint: 'Facultatif : lien direct vers l\'annonce ou la ressource.' },
        { name: 'read', label: 'Déjà lu', type: 'checkbox' }
      ],
      onSubmit: function (d) { d.id = a.id; d.source = a.source === 'demo' ? 'demo' : 'manuel'; S.upsert('announcements', d); toast(a.id ? 'Nouveauté modifiée.' : 'Nouveauté ajoutée.'); },
      onDelete: a.id ? function () { S.remove('announcements', a.id); toast('Nouveauté supprimée.'); } : null
    });
  }

  function editEvent(ev, preset) {
    ev = ev || Object.assign({ type: 'perso', date: ui.calSelected || today() }, preset || {});
    var fromIcs = ev.source === 'ics';
    openForm({
      title: ev.id ? 'Modifier l\'événement' : 'Nouvel événement',
      intro: fromIcs ? '<p class="notice info">Événement importé depuis votre fichier Studium (.ics). Vos modifications seront remplacées si vous réimportez un fichier contenant le même événement.</p>' : '',
      values: ev,
      fields: [
        { name: 'title', label: 'Titre', required: true },
        { row: [
          { name: 'type', label: 'Type', type: 'select', options: Object.keys(EVENT_TYPE).map(function (k) { return { value: k, label: EVENT_TYPE[k] }; }) },
          { name: 'date', label: 'Date', type: 'date', required: true }
        ] },
        { row: [
          { name: 'start', label: 'Début', type: 'time', hint: 'Vide = toute la journée' },
          { name: 'end', label: 'Fin', type: 'time' }
        ] },
        { name: 'courseId', label: 'Cours', type: 'select', options: courseOptions(true) },
        { name: 'location', label: 'Lieu' },
        { name: 'notes', label: 'Notes', type: 'textarea' }
      ],
      onSubmit: function (d) { d.id = ev.id; d.source = ev.source || 'manuel'; d.uid = ev.uid; S.upsert('events', d); toast(ev.id ? 'Événement modifié.' : 'Événement ajouté.'); },
      onDelete: ev.id ? function () { S.remove('events', ev.id); toast('Événement supprimé.'); } : null
    });
  }

  function editHabit(h, day) {
    day = day || today();
    h = h || S.state.habits.find(function (x) { return x.date === day; }) || { date: day };
    openForm({
      title: 'Noter ma journée',
      values: h,
      fields: [
        { name: 'date', label: 'Date', type: 'date', required: true },
        { row: [
          { name: 'sleep', label: 'Sommeil (heures)', type: 'number', min: 0, max: 24, step: 0.5 },
          { name: 'study', label: 'Révisions (minutes)', type: 'number', min: 0, max: 1440, step: 5 }
        ] },
        { row: [
          { name: 'sleepQuality', label: 'Qualité du sommeil', type: 'select', options: [{ value: '', label: '—' }, { value: '1', label: '😫 Mauvaise' }, { value: '2', label: '😐 Moyenne' }, { value: '3', label: '🙂 Bonne' }, { value: '4', label: '😴 Excellente' }] },
          { name: 'breaks', label: 'Pauses prises', type: 'number', min: 0, max: 50, step: 1 }
        ] },
        { row: [
          { name: 'phone', label: '📱 Temps de téléphone (heures)', type: 'number', min: 0, max: 24, step: 0.5, hint: 'Voir « Bien-être numérique » (Android) ou « Temps d\'écran » (iPhone).' },
          { name: 'productivity', label: '🚀 Productivité du jour', type: 'select', options: [{ value: '', label: '—' }, { value: '1', label: '1 · Très faible' }, { value: '2', label: '2 · Faible' }, { value: '3', label: '3 · Moyenne' }, { value: '4', label: '4 · Bonne' }, { value: '5', label: '5 · Excellente' }] }
        ] },
        { row: [
          { name: 'sportType', label: 'Sport', placeholder: 'ex. Course, foot, salle' },
          { name: 'sport', label: 'Durée du sport (min)', type: 'number', min: 0, max: 600, step: 5 }
        ] },
        { name: 'note', label: 'Remarque', type: 'textarea', hint: 'Facultatif. Évitez d\'y noter des informations de santé sensibles.' }
      ],
      onSubmit: function (d) {
        var existing = S.state.habits.find(function (x) { return x.date === d.date && x.id !== h.id; });
        if (existing) d.id = existing.id; else d.id = h.id;
        S.upsert('habits', d);
        toast('Journée enregistrée.');
      },
      onDelete: h.id ? function () { S.remove('habits', h.id); } : null
    });
  }

  function editGoal(g) {
    g = g || {};
    openForm({
      title: g.id ? 'Modifier l\'objectif' : 'Nouvel objectif',
      values: g,
      fields: [{ name: 'title', label: 'Objectif', required: true, placeholder: 'ex. Dormir 7 h en semaine' }, { name: 'done', label: 'Atteint', type: 'checkbox' }],
      onSubmit: function (d) { d.id = g.id; d.source = g.source === 'demo' ? 'demo' : 'manuel'; S.upsert('goals', d); },
      onDelete: g.id ? function () { S.remove('goals', g.id); } : null
    });
  }

  /* ==========================================================
     Rendus partagés
     ========================================================== */
  function taskItem(t) {
    var late = t.status !== 'termine' && t.due && t.due < today();
    return '<li class="' + (t.status === 'termine' ? 'done' : '') + '">' +
      '<input type="checkbox" data-toggle-task="' + t.id + '"' + (t.status === 'termine' ? ' checked' : '') + ' aria-label="Marquer « ' + esc(t.title) + ' » comme terminée">' +
      '<div class="main clickable" data-edit-task="' + t.id + '" role="button" tabindex="0">' +
      '<div class="title">' + esc(t.title) + '</div>' +
      '<div class="meta">' +
      '<span class="badge ' + (late ? 'late' : '') + '">' + (late ? 'En retard · ' : '') + esc(relDay(t.due)) + '</span>' +
      '<span class="badge ' + t.priority + '">Priorité ' + esc((PRIORITY[t.priority] || '').toLowerCase()) + '</span>' +
      '<span class="badge ' + t.status + '">' + esc(TASK_STATUS[t.status]) + '</span>' +
      courseTag(t.courseId) + sourceBadge(t) + '</div>' +
      (t.description ? '<div class="desc">' + esc(t.description) + '</div>' : '') +
      '</div></li>';
  }

  function annItem(a, compact) {
    return '<li>' +
      '<div class="main clickable" data-edit-ann="' + a.id + '" role="button" tabindex="0">' +
      '<div class="title">' + (a.read ? '' : '<span class="badge new">Nouveau</span> ') + esc(a.title) + '</div>' +
      '<div class="meta"><span class="badge ' + (a.type === 'devoir' ? 'devoir' : '') + '">' + esc(ANN_TYPE[a.type] || a.type) + '</span>' +
      '<span>' + esc(fmtDate(a.date, { day: 'numeric', month: 'long' })) + '</span>' + courseTag(a.courseId) +
      (a.source === 'demo' ? sourceBadge(a) : '<span class="badge" title="Recopié par vous depuis Studium">Saisie manuelle</span>') + '</div>' +
      (!compact && a.body ? '<div class="desc">' + esc(a.body) + '</div>' : '') +
      '</div>' +
      '<div class="actions">' +
      (safeUrl(a.link) ? '<a class="btn small" href="' + esc(a.link) + '" target="_blank" rel="noopener noreferrer">Ouvrir</a>' : '') +
      '<button class="btn small" data-read-ann="' + a.id + '">' + (a.read ? 'Non lu' : 'Marquer lu') + '</button>' +
      '</div></li>';
  }

  function eventItem(e) {
    var time = e.start ? e.start + (e.end ? '–' + e.end : '') : 'Journée';
    return '<li><span class="dot" style="margin-top:7px;background:' + esc(courseColor(e.courseId) || 'var(--muted)') + '"></span>' +
      '<div class="main clickable" data-edit-event="' + e.id + '" role="button" tabindex="0">' +
      '<div class="title">' + esc(e.title) + '</div>' +
      '<div class="meta"><span>' + esc(relDay(e.date)) + ' · ' + esc(time) + '</span><span class="badge ' + e.type + '">' + esc(EVENT_TYPE[e.type] || e.type) + '</span>' +
      courseTag(e.courseId) + (e.location ? '<span>' + esc(e.location) + '</span>' : '') + sourceBadge(e) + '</div></div></li>';
  }

  function demoNotice() {
    if (!S.hasDemo()) return '';
    return '<div class="notice demo" style="margin-bottom:16px"><strong>Données de démonstration affichées.</strong> Les éléments marqués <span class="badge demo">DÉMO</span> sont fictifs et ne viennent pas de Studium. <button class="btn small" data-action="remove-demo" style="margin-left:6px">Retirer la démo</button></div>';
  }

  /* ==========================================================
     Vues
     ========================================================== */
  var views = {};

  views.accueil = function () {
    var st = S.state, t = today();
    var openTasks = st.tasks.filter(function (x) { return x.status !== 'termine'; });
    var late = openTasks.filter(function (x) { return x.due && x.due < t; });
    var unread = st.announcements.filter(function (a) { return !a.read; });
    var in14 = addDays(t, 14);
    var exams = st.events.filter(function (e) { return e.type === 'examen' && e.date >= t && e.date <= in14; });
    var isEmpty = !st.courses.length && !st.tasks.length && !st.events.length && !st.announcements.length;

    var hour = new Date().getHours();
    var hello = hour < 12 ? 'Bonjour' : hour < 19 ? 'Bon après-midi' : 'Bonsoir';
    var html = '<div class="page-head"><div><h1>' + hello + ' 👋</h1><p>' + esc(fmtDate(t, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })) + '</p></div>' +
      '<div class="actions"><button class="btn primary" data-action="new-task">+ Tâche</button><button class="btn" data-action="new-event">+ Événement</button></div></div>';
    html += demoNotice() + remindersBanner();

    // Pas connecté au compte Google : les données du PC ne peuvent pas arriver ici.
    var CSt = window.Cloud && window.Cloud.status;
    if (CSt && CSt.available && !CSt.user && !S.sync.served) {
      html += '<section class="card" style="margin-bottom:16px;border:2px solid var(--primary)"><h2>☁️ Connectez-vous pour voir vos données</h2>' +
        '<p style="margin:6px 0 12px;color:var(--muted)">Vos cours, tâches et votre programme sont dans votre compte. Connectez-vous avec le même compte Google que sur le PC.</p>' +
        '<button class="btn primary" data-action="cloud-in" style="width:100%">Se connecter avec Google</button></section>';
    } else if (CSt && CSt.user && CSt.state === 'sync' && isEmpty) {
      html += '<section class="card" style="margin-bottom:16px"><p>⏳ Récupération de vos données…</p></section>';
    } else if (CSt && CSt.state === 'error' && CSt.error) {
      html += '<section class="card" style="margin-bottom:16px;border:2px solid var(--danger)"><p>⚠️ ' + esc(CSt.error) + '</p></section>';
    }

    if (isEmpty) {
      html += '<div class="card"><h2>Bienvenue dans votre espace étudiant</h2><p style="margin-top:6px;color:var(--muted)">Pour commencer :</p>' +
        '<ol class="steps"><li><a href="#cours">Ajoutez vos cours</a> (nom, professeur, horaires).</li>' +
        '<li><a href="#studium">Importez votre calendrier Studium</a> (fichier .ics) pour récupérer les dates de remise.</li>' +
        '<li><a href="#taches">Notez vos tâches</a> et vos dates d\'examen.</li></ol>' +
        '<div class="actions" style="margin-top:14px"><button class="btn primary" data-action="new-course">Ajouter mon premier cours</button>' +
        '<button class="btn" data-action="load-demo">Voir avec des données de démonstration</button></div></div>';
      return html;
    }

    // Heures étudiées (suivi + minuteur)
    var fmtH = function (m) { m = Math.round(m); var h = Math.floor(m / 60), r = m % 60; return h ? h + ' h' + (r ? ' ' + String(r).padStart(2, '0') : '') : r + ' min'; };
    var wd = (new Date().getDay() + 6) % 7, wFrom = addDays(t, -wd);
    var minToday = 0, minWeek = 0, minAll = 0;
    st.habits.forEach(function (h) {
      var m = Number(h.study) || 0; if (!m) return;
      minAll += m; if (h.date >= wFrom && h.date <= t) minWeek += m; if (h.date === t) minToday += m;
    });
    var goalMin = dailyCfg().goalHours * 60;
    var pct = goalMin ? Math.min(100, minToday / goalMin * 100) : 0;
    html += '<section class="card" style="margin-bottom:16px"><p style="font-size:1.1rem;margin:0">📚 Aujourd\'hui, vous avez étudié <strong>' + fmtH(minToday) + '</strong>' +
      (goalMin ? ' sur ' + fmtH(goalMin) + (minToday >= goalMin ? ' — objectif atteint 🎉' : '') : '') + '.</p>' +
      '<p style="margin:6px 0 10px;color:var(--muted)">Cette semaine : <strong>' + fmtH(minWeek) + '</strong> · Au total : <strong>' + fmtH(minAll) + '</strong></p>' +
      (goalMin ? '<div class="progress"><i style="width:' + pct + '%"></i></div>' : '') + '</section>';

    html += '<div class="stats">' +
      '<a class="card stat" href="#taches" style="text-decoration:none;color:inherit"><strong>' + openTasks.length + '</strong><span>tâches à faire</span></a>' +
      '<a class="card stat" href="#taches" style="text-decoration:none;color:inherit"><strong style="color:' + (late.length ? 'var(--danger)' : 'inherit') + '">' + late.length + '</strong><span>en retard</span></a>' +
      '<a class="card stat" href="#studium" style="text-decoration:none;color:inherit"><strong>' + unread.length + '</strong><span>nouveautés non lues</span></a>' +
      '<a class="card stat" href="#calendrier" style="text-decoration:none;color:inherit"><strong>' + exams.length + '</strong><span>examens sous 14 jours</span></a></div>';

    // Cours du jour
    var dow = new Date().getDay();
    var sessions = [];
    st.courses.forEach(function (c) { (c.schedule || []).forEach(function (s) { if (s.day === dow) sessions.push({ c: c, s: s }); }); });
    sessions.sort(function (a, b) { return (a.s.start || '').localeCompare(b.s.start || ''); });

    var nextTasks = openTasks.slice().sort(function (a, b) { return (a.due || '9999').localeCompare(b.due || '9999'); }).slice(0, 5);
    var recentAnn = st.announcements.slice().sort(function (a, b) { return b.date.localeCompare(a.date); }).slice(0, 4);
    var important = st.events.filter(function (e) { return e.date >= t && e.date <= in14; })
      .sort(function (a, b) { return (a.date + (a.start || '')).localeCompare(b.date + (b.start || '')); }).slice(0, 6);

    // Bilan de la semaine : affiché le dimanche et le lundi
    var dowToday = new Date().getDay();
    if (dowToday === 0 || dowToday === 1) html += '<div style="margin-bottom:16px">' + weekSummaryCard() + '</div>';

    // To-do list du jour : tâches d'aujourd'hui, en retard ou sans date (+ celles terminées aujourd'hui)
    var todos = st.tasks.filter(function (x) {
      if (x.status === 'termine') return x.doneAt === t;
      return !x.due || x.due <= t;
    }).sort(function (a, b) {
      return (a.status === 'termine') - (b.status === 'termine') || (a.due || '9999').localeCompare(b.due || '9999');
    });
    var todoDone = todos.filter(function (x) { return x.status === 'termine'; }).length;
    html += '<section class="card" style="margin-bottom:16px"><div class="card-head"><h2>📝 À faire aujourd\'hui</h2>' +
      (todos.length ? '<span class="badge ' + (todoDone === todos.length ? 'ok' : '') + '">' + todoDone + ' / ' + todos.length + ' fait(s)</span>' : '') + '</div>' +
      '<div class="topic-add" style="margin:0 0 12px"><input type="text" id="todo-in" placeholder="Ajouter une chose à faire… (Entrée pour valider)" aria-label="Nouvelle chose à faire" autocomplete="off">' +
      '<button class="btn primary" data-action="todo-add">Ajouter</button></div>' +
      (todos.length ? '<div class="progress" style="margin-bottom:10px"><i style="width:' + (todoDone / todos.length * 100) + '%"></i></div><ul class="list">' + todos.map(function (x) {
        var late = x.status !== 'termine' && x.due && x.due < t;
        return '<li class="' + (x.status === 'termine' ? 'done' : '') + '"><input type="checkbox" data-toggle-task="' + x.id + '"' + (x.status === 'termine' ? ' checked' : '') + ' aria-label="Fait : ' + esc(x.title) + '">' +
          '<div class="main clickable" data-edit-task="' + x.id + '" role="button" tabindex="0"><div class="title" style="font-weight:500">' + esc(x.title) + '</div>' +
          (late || x.courseId ? '<div class="meta">' + (late ? '<span class="badge late">En retard · ' + esc(relDay(x.due)) + '</span>' : '') + courseTag(x.courseId) + '</div>' : '') + '</div>' +
          '<button class="icon-btn" data-del-task="' + x.id + '" aria-label="Supprimer « ' + esc(x.title) + ' »" title="Supprimer">✕</button></li>';
      }).join('') + '</ul>' : '<p style="color:var(--muted);font-size:.92rem">Rien pour aujourd\'hui. Ajoutez ce que vous voulez faire : réviser un thème, rendre un devoir, faire les courses…</p>') +
      '</section>';

    // Programme Prépa exam du jour
    var prepToday = st.prep.find(function (d) { return d.date === t; });
    if (prepToday) {
      html += '<section class="card" style="margin-bottom:16px;border-left:4px solid var(--primary)"><div class="card-head"><h2>🎯 Prépa exam aujourd\'hui</h2><a href="#prepa">Programme complet</a></div>' +
        '<div class="prep-chips">' + prepToday.blocks.map(function (b, i) { return prepChip(b, prepToday.id, i); }).join('') + '</div>' +
        (prepToday.note ? '<p style="color:var(--muted);margin-top:8px">' + esc(prepToday.note) + '</p>' : '') + '</section>';
    }

    // Compte à rebours des examens
    var allExams = st.events.filter(function (e) { return e.type === 'examen' && e.date >= t; })
      .sort(function (a, b) { return a.date.localeCompare(b.date); });
    html += '<section class="card" style="margin-bottom:16px"><div class="card-head"><h2>⏳ Mes examens</h2><button class="btn small" data-action="new-exam">+ Ajouter un examen</button></div>' +
      (allExams.length ? '<div class="grid grid-auto">' + allExams.slice(0, 8).map(function (e) {
        var n = daysBetween(t, e.date);
        var col = n <= 7 ? 'var(--danger)' : n <= 21 ? 'var(--warn)' : 'var(--ok)';
        return '<div class="card clickable" data-edit-event="' + e.id + '" role="button" tabindex="0" style="border-left:5px solid ' + esc(courseColor(e.courseId) || col) + ';display:flex;gap:14px;align-items:center;padding:14px">' +
          '<div style="text-align:center;min-width:64px"><strong style="font-size:1.8rem;color:' + col + ';line-height:1">' + (n === 0 ? 'Auj.' : n) + '</strong><div style="font-size:.8rem;color:var(--muted)">' + (n === 0 ? '' : n === 1 ? 'jour' : 'jours') + '</div></div>' +
          '<div style="min-width:0"><div class="title" style="font-weight:600">' + esc(courseName(e.courseId) || e.title) + '</div>' +
          '<div style="color:var(--muted);font-size:.88rem">' + esc(courseName(e.courseId) ? e.title + ' · ' : '') + esc(fmtDate(e.date, { weekday: 'short', day: 'numeric', month: 'long' })) + (e.start ? ' · ' + esc(e.start) : '') + '</div></div></div>';
      }).join('') + '</div>' : emptyState('Aucun examen enregistré', 'Studium ne publie pas toujours les dates d\'examen. Ajoutez-les (calendrier officiel de l\'école) pour voir combien de jours il vous reste.', '<button class="btn primary small" data-action="new-exam">+ Ajouter un examen</button>')) + '</section>';

    html += '<div class="grid grid-2">';
    html += '<section class="card"><div class="card-head"><h2>Prochaines tâches</h2><a href="#taches">Tout voir</a></div>' +
      (nextTasks.length ? '<ul class="list">' + nextTasks.map(taskItem).join('') + '</ul>' : emptyState('Rien à faire pour le moment', 'Ajoutez une tâche pour suivre vos devoirs.', '<button class="btn small" data-action="new-task">+ Ajouter une tâche</button>')) + '</section>';
    html += '<section class="card"><div class="card-head"><h2>Dates importantes (14 jours)</h2><a href="#calendrier">Calendrier</a></div>' +
      (important.length ? '<ul class="list">' + important.map(eventItem).join('') + '</ul>' : emptyState('Aucune date à venir', 'Ajoutez vos examens ou importez votre calendrier Studium.', '<a class="btn small" href="#studium">Importer depuis Studium</a>')) + '</section>';
    html += '<section class="card"><div class="card-head"><h2>Nouveautés Studium récentes</h2><a href="#studium">Tout voir</a></div>' +
      (recentAnn.length ? '<ul class="list">' + recentAnn.map(function (a) { return annItem(a, true); }).join('') + '</ul>' : emptyState('Aucune nouveauté enregistrée', 'La récupération automatique n\'est pas disponible. Consultez Studium et notez ici ce qui est important.', '<a class="btn small" href="' + esc(window.Studium.links.home) + '" target="_blank" rel="noopener noreferrer">Ouvrir Studium</a>')) + '</section>';
    html += '<section class="card"><div class="card-head"><h2>Cours aujourd\'hui</h2><a href="#cours">Mes cours</a></div>' +
      (sessions.length ? '<ul class="list">' + sessions.map(function (x) {
        return '<li><span class="dot" style="margin-top:7px;background:' + esc(x.c.color) + '"></span><div class="main"><div class="title">' + esc(x.c.name) + '</div><div class="meta"><span>' + esc(x.s.start || '') + (x.s.end ? '–' + esc(x.s.end) : '') + '</span>' + (x.s.room ? '<span>' + esc(x.s.room) + '</span>' : '') + '</div></div></li>';
      }).join('') + '</ul>' : emptyState('Pas de cours aujourd\'hui', st.courses.length ? 'Profitez-en pour avancer vos tâches.' : 'Ajoutez vos cours et leurs horaires.')) + '</section>';
    html += '</div>';
    return html;
  };

  views.cours = function () {
    var f = ui.filters.courses;
    var list = S.state.courses.filter(function (c) {
      return (!f.semester || c.semester === f.semester) && match(f.q, [c.name, c.code, c.professor, c.notes]);
    }).sort(function (a, b) { return a.name.localeCompare(b.name); });
    var html = '<div class="page-head"><div><h1>Mes cours</h1><p>Vos matières, professeurs, horaires et liens Studium.</p></div>' +
      '<div class="actions"><button class="btn primary" data-action="new-course">+ Ajouter un cours</button></div></div>' + demoNotice();
    if (!S.state.courses.length) {
      return html + emptyState('Aucun cours pour l\'instant', 'Ajoutez vos matières de première année pour les associer à vos tâches et à votre calendrier.', '<button class="btn primary" data-action="new-course">+ Ajouter un cours</button>');
    }
    html += '<div class="filters"><input type="search" data-filter="courses.q" value="' + esc(f.q) + '" placeholder="Filtrer les cours…" aria-label="Filtrer les cours">' +
      '<select data-filter="courses.semester" aria-label="Semestre"><option value="">Tous les semestres</option>' +
      ['1er semestre', '2e semestre', 'Annuel'].map(function (s) { return '<option' + (f.semester === s ? ' selected' : '') + '>' + s + '</option>'; }).join('') + '</select></div>';
    if (!list.length) return html + emptyState('Aucun cours ne correspond', 'Modifiez la recherche ou le filtre.');
    html += '<div class="grid grid-auto">' + list.map(function (c) {
      var openT = S.state.tasks.filter(function (t) { return t.courseId === c.id && t.status !== 'termine'; }).length;
      return '<article class="card course-card" style="--c:' + esc(c.color) + '">' +
        '<div><h3>' + esc(c.name) + ' ' + sourceBadge(c) + '</h3><div class="meta">' + esc([c.code, c.semester].filter(Boolean).join(' · ')) + '</div></div>' +
        (c.professor ? '<div class="meta">👤 ' + esc(c.professor) + '</div>' : '') +
        ((c.schedule || []).length ? '<div class="meta">' + c.schedule.map(function (s) { return esc(DAYS[s.day] + ' ' + (s.start || '') + (s.end ? '–' + s.end : '') + (s.room ? ' · ' + s.room : '')); }).join('<br>') + '</div>' : '') +
        '<div class="meta">' + openT + ' tâche(s) en cours</div>' +
        '<div class="actions"><button class="btn small" data-edit-course="' + c.id + '">Modifier</button>' +
        '<button class="btn small" data-action="new-task" data-course="' + c.id + '">+ Tâche</button>' +
        '<button class="btn small" data-goto-seances="' + c.id + '">📓 Séances (' + S.state.seances.filter(function (s) { return s.courseId === c.id; }).length + ')</button>' +
        (safeUrl(c.studiumUrl) ? '<a class="btn small" href="' + esc(c.studiumUrl) + '" target="_blank" rel="noopener noreferrer">Studium ↗</a>' : '') + '</div></article>';
    }).join('') + '</div>';
    return html;
  };

  /* ---------- Progression : thèmes de chaque matière + 3 niveaux ---------- */
  var LEVELS = ['Vu en cours', 'Révisé', 'Maîtrisé'];
  function coursePct(c) {
    var t = c.topics || [];
    if (!t.length) return null;
    var n = 0;
    t.forEach(function (x) { (x.lv || []).forEach(function (v) { if (v) n++; }); });
    return Math.round(n / (t.length * 3) * 100);
  }

  views.progression = function () {
    var st = S.state;
    var html = '<div class="page-head"><div><h1>Progression par matière</h1><p>Ajoutez les thèmes de chaque matière et cochez où vous en êtes.</p></div></div>' +
      '<div class="notice" style="margin-bottom:16px"><div class="lvl-legend"><span>☑ <strong>1. Vu en cours</strong> : le thème a été fait en classe</span><span>☑ <strong>2. Révisé</strong> : vous l\'avez retravaillé</span><span>☑ <strong>3. Maîtrisé</strong> : vous savez faire les exercices seul</span></div></div>';
    if (!st.courses.length) return html + emptyState('Aucune matière', 'Ajoutez d\'abord vos cours.', '<a class="btn primary" href="#cours">Mes cours</a>');
    html += '<div class="grid grid-2">' + st.courses.slice().sort(function (a, b) { return a.name.localeCompare(b.name); }).map(function (c) {
      var topics = c.topics || [];
      var pct = coursePct(c);
      return '<section class="card" style="border-top:3px solid ' + esc(c.color) + '">' +
        '<div class="card-head"><h2>' + esc(c.name) + '</h2><span class="pct" style="color:' + (pct == null ? 'var(--muted)' : pct >= 70 ? 'var(--ok)' : pct >= 35 ? 'var(--warn)' : 'var(--primary)') + '">' + (pct == null ? '–' : pct + ' %') + '</span></div>' +
        '<div class="progress"><i style="width:' + (pct || 0) + '%;background:' + esc(c.color) + '"></i></div>' +
        (topics.length ? '<table class="topic-table"><thead><tr><th>Thème</th><th title="Vu en cours">Vu</th><th title="Révisé">Révisé</th><th title="Maîtrisé">Maîtrisé</th></tr></thead><tbody>' +
          topics.map(function (t) {
            return '<tr><td class="t-title" data-edit-topic="' + c.id + '|' + t.id + '" title="Modifier ou supprimer">' + esc(t.title) + '</td>' +
              [0, 1, 2].map(function (i) {
                return '<td><input type="checkbox" data-topic-lv="' + c.id + '|' + t.id + '|' + i + '"' + (t.lv && t.lv[i] ? ' checked' : '') + ' aria-label="' + esc(LEVELS[i] + ' : ' + t.title) + '"></td>';
              }).join('') + '</tr>';
          }).join('') + '</tbody></table>'
          : '<p style="color:var(--muted);font-size:.9rem;margin-top:10px">Aucun thème. Ajoutez le premier chapitre ci-dessous.</p>') +
        '<div class="topic-add"><input type="text" id="topic-in-' + c.id + '" data-topic-input="' + c.id + '" placeholder="Nouveau thème (ex. Tema 1 : Cinemática)" aria-label="Nouveau thème pour ' + esc(c.name) + '">' +
        '<button class="btn small primary" data-add-topic="' + c.id + '">Ajouter</button></div></section>';
    }).join('') + '</div>';
    return html;
  };

  function addTopic(courseId) {
    var inp = document.getElementById('topic-in-' + courseId);
    var title = inp ? inp.value.trim() : '';
    if (!title) { toast('Écrivez le nom du thème.'); if (inp) inp.focus(); return; }
    var c = course(courseId);
    c.topics = c.topics || [];
    c.topics.push({ id: S.uid(), title: title, lv: [false, false, false] });
    S.save();
    var again = document.getElementById('topic-in-' + courseId);
    if (again) again.focus();
  }

  function editTopic(courseId, topicId) {
    var c = course(courseId);
    var t = (c.topics || []).find(function (x) { return x.id === topicId; });
    if (!t) return;
    openForm({
      title: 'Modifier le thème',
      values: { title: t.title, l0: t.lv[0], l1: t.lv[1], l2: t.lv[2] },
      fields: [
        { name: 'title', label: 'Thème', required: true },
        { name: 'l0', label: '1. Vu en cours', type: 'checkbox' },
        { name: 'l1', label: '2. Révisé', type: 'checkbox' },
        { name: 'l2', label: '3. Maîtrisé', type: 'checkbox' }
      ],
      onSubmit: function (d) { t.title = d.title; t.lv = [d.l0, d.l1, d.l2]; S.save(); },
      onDelete: function () { c.topics = c.topics.filter(function (x) { return x.id !== topicId; }); S.save(); toast('Thème supprimé.'); }
    });
  }

  views.studium = function () {
    var st = S.state, f = ui.filters.studium, L = window.Studium.links;
    var stat = window.Studium.status(st.settings);
    var last = st.settings.lastIcsImport;
    var icsCount = st.events.filter(function (e) { return e.source === 'ics'; }).length;

    var html = '<div class="page-head"><div><h1>Nouveautés Studium</h1><p>Annonces, ressources, devoirs et changements publiés par vos professeurs.</p></div>' +
      '<div class="actions"><button class="btn" data-action="refresh">↻ Actualiser</button><button class="btn primary" data-action="new-ann">+ Ajouter une nouveauté</button></div></div>';

    var R = window.Studium.runtime;
    var syncBlock;
    if (!R.served && location.protocol === 'https:') {
      syncBlock = '<div class="notice info"><strong>Version en ligne (téléphone).</strong> La synchronisation automatique de Studium se fait sur votre PC. Sur le téléphone, vos devoirs Studium arrivent par <strong>Google Agenda</strong> (abonnement au calendrier Studium), et les annonces par l\'application officielle <strong>Moodle</strong>.</div>';
    } else if (!R.served) {
      syncBlock = '<div class="notice warn"><strong>Mise à jour automatique désactivée.</strong> Pour l\'activer, lancez l\'application avec <code>lancer.ps1</code> puis ouvrez <code>http://localhost:8080</code> (voir README).</div>';
    } else if (!R.configured) {
      syncBlock = '<div class="notice info"><strong>Activez la mise à jour automatique du calendrier (une seule fois) :</strong><ol class="steps">' +
        '<li>Ouvrez <a href="' + esc(L.calendarExport) + '" target="_blank" rel="noopener noreferrer">Studium → Exportar calendario ↗</a> et connectez-vous avec idUSAL.</li>' +
        '<li>Choisissez « Todos los eventos » et « Eventos recientes y próximos 60 días ».</li>' +
        '<li>Cliquez sur <strong>Obtener URL del calendario</strong>, copiez le lien et collez-le ci-dessous.</li></ol>' +
        '<div class="filters" style="margin:10px 0 0"><input id="cal-url" type="url" autocomplete="off" spellcheck="false" placeholder="https://studium26.usal.es/calendar/export_execute.php?…" aria-label="Lien du calendrier Studium">' +
        '<button class="btn primary" data-action="save-cal-url">Enregistrer</button></div>' +
        '<p class="hint" style="font-size:.85rem;margin-top:6px">Ce lien est secret : il est chiffré sur votre ordinateur, hors du projet, et n\'est jamais réaffiché. Aucun mot de passe n\'est demandé.</p></div>';
    } else {
      syncBlock = '<div class="notice ' + (R.error ? 'warn' : 'ok') + '"><strong>' + (R.error ? 'Erreur de synchronisation : ' : 'Calendrier synchronisé automatiquement. ') + '</strong>' +
        (R.error ? esc(window.Studium.errorText(R.error)) : 'Il se met à jour à chaque ouverture de l\'application (au plus toutes les 5 minutes) et avec « Actualiser ».') +
        '<dl class="kv" style="margin-top:8px"><dt>Dernière mise à jour</dt><dd>' + (R.lastSync ? esc(new Date(R.lastSync).toLocaleString('fr-FR')) : 'pas encore') + '</dd></dl>' +
        '<div class="actions" style="margin-top:8px"><button class="btn small" data-action="refresh">↻ Actualiser</button><button class="btn small danger" data-action="remove-cal-url">Déconnecter le calendrier</button></div></div>';
    }

    html += '<section class="card"><div class="card-head"><h2>Connexion à Studium</h2><span class="sync-pill ' + stat.level + '">' + esc(stat.text) + '</span></div>' +
      syncBlock +
      '<div class="grid grid-2" style="margin-top:14px">' +
      '<div><h3>Automatique</h3><ul class="plain">' +
      '<li><strong>Calendrier</strong> : devoirs, examens, dates de remise (avec le lien ci-dessus).</li></ul></div>' +
      '<div><h3>Pas automatique (pas autorisé par l\'USAL)</h3><ul class="plain">' +
      '<li>Annonces, ressources, notes : utilisez l\'application <strong>Moodle</strong> sur votre téléphone, ou notez-les ici.</li></ul></div></div>' +
      '<dl class="kv" style="margin-top:14px"><dt>Événements Studium</dt><dd>' + icsCount + ' <a href="#calendrier">voir le calendrier</a></dd></dl>' +
      '<div class="actions" style="margin-top:14px">' +
      '<a class="btn" href="' + esc(L.home) + '" target="_blank" rel="noopener noreferrer">Ouvrir Studium ↗</a>' +
      '<a class="btn" href="' + esc(L.notifications) + '" target="_blank" rel="noopener noreferrer">Notifications Studium ↗</a>' +
      '<label class="btn ghost" for="ics-input">Importer un fichier .ics</label><input id="ics-input" type="file" accept=".ics,text/calendar" hidden></div></section>';

    var list = st.announcements.filter(function (a) {
      return (!f.type || a.type === f.type) && (!f.course || a.courseId === f.course) &&
        (!f.read || (f.read === 'unread' ? !a.read : a.read)) && match(f.q, [a.title, a.body, courseName(a.courseId)]);
    }).sort(function (a, b) { return b.date.localeCompare(a.date); });

    html += '<h2 class="section-title">Mes notes des nouveautés</h2>' + demoNotice();
    if (!st.announcements.length) {
      return html + emptyState('Aucune nouveauté enregistrée', 'Quand un professeur publie une annonce, un devoir ou une ressource sur Studium, notez-la ici pour la retrouver avec vos tâches.', '<button class="btn primary" data-action="new-ann">+ Ajouter une nouveauté</button>');
    }
    html += '<div class="filters"><input type="search" data-filter="studium.q" value="' + esc(f.q) + '" placeholder="Rechercher dans les nouveautés…" aria-label="Rechercher dans les nouveautés">' +
      '<select data-filter="studium.type" aria-label="Type"><option value="">Tous les types</option>' + Object.keys(ANN_TYPE).map(function (k) { return '<option value="' + k + '"' + (f.type === k ? ' selected' : '') + '>' + ANN_TYPE[k] + '</option>'; }).join('') + '</select>' +
      '<select data-filter="studium.course" aria-label="Cours"><option value="">Tous les cours</option>' + st.courses.map(function (c) { return '<option value="' + c.id + '"' + (f.course === c.id ? ' selected' : '') + '>' + esc(c.name) + '</option>'; }).join('') + '</select>' +
      '<select data-filter="studium.read" aria-label="Lecture"><option value="">Lues et non lues</option><option value="unread"' + (f.read === 'unread' ? ' selected' : '') + '>Non lues</option><option value="read"' + (f.read === 'read' ? ' selected' : '') + '>Lues</option></select></div>';
    html += list.length ? '<div class="card"><ul class="list">' + list.map(function (a) { return annItem(a); }).join('') + '</ul></div>' : emptyState('Aucun résultat', 'Modifiez vos filtres.');
    return html;
  };

  views.taches = function () {
    var f = ui.filters.tasks, t = today();
    var list = S.state.tasks.filter(function (x) {
      var okStatus = f.status === 'actives' ? x.status !== 'termine' : (!f.status || x.status === f.status);
      return okStatus && (!f.course || x.courseId === f.course) && (!f.priority || x.priority === f.priority) &&
        match(f.q, [x.title, x.description, courseName(x.courseId)]);
    });
    var prio = { haute: 0, moyenne: 1, basse: 2 };
    list.sort(function (a, b) {
      if (f.sort === 'priority') return prio[a.priority] - prio[b.priority] || (a.due || '9999').localeCompare(b.due || '9999');
      return (a.due || '9999').localeCompare(b.due || '9999');
    });
    var html = '<div class="page-head"><div><h1>Tâches</h1><p>Devoirs, révisions et choses à rendre.</p></div>' +
      '<div class="actions"><button class="btn primary" data-action="new-task">+ Nouvelle tâche</button></div></div>' + demoNotice();
    if (!S.state.tasks.length) return html + emptyState('Aucune tâche', 'Ajoutez votre premier devoir avec sa date limite et sa priorité.', '<button class="btn primary" data-action="new-task">+ Nouvelle tâche</button>');
    html += '<div class="filters"><input type="search" data-filter="tasks.q" value="' + esc(f.q) + '" placeholder="Rechercher une tâche…" aria-label="Rechercher une tâche">' +
      '<select data-filter="tasks.status" aria-label="État"><option value="actives"' + (f.status === 'actives' ? ' selected' : '') + '>À faire + en cours</option><option value=""' + (f.status === '' ? ' selected' : '') + '>Tous les états</option>' + Object.keys(TASK_STATUS).map(function (k) { return '<option value="' + k + '"' + (f.status === k ? ' selected' : '') + '>' + TASK_STATUS[k] + '</option>'; }).join('') + '</select>' +
      '<select data-filter="tasks.course" aria-label="Cours"><option value="">Tous les cours</option>' + S.state.courses.map(function (c) { return '<option value="' + c.id + '"' + (f.course === c.id ? ' selected' : '') + '>' + esc(c.name) + '</option>'; }).join('') + '</select>' +
      '<select data-filter="tasks.priority" aria-label="Priorité"><option value="">Toutes priorités</option>' + Object.keys(PRIORITY).map(function (k) { return '<option value="' + k + '"' + (f.priority === k ? ' selected' : '') + '>' + PRIORITY[k] + '</option>'; }).join('') + '</select>' +
      '<select data-filter="tasks.sort" aria-label="Trier par"><option value="due"' + (f.sort === 'due' ? ' selected' : '') + '>Trier par date</option><option value="priority"' + (f.sort === 'priority' ? ' selected' : '') + '>Trier par priorité</option></select></div>';
    var done = S.state.tasks.filter(function (x) { return x.status === 'termine'; }).length;
    html += '<p style="color:var(--muted);margin-bottom:10px;font-size:.9rem">' + list.length + ' tâche(s) affichée(s) · ' + done + ' terminée(s) au total. Cochez une tâche pour la marquer terminée.</p>';
    html += list.length ? '<div class="card"><ul class="list">' + list.map(taskItem).join('') + '</ul></div>' : emptyState('Aucune tâche ne correspond', f.status === 'actives' ? 'Tout est fait ! Choisissez « Tous les états » pour revoir les tâches terminées.' : 'Modifiez vos filtres.');
    return html;
  };

  // Tous les éléments d'un jour donné pour le calendrier.
  function itemsForDay(day) {
    var st = S.state, out = [];
    st.events.forEach(function (e) { if (e.date === day) out.push({ kind: 'event', type: e.type, title: e.title, time: e.start || '', color: courseColor(e.courseId), ref: e }); });
    st.tasks.forEach(function (t) { if (t.due === day && t.status !== 'termine') out.push({ kind: 'task', type: 'tache', title: 'À rendre : ' + t.title, time: '', color: courseColor(t.courseId), ref: t }); });
    if (ui.calShowSessions) {
      var dow = parseYmd(day).getDay();
      st.courses.forEach(function (c) { (c.schedule || []).forEach(function (s) { if (s.day === dow) out.push({ kind: 'session', type: 'cours', title: c.name, time: s.start || '', end: s.end, room: s.room, color: c.color, ref: c }); }); });
    }
    return out.sort(function (a, b) { return (a.time || '00').localeCompare(b.time || '00'); });
  }

  function habitFor(day) { return S.state.habits.find(function (h) { return h.date === day; }); }
  function has(v) { return v !== undefined && v !== null && v !== ''; }
  function lifeLine(h) {
    if (!h) return '';
    var parts = [];
    if (has(h.sleep)) parts.push('😴' + h.sleep + 'h');
    if (has(h.sport) && +h.sport > 0) parts.push('🏃' + h.sport + '′');
    if (has(h.study) && +h.study > 0) parts.push('📚' + h.study + '′');
    if (has(h.phone)) parts.push('📱' + h.phone + 'h');
    return parts.length ? '<span class="cal-life">' + esc(parts.join(' ')) + '</span>' : '';
  }
  var QUALITY = { 1: '😫 mauvaise', 2: '😐 moyenne', 3: '🙂 bonne', 4: '😴 excellente' };

  views.calendrier = function () {
    if (!ui.calMonth) { var n = new Date(); ui.calMonth = new Date(n.getFullYear(), n.getMonth(), 1); }
    if (!ui.calSelected) ui.calSelected = today();
    var m = ui.calMonth, t = today();
    var first = new Date(m.getFullYear(), m.getMonth(), 1);
    var offset = (first.getDay() + 6) % 7; // semaine commençant le lundi
    var start = new Date(first); start.setDate(1 - offset);
    var html = '<div class="page-head"><div><h1>Calendrier</h1><p>Cours, examens, devoirs et événements personnels.</p></div>' +
      '<div class="actions"><button class="btn primary" data-action="new-event">+ Événement</button><a class="btn" href="#studium">Importer depuis Studium</a></div></div>' + demoNotice();
    var week = ui.calMode === 'week';
    var wStart = addDays(ui.calSelected, -((parseYmd(ui.calSelected).getDay() + 6) % 7));
    html += '<div class="card"><div class="cal-head"><div class="actions"><button class="btn small" data-cal="-1" aria-label="Précédent">‹</button><button class="btn small" data-cal="0">Aujourd\'hui</button><button class="btn small" data-cal="1" aria-label="Suivant">›</button>' +
      '<span style="width:8px"></span><button class="btn small' + (week ? '' : ' primary') + '" data-action="cal-mode" data-mode="month">Mois</button><button class="btn small' + (week ? ' primary' : '') + '" data-action="cal-mode" data-mode="week">Semaine</button></div>' +
      '<h2>' + esc(week ? 'Semaine du ' + fmtDate(wStart, { day: 'numeric', month: 'long' }) : m.toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' })) + '</h2>' +
      '<div class="actions"><label class="check" style="font-size:.9rem"><input type="checkbox" data-action="toggle-sessions"' + (ui.calShowSessions ? ' checked' : '') + '> Séances de cours</label>' +
      '<label class="check" style="font-size:.9rem"><input type="checkbox" data-action="toggle-life"' + (ui.calShowLife ? ' checked' : '') + '> Mon suivi (sommeil, sport)</label></div></div>';
    if (week) {
      html += '<div class="cal-grid cal-week-grid">';
      for (var w = 0; w < 7; w++) {
        var wk = addDays(wStart, w);
        var wItems = itemsForDay(wk);
        html += '<button class="cal-day cal-week' + (wk === t ? ' today' : '') + (wk === ui.calSelected ? ' selected' : '') + '" data-day="' + wk + '">' +
          '<span class="cal-wd"><span class="cal-num">' + parseYmd(wk).getDate() + '</span> ' + esc(parseYmd(wk).toLocaleDateString('fr-FR', { weekday: 'long' })) + '</span>' +
          (wItems.length ? wItems.map(function (it) {
            return '<span class="cal-ev ' + it.type + ' cal-ev-full" style="--c:' + esc(it.color || 'var(--muted)') + '"><b>' + esc(it.time ? it.time + (it.end ? '–' + it.end : '') : 'Journée') + '</b> ' + esc(it.title) + (it.room ? ' · ' + esc(it.room) : '') + '</span>';
          }).join('') : '<span class="cal-more">Libre</span>') +
          (ui.calShowLife ? lifeLine(habitFor(wk)) : '') + '</button>';
      }
      html += '</div>';
    } else {
    html += '<div class="cal-grid" role="grid">' + ['Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam', 'Dim'].map(function (d) { return '<div class="cal-dow" role="columnheader">' + d + '</div>'; }).join('');
    for (var i = 0; i < 42; i++) {
      var d = new Date(start); d.setDate(start.getDate() + i);
      var key = ymd(d);
      var items = itemsForDay(key);
      var cls = 'cal-day' + (d.getMonth() !== m.getMonth() ? ' other' : '') + (key === t ? ' today' : '') + (key === ui.calSelected ? ' selected' : '');
      html += '<button class="' + cls + '" data-day="' + key + '" aria-label="' + esc(fmtDate(key, { weekday: 'long', day: 'numeric', month: 'long' })) + ', ' + items.length + ' élément(s)">' +
        '<span class="cal-num">' + d.getDate() + '</span>' +
        items.slice(0, 3).map(function (it) { return '<span class="cal-ev ' + it.type + '" style="--c:' + esc(it.color || 'var(--muted)') + '">' + esc((it.time ? it.time + ' ' : '') + it.title) + '</span>'; }).join('') +
        (items.length > 3 ? '<span class="cal-more">+' + (items.length - 3) + ' autre(s)</span>' : '') +
        (ui.calShowLife ? lifeLine(habitFor(key)) : '') + '</button>';
      if (i === 34 && d.getMonth() !== m.getMonth()) break; // 5 semaines suffisent
    }
    html += '</div>';
    }
    html += '<div class="legend"><span><i style="background:var(--danger)"></i>Examen</span><span><i style="background:var(--warn)"></i>Devoir / à rendre</span><span><i style="background:var(--muted)"></i>Cours, perso, Studium (couleur du cours)</span></div></div>';

    var sel = itemsForDay(ui.calSelected);
    var hd = habitFor(ui.calSelected);
    var life = '<div class="notice" style="margin-bottom:12px;display:flex;flex-wrap:wrap;gap:8px 16px;align-items:center">' +
      (hd ? '<span>😴 Sommeil : <strong>' + esc(has(hd.sleep) ? hd.sleep + ' h' : '–') + '</strong>' + (hd.sleepQuality ? ' (' + esc(QUALITY[hd.sleepQuality]) + ')' : '') + '</span>' +
        '<span>🏃 Sport : <strong>' + esc(has(hd.sport) && +hd.sport > 0 ? hd.sport + ' min' + (hd.sportType ? ' · ' + hd.sportType : '') : '–') + '</strong></span>' +
        '<span>📚 Révisions : <strong>' + esc(has(hd.study) ? hd.study + ' min' : '–') + '</strong></span>' +
        '<span>📱 Téléphone : <strong>' + esc(has(hd.phone) ? hd.phone + ' h' : '–') + '</strong></span>' +
        '<span>🚀 Productivité : <strong>' + esc(has(hd.productivity) ? hd.productivity + '/5' : '–') + '</strong></span>'
        : '<span style="color:var(--muted)">Rien noté pour ma journée.</span>') +
      '<span class="spacer"></span><button class="btn small" data-action="day-habit">' + (hd ? 'Modifier ma journée' : '+ Noter ma journée') + '</button></div>';
    html += '<section class="card"><div class="card-head"><h2>' + esc(fmtDate(ui.calSelected, { weekday: 'long', day: 'numeric', month: 'long' })) + '</h2><button class="btn small" data-action="new-event">+ Ajouter ce jour</button></div>' + life +
      (sel.length ? '<ul class="list">' + sel.map(function (it) {
        var attr = it.kind === 'event' ? 'data-edit-event="' + it.ref.id + '"' : it.kind === 'task' ? 'data-edit-task="' + it.ref.id + '"' : 'data-edit-course="' + it.ref.id + '"';
        var label = it.kind === 'task' ? 'Tâche' : it.kind === 'session' ? 'Séance de cours' : EVENT_TYPE[it.type];
        return '<li><span class="dot" style="margin-top:7px;background:' + esc(it.color || 'var(--muted)') + '"></span><div class="main clickable" ' + attr + ' role="button" tabindex="0"><div class="title">' + esc(it.title) + '</div>' +
          '<div class="meta"><span>' + esc(it.time ? it.time + (it.end ? '–' + it.end : '') : 'Journée') + '</span><span class="badge ' + it.type + '">' + esc(label) + '</span>' + (it.room ? '<span>' + esc(it.room) + '</span>' : '') + (it.ref.location ? '<span>' + esc(it.ref.location) + '</span>' : '') + sourceBadge(it.ref) + '</div>' +
          (it.kind === 'event' && it.ref.notes ? '<div class="desc">' + esc(it.ref.notes.slice(0, 300)) + '</div>' : '') + '</div></li>';
      }).join('') + '</ul>' : emptyState('Rien de prévu ce jour-là', 'Cliquez sur « Ajouter ce jour » pour créer un événement.')) + '</section>';
    return html;
  };

  views.suivi = function () {
    var st = S.state;
    var html = '<div class="page-head"><div><h1>Suivi personnel</h1><p>Facultatif : sommeil, révisions, pauses et objectifs. Rien n\'est obligatoire.</p></div>' +
      '<div class="actions"><button class="btn primary" data-action="new-habit">Noter ma journée</button><button class="btn" data-action="new-goal">+ Objectif</button></div></div>' + demoNotice() +
      '<div style="margin-bottom:16px">' + weekSummaryCard() + '</div>' + statsCard();
    var days = [];
    for (var i = 6; i >= 0; i--) days.push(addDays(today(), -i));
    var byDate = {};
    st.habits.forEach(function (h) { byDate[h.date] = h; });
    function chart(key, unit, max, color) {
      return '<div class="bars">' + days.map(function (d) {
        var h = byDate[d], v = h && h[key] !== '' && h[key] != null ? Number(h[key]) : null;
        var pct = v == null ? 0 : Math.min(100, (v / max) * 100);
        return '<div class="bar" title="' + esc(fmtDate(d)) + '"><b>' + (v == null ? '–' : esc(v)) + '</b><i style="height:' + pct + '%;background:' + color + '"></i><span>' + esc(parseYmd(d).toLocaleDateString('fr-FR', { weekday: 'narrow' })) + '</span></div>';
      }).join('') + '</div><p style="color:var(--muted);font-size:.85rem;margin-top:6px">' + unit + '</p>';
    }
    function avg(key) {
      var vals = days.map(function (d) { return byDate[d] && byDate[d][key]; }).filter(function (v) { return v !== undefined && v !== '' && v !== null; }).map(Number);
      return vals.length ? (vals.reduce(function (a, b) { return a + b; }, 0) / vals.length) : null;
    }
    var aS = avg('sleep'), aR = avg('study'), aP = avg('phone'), aQ = avg('productivity');
    html += '<div class="stats">' +
      '<div class="card stat"><strong>' + (aS == null ? '–' : aS.toFixed(1) + ' h') + '</strong><span>😴 sommeil moyen (7 j)</span></div>' +
      '<div class="card stat"><strong>' + (aR == null ? '–' : (aR / 60).toFixed(1) + ' h') + '</strong><span>📚 étude / jour</span></div>' +
      '<div class="card stat"><strong style="color:' + (aP != null && aR != null && aP > aR / 60 ? 'var(--danger)' : 'inherit') + '">' + (aP == null ? '–' : aP.toFixed(1) + ' h') + '</strong><span>📱 téléphone / jour</span></div>' +
      '<div class="card stat"><strong>' + (aQ == null ? '–' : aQ.toFixed(1) + '/5') + '</strong><span>🚀 productivité moyenne</span></div></div>';
    if (!st.habits.length) {
      html += emptyState('Aucune journée notée', 'Notez en 10 secondes vos heures de sommeil, vos minutes de révision et vos pauses pour voir votre semaine.', '<button class="btn primary" data-action="new-habit">Noter ma journée</button>');
    } else {
      html += '<section class="card"><div class="card-head"><h2>Sommeil, étude, téléphone et productivité (14 jours)</h2></div><p style="color:var(--muted);font-size:.85rem;margin-bottom:8px">Remplissez « Noter ma journée » chaque soir pour que le graphique se complète. Cliquez sur une légende pour masquer une courbe.</p><div style="position:relative;height:320px"><canvas id="chart-life" aria-label="Graphique des heures de révision et de sommeil des 14 derniers jours" role="img"></canvas></div></section>';
    }
    var done = st.goals.filter(function (g) { return g.done; }).length;
    html += '<section class="card" style="margin-top:16px"><div class="card-head"><h2>Objectifs</h2><span class="badge ok">' + done + ' / ' + st.goals.length + ' atteints</span></div>' +
      (st.goals.length ? '<div class="progress"><i style="width:' + (st.goals.length ? done / st.goals.length * 100 : 0) + '%"></i></div><ul class="list" style="margin-top:12px">' + st.goals.map(function (g) {
        return '<li class="' + (g.done ? 'done' : '') + '"><input type="checkbox" data-toggle-goal="' + g.id + '"' + (g.done ? ' checked' : '') + ' aria-label="Objectif atteint : ' + esc(g.title) + '"><div class="main clickable" data-edit-goal="' + g.id + '" role="button" tabindex="0"><div class="title">' + esc(g.title) + ' ' + sourceBadge(g) + '</div></div></li>';
      }).join('') + '</ul>' : emptyState('Aucun objectif', 'Par exemple : « 7 h de sommeil en semaine » ou « 1 h de révision par jour ».', '<button class="btn small" data-action="new-goal">+ Objectif</button>')) + '</section>';
    if (st.habits.length) {
      html += '<section class="card"><h2>Historique</h2><ul class="list" style="margin-top:10px">' + st.habits.slice().sort(function (a, b) { return b.date.localeCompare(a.date); }).slice(0, 14).map(function (h) {
        return '<li><div class="main clickable" data-edit-habit="' + h.id + '" role="button" tabindex="0"><div class="title">' + esc(fmtDate(h.date, { weekday: 'long', day: 'numeric', month: 'long' })) + ' ' + sourceBadge(h) + '</div><div class="meta">' +
          '<span>Sommeil : ' + esc(h.sleep === '' || h.sleep == null ? '–' : h.sleep + ' h') + '</span><span>Révisions : ' + esc(h.study === '' || h.study == null ? '–' : h.study + ' min') + '</span><span>Pauses : ' + esc(h.breaks === '' || h.breaks == null ? '–' : h.breaks) + '</span>' +
          (has(h.sport) && +h.sport > 0 ? '<span>Sport : ' + esc(h.sport + ' min' + (h.sportType ? ' · ' + h.sportType : '')) + '</span>' : '') + '</div>' +
          (h.note ? '<div class="desc">' + esc(h.note) + '</div>' : '') + '</div></li>';
      }).join('') + '</ul></section>';
    }
    return html;
  };

  views.parametres = function () {
    var st = S.state, L = window.Studium.links;
    var size = 0;
    try { size = (localStorage.getItem(S.KEY) || '').length; } catch (e) { /* ignore */ }
    var html = '<div class="page-head"><div><h1>Données et Studium</h1><p>Où sont vos données, comment les sauvegarder ou les effacer, et comment relier Studium.</p></div></div>';

    html += '<section class="card"><h2>Vos données restent sur cet appareil</h2>' +
      '<ul class="plain">' + (S.sync.served
        ? '<li>Tout est enregistré dans un <strong>fichier sur ce PC</strong> : <code>%LOCALAPPDATA%\\MonCampus\\donnees.json</code>. Votre application installée, Edge, Chrome et les mises à jour faites par Claude voient les mêmes données. État : <strong>' + esc(S.sync.status === 'ok' ? 'enregistré ✓' : S.sync.status) + '</strong>.</li>'
        : '<li>Ouvert sans le serveur local : les données sont seulement dans ce navigateur (localStorage). Ouvrez <code>http://localhost:8080</code> pour utiliser le fichier partagé du PC.</li>') +
      '<li>Aucun compte, aucun serveur distant, aucune donnée envoyée sur Internet. Pas de mot de passe stocké. Seul le calendrier est téléchargé depuis Studium (si vous l\'activez).</li>' +
      '<li>Les données ne vont pas sur un autre appareil (téléphone) : utilisez l\'export / import pour les transférer.</li>' +
      '<li>Une copie est gardée dans le navigateur pour fonctionner si le serveur est arrêté.</li></ul>' +
      '<dl class="kv" style="margin-top:12px"><dt>Contenu</dt><dd>' + st.courses.length + ' cours · ' + st.tasks.length + ' tâches · ' + st.events.length + ' événements · ' + st.announcements.length + ' nouveautés · ' + st.habits.length + ' journées suivies</dd>' +
      '<dt>Taille</dt><dd>' + (size / 1024).toFixed(1) + ' Ko</dd></dl>' +
      '<div class="actions" style="margin-top:14px"><button class="btn" data-action="export">⇩ Exporter une sauvegarde (.json)</button>' +
      '<label class="btn" for="backup-input">⇪ Restaurer une sauvegarde</label><input id="backup-input" type="file" accept=".json,application/json" hidden>' +
      (S.hasDemo() ? '<button class="btn" data-action="remove-demo">Retirer les données de démo</button>' : '<button class="btn" data-action="load-demo">Charger des données de démo</button>') +
      '<button class="btn danger" data-action="wipe">Supprimer toutes mes données</button></div></section>';

    // Synchronisation cloud (PC ↔ téléphone)
    var CS = window.Cloud ? window.Cloud.status : { available: false };
    var csLabel = { off: 'Non connecté', sync: 'Synchronisation…', ok: 'Synchronisé ✓', error: 'Erreur' }[CS.state] || '';
    html = html.replace('</p></div></div>', '</p></div></div>' +
      '<section class="card" style="border:2px solid var(--accent)"><div class="card-head"><h2>☁️ Synchronisation PC ↔ téléphone</h2><span class="badge ' + (CS.state === 'ok' ? 'ok' : CS.state === 'error' ? 'late' : '') + '">' + esc(csLabel) + '</span></div>' +
      (!CS.available ? '<p class="notice warn">Module de synchronisation indisponible.</p>'
        : CS.user
          ? '<p>Connecté avec <strong>' + esc(CS.user.email) + '</strong>. Vos données sont les mêmes sur tous les appareils où vous êtes connecté.</p>' +
            (CS.lastSync ? '<p style="color:var(--muted);font-size:.88rem;margin-top:4px">Dernière synchronisation : ' + esc(CS.lastSync.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit', second: '2-digit' })) + '</p>' : '') +
            (CS.error ? '<p class="notice warn" style="margin-top:8px">' + esc(CS.error) + '</p>' : '') +
            '<div class="actions" style="margin-top:10px"><button class="btn" data-action="cloud-now">Synchroniser maintenant</button><button class="btn ghost" data-action="cloud-out">Se déconnecter</button></div>'
          : '<p>Connectez-vous avec votre compte Google sur le PC <strong>et</strong> sur le téléphone : vos cours, tâches, programme, notes… seront les mêmes partout.</p>' +
            '<ul class="plain"><li>Vos données vont dans <strong>votre</strong> projet Firebase (serveurs de Google à Madrid), et seul votre compte peut les lire.</li><li>Pas synchronisés : les fichiers de la Banque (PDF, photos) et le lien secret Studium.</li></ul>' +
            '<div class="actions" style="margin-top:10px"><button class="btn primary" data-action="cloud-in">Se connecter avec Google</button></div>') +
      '</section>');
    var B = ui.backup;
    var notifState = !('Notification' in window) ? 'unsupported' : Notification.permission;
    html += '<section class="card"><h2>💾 Sauvegarde automatique</h2>' +
      (window.Studium.runtime.served
        ? '<p style="margin-top:6px">Une copie de vos données est enregistrée <strong>chaque semaine</strong> (les 8 dernières sont gardées) dans :</p><p><code>' + esc(B && B.folder ? B.folder : '…') + '</code></p>' +
          '<dl class="kv" style="margin-top:8px"><dt>Dernière sauvegarde</dt><dd>' + esc(st.settings.lastAutoBackup ? new Date(st.settings.lastAutoBackup).toLocaleString('fr-FR') : 'jamais') + '</dd><dt>Copies conservées</dt><dd>' + (B ? B.count : '–') + '</dd></dl>' +
          '<p style="color:var(--muted);font-size:.85rem;margin-top:6px">Si ce dossier est dans OneDrive, il est aussi copié dans votre compte OneDrive. Ces fichiers contiennent vos données : ne les partagez pas.</p>' +
          '<div class="actions" style="margin-top:10px"><button class="btn" data-action="backup-now">Sauvegarder maintenant</button></div>'
        : '<p class="notice warn" style="margin-top:8px">Disponible quand l\'application est ouverte via <code>http://localhost:8080</code>.</p>') + '</section>';
    var dn = dailyCfg();
    html += '<section class="card"><div class="card-head"><h2>🔔 Notifications quotidiennes (Windows)</h2><span class="badge ' + (dn.enabled ? 'ok' : '') + '">' + (dn.enabled ? 'Activées' : 'Désactivées') + '</span></div>' +
      '<p>Envoyées par le serveur, <strong>même si l\'application est fermée</strong> :</p><ul class="plain">' +
      '<li><strong>' + esc(dn.morning) + '</strong> — examens qui approchent (J-14, J-7, J-3, J-2, veille, jour J) et remises du jour / du lendemain.</li>' +
      '<li><strong>' + esc(dn.afternoon) + '</strong> — alerte si vous avez étudié moins de <strong>' + fmt1(dn.goalHours) + ' h</strong> aujourd\'hui.</li>' +
      '<li><strong>' + esc(dn.evening) + '</strong> — bilan de vos heures d\'étude, et rappel de noter votre journée (sommeil, sport) si ce n\'est pas fait.</li></ul>' +
      '<p style="color:var(--muted);font-size:.85rem;margin-top:6px">Les heures d\'étude viennent du minuteur et de « Noter ma journée ».</p>' +
      '<div class="actions" style="margin-top:10px"><button class="btn primary" data-action="edit-daily">Régler</button>' +
      (window.Studium.runtime.served ? '<button class="btn" data-action="test-daily">Envoyer une notification test</button>' : '') + '</div></section>';
    html += '<section class="card"><h2>🔔 Rappels dans le navigateur</h2><p style="margin-top:6px">Si l\'application est ouverte sans le serveur : notification la veille et le jour d\'une remise, et jusqu\'à 3 jours avant un examen.</p>' +
      '<div class="actions" style="margin-top:10px">' + (notifState === 'granted' ? '<span class="badge ok">Rappels activés</span><button class="btn small" data-action="test-reminder">Tester</button>'
        : notifState === 'denied' ? '<span class="badge late">Bloqués par le navigateur</span><span style="color:var(--muted);font-size:.85rem">Autorisez les notifications pour localhost dans les réglages du navigateur.</span>'
        : notifState === 'unsupported' ? '<span class="badge">Non pris en charge par ce navigateur</span>'
        : '<button class="btn primary" data-action="enable-reminders">Activer les rappels</button>') + '</div></section>';
    html += '<section class="card"><h2>🚀 Démarrage automatique</h2><p style="margin-top:6px">Le serveur local se lance avec Windows : ouvrez simplement Mon Campus (ou <code>http://localhost:8080</code>).</p>' +
      '<p style="color:var(--muted);font-size:.85rem;margin-top:6px">Pour le désactiver : <code>powershell -ExecutionPolicy Bypass -File .\\demarrage-auto.ps1 -Retirer</code></p></section>';
    html += '<section class="card"><h2>Relier Studium : ce qui a été vérifié</h2>' +
      '<div class="notice ok" style="margin-top:10px"><strong>Vérifié (configuration publique de Studium, 28/11/2026)</strong><ul>' +
      '<li>Studium 2026-27 est une plateforme Moodle : <code>studium26.usal.es</code> (<code>studium.usal.es</code> y redirige).</li>' +
      '<li>La connexion passe exclusivement par <strong>idUSAL</strong> (authentification unique de l\'université).</li>' +
      '<li>Le service mobile de Moodle est activé : l\'application officielle <strong>Moodle</strong> (App Store / Google Play) fonctionne avec Studium.</li>' +
      '<li>Moodle propose en standard l\'<strong>export du calendrier</strong> (.ics) depuis la page Calendrier.</li></ul></div>' +
      '<div class="notice warn"><strong>Non vérifié — à demander à l\'USAL</strong><ul>' +
      '<li>Aucune API documentée n\'est proposée aux étudiants pour une application personnelle.</li>' +
      '<li>Le jeton d\'accès du service mobile est prévu pour l\'application officielle Moodle ; l\'utiliser ici sans autorisation n\'est pas prévu.</li>' +
      '<li>Le lien d\'abonnement au calendrier n\'a pas pu être testé sans votre compte : la synchronisation sera confirmée au premier essai.</li></ul></div>' +
      '<h3 style="margin-top:16px">Importer le calendrier de Studium (méthode disponible)</h3><ol class="steps">' +
      '<li>Connectez-vous à <a href="' + esc(L.home) + '" target="_blank" rel="noopener noreferrer">Studium</a> avec idUSAL, comme d\'habitude.</li>' +
      '<li>Ouvrez <a href="' + esc(L.calendarExport) + '" target="_blank" rel="noopener noreferrer">Calendrier → Exportar calendario</a>.</li>' +
      '<li>Choisissez « Todos los eventos » (ou seulement vos cours) et une période (« Eventos recientes y próximos 60 días »), puis <strong>Exportar</strong>.</li>' +
      '<li>Revenez ici, page <a href="#studium">Studium</a>, et cliquez sur <strong>Importer un fichier .ics</strong>. Répétez l\'opération pour mettre à jour.</li></ol>' +
      '<p style="color:var(--muted);font-size:.9rem;margin-top:6px">Le bouton « Obtener URL del calendario » de Studium produit un lien secret qui donne accès à votre calendrier sans mot de passe : ne le partagez avec personne. Vous pouvez l\'ajouter à votre propre Google Agenda (« Autres agendas → À partir de l\'URL ») pour voir vos devoirs Studium sur votre téléphone.</p>' +
      '<h3 style="margin-top:16px">Recevoir les annonces sans attendre</h3><ul class="plain">' +
      '<li>Installez l\'application officielle <strong>Moodle</strong> et connectez-vous à <code>studium26.usal.es</code> avec idUSAL : notifications push des annonces et devoirs.</li>' +
      '<li>Réglez vos <a href="' + esc(L.notificationPrefs) + '" target="_blank" rel="noopener noreferrer">préférences de notification Studium</a> pour recevoir les annonces par e-mail.</li></ul>' +
      '<h3 style="margin-top:16px">Message à envoyer au support Studium</h3>' +
      '<p style="margin-top:6px">Adresse indiquée dans le manuel d\'accès de l\'USAL : <a href="' + esc(L.support) + '">studium@usal.es</a>. Un modèle de message est dans le fichier <code>README.md</code> (section « Demande à l\'USAL »).</p></section>';
    return html;
  };

  views.recherche = function () {
    var q = ui.query, st = S.state;
    var courses = st.courses.filter(function (c) { return match(q, [c.name, c.code, c.professor, c.notes]); });
    var tasks = st.tasks.filter(function (t) { return match(q, [t.title, t.description, courseName(t.courseId)]); });
    var anns = st.announcements.filter(function (a) { return match(q, [a.title, a.body, courseName(a.courseId)]); });
    var events = st.events.filter(function (e) { return match(q, [e.title, e.notes, e.location, courseName(e.courseId)]); });
    var bankHits = st.bank.filter(function (b) { return match(q, [b.title, b.content, b.fileName, courseName(b.courseId)]); });
    var total = courses.length + tasks.length + anns.length + events.length + bankHits.length;
    var html = '<div class="page-head"><div><h1>Résultats pour « ' + esc(q) + ' »</h1><p>' + total + ' résultat(s)</p></div><button class="btn" data-action="clear-search">Effacer la recherche</button></div>';
    if (!total) return html + emptyState('Aucun résultat', 'Essayez un autre mot-clé (nom de cours, titre de tâche…).');
    if (courses.length) html += '<h2 class="section-title">Cours</h2><div class="card"><ul class="list">' + courses.map(function (c) { return '<li><span class="dot" style="margin-top:7px;background:' + esc(c.color) + '"></span><div class="main clickable" data-edit-course="' + c.id + '" role="button" tabindex="0"><div class="title">' + esc(c.name) + '</div><div class="meta">' + esc([c.code, c.professor].filter(Boolean).join(' · ')) + '</div></div></li>'; }).join('') + '</ul></div>';
    if (tasks.length) html += '<h2 class="section-title">Tâches</h2><div class="card"><ul class="list">' + tasks.map(taskItem).join('') + '</ul></div>';
    if (anns.length) html += '<h2 class="section-title">Nouveautés</h2><div class="card"><ul class="list">' + anns.map(function (a) { return annItem(a); }).join('') + '</ul></div>';
    if (bankHits.length) html += '<h2 class="section-title">Banque</h2><div class="card"><ul class="list">' + bankHits.map(function (b) { return bankItemHtml(b, course(b.courseId), true); }).join('') + '</ul></div>';
    if (events.length) html += '<h2 class="section-title">Événements</h2><div class="card"><ul class="list">' + events.map(eventItem).join('') + '</ul></div>';
    return html;
  };

  /* ==========================================================
     1. NOTES ET MOYENNE (notes sur 10, système espagnol)
     ========================================================== */
  function gradeOn10(g) { return g.max ? (Number(g.score) / Number(g.max)) * 10 : 0; }
  function courseGrades(c) {
    var gs = c.grades || [];
    var w = 0, sum = 0;
    gs.forEach(function (g) { var wg = Number(g.weight) || 0; w += wg; sum += gradeOn10(g) * wg; });
    var target = has(c.targetGrade) ? Number(c.targetGrade) : 5;
    var res = { count: gs.length, weight: w, avg: w ? sum / w : null, target: target, needed: null, remaining: Math.max(0, 100 - w) };
    if (res.remaining > 0 && gs.length) res.needed = (target * 100 - sum) / res.remaining;
    return res;
  }
  function fmt1(n) { return (Math.round(n * 100) / 100).toLocaleString('fr-FR', { maximumFractionDigits: 2 }); }
  function gradeColor(n) { return n == null ? 'var(--muted)' : n >= 7 ? 'var(--ok)' : n >= 5 ? 'var(--warn)' : 'var(--danger)'; }

  function editGrade(courseId, g) {
    var c = course(courseId);
    g = g || { max: 10, weight: '', date: today() };
    openForm({
      title: (g.id ? 'Modifier la note' : 'Ajouter une note') + ' — ' + c.name,
      values: g,
      fields: [
        { name: 'label', label: 'Épreuve', required: true, placeholder: 'ex. Parcial 1, Prácticas, Examen final' },
        { row: [
          { name: 'score', label: 'Note obtenue', type: 'number', required: true, min: 0, step: 0.01 },
          { name: 'max', label: 'Sur', type: 'number', required: true, min: 1, step: 0.01, hint: 'ex. 10' }
        ] },
        { row: [
          { name: 'weight', label: 'Poids dans la note finale (%)', type: 'number', required: true, min: 0, max: 100, step: 1, hint: 'Voir la guía docente de la matière.' },
          { name: 'date', label: 'Date', type: 'date' }
        ] }
      ],
      onSubmit: function (d) {
        if (Number(d.score) > Number(d.max)) { alert('La note ne peut pas dépasser le maximum.'); return false; }
        c.grades = c.grades || [];
        if (g.id) Object.assign(g, d); else { d.id = S.uid(); c.grades.push(d); }
        S.save(); toast('Note enregistrée.');
      },
      onDelete: g.id ? function () { c.grades = c.grades.filter(function (x) { return x.id !== g.id; }); S.save(); } : null
    });
  }

  function editTarget(courseId) {
    var c = course(courseId);
    openForm({
      title: 'Objectif — ' + c.name,
      values: { targetGrade: has(c.targetGrade) ? c.targetGrade : 5 },
      fields: [{ name: 'targetGrade', label: 'Note finale visée (sur 10)', type: 'number', required: true, min: 0, max: 10, step: 0.5, hint: '5 = aprobado, 7 = notable, 9 = sobresaliente' }],
      onSubmit: function (d) { c.targetGrade = d.targetGrade; S.save(); }
    });
  }

  views.notes = function () {
    var st = S.state;
    var html = '<div class="page-head"><div><h1>Notes et moyenne</h1><p>Notes sur 10. Indiquez le poids de chaque épreuve (guía docente) pour connaître la note qu\'il vous faut.</p></div></div>';
    if (!st.courses.length) return html + emptyState('Aucune matière', 'Ajoutez d\'abord vos cours.', '<a class="btn primary" href="#cours">Mes cours</a>');
    var all = st.courses.map(courseGrades).filter(function (r) { return r.avg != null; });
    var gAvg = all.length ? all.reduce(function (a, r) { return a + r.avg; }, 0) / all.length : null;
    html += '<div class="stats" style="grid-template-columns:repeat(2,minmax(0,1fr))"><div class="card stat"><strong style="color:' + gradeColor(gAvg) + '">' + (gAvg == null ? '–' : fmt1(gAvg)) + '</strong><span>moyenne générale actuelle (/10)</span></div>' +
      '<div class="card stat"><strong>' + st.courses.reduce(function (a, c) { return a + (c.grades || []).length; }, 0) + '</strong><span>notes enregistrées</span></div></div>';
    if (all.length) html += '<section class="card" style="margin-bottom:16px"><h2>Moyenne par matière</h2><div style="position:relative;height:' + (60 + all.length * 44) + 'px;margin-top:10px"><canvas id="chart-grades" role="img" aria-label="Graphique des moyennes par matière"></canvas></div></section>';
    html += '<div class="grid grid-2">' + st.courses.slice().sort(function (a, b) { return a.name.localeCompare(b.name); }).map(function (c) {
      var r = courseGrades(c);
      var need = '';
      if (r.count && r.remaining > 0) {
        need = r.needed <= 0 ? '<div class="notice ok" style="margin-top:10px">🎉 Objectif de ' + fmt1(r.target) + ' déjà assuré, même avec 0 au reste.</div>'
          : r.needed > 10 ? '<div class="notice warn" style="margin-top:10px">Objectif de ' + fmt1(r.target) + ' hors d\'atteinte sur les ' + r.remaining + ' % restants (il faudrait ' + fmt1(r.needed) + '/10).</div>'
          : '<div class="notice info" style="margin-top:10px">Pour avoir <strong>' + fmt1(r.target) + '</strong>, il vous faut <strong>' + fmt1(r.needed) + '/10</strong> sur les ' + r.remaining + ' % restants.</div>';
      } else if (r.count && r.remaining === 0) {
        need = '<div class="notice" style="margin-top:10px">Toutes les épreuves sont notées (100 %).</div>';
      }
      if (r.weight > 100) need += '<div class="notice warn" style="margin-top:8px">Attention : la somme des poids dépasse 100 % (' + r.weight + ' %).</div>';
      return '<section class="card" style="border-top:3px solid ' + esc(c.color) + '"><div class="card-head"><h2>' + esc(c.name) + '</h2><span class="pct" style="color:' + gradeColor(r.avg) + '">' + (r.avg == null ? '–' : fmt1(r.avg) + ' /10') + '</span></div>' +
        ((c.grades || []).length ? '<table class="topic-table"><thead><tr><th>Épreuve</th><th>Note</th><th>Poids</th></tr></thead><tbody>' +
          c.grades.map(function (g) {
            return '<tr><td class="t-title" data-edit-grade="' + c.id + '|' + g.id + '">' + esc(g.label) + '</td><td style="white-space:nowrap;color:' + gradeColor(gradeOn10(g)) + '"><strong>' + esc(fmt1(g.score)) + '</strong>/' + esc(g.max) + '</td><td>' + esc(g.weight) + ' %</td></tr>';
          }).join('') + '</tbody></table>'
          : '<p style="color:var(--muted);font-size:.9rem">Aucune note pour l\'instant.</p>') + need +
        '<div class="actions" style="margin-top:12px"><button class="btn small primary" data-add-grade="' + c.id + '">+ Ajouter une note</button><button class="btn small" data-target-grade="' + c.id + '">Objectif : ' + fmt1(r.target) + '/10</button></div></section>';
    }).join('') + '</div>';
    return html;
  };

  /* ==========================================================
     2. RÉVISER : minuteur, plan de révision, fiches de formules
     ========================================================== */
  // Durées choisies par l'utilisateur (en minutes, par pas de 5), enregistrées dans les réglages.
  function workMin() { return Number(S.state.settings.timerWork) || 25; }
  function breakMin() { return Number(S.state.settings.timerBreak) || 5; }
  var timer = { mode: 'work', left: workMin() * 60, running: false, courseId: '', handle: null, sessions: 0 };
  function adjustTimer(kind, delta) {
    var st = S.state.settings;
    if (kind === 'work') st.timerWork = Math.min(180, Math.max(5, workMin() + delta));
    else st.timerBreak = Math.min(60, Math.max(5, breakMin() + delta));
    if (!timer.running) timer.left = (timer.mode === 'work' ? workMin() : breakMin()) * 60;
    S.save();
  }

  function fmtClock(s) { return pad(Math.floor(s / 60)) + ':' + pad(s % 60); }
  function beep() {
    try {
      var ctx = new (window.AudioContext || window.webkitAudioContext)();
      [0, 0.35, 0.7].forEach(function (t) {
        var o = ctx.createOscillator(), g = ctx.createGain();
        o.frequency.value = 880; o.connect(g); g.connect(ctx.destination);
        g.gain.setValueAtTime(0.2, ctx.currentTime + t); g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + t + 0.3);
        o.start(ctx.currentTime + t); o.stop(ctx.currentTime + t + 0.3);
      });
    } catch (e) { /* son indisponible */ }
  }
  function timerTick() {
    timer.left--;
    if (timer.left <= 0) {
      beep();
      if (timer.mode === 'work') {
        timer.sessions++;
        logStudy(workMin());
        timer.mode = 'break'; timer.left = breakMin() * 60;
        toast('Bravo ! ' + workMin() + ' min ajoutées à vos révisions. Pause de ' + breakMin() + ' min.');
      } else {
        timer.mode = 'work'; timer.left = workMin() * 60;
        toast('Pause terminée, on reprend !');
      }
      render();
      return;
    }
    var d = document.getElementById('timer-display');
    if (d) d.textContent = fmtClock(timer.left);
    document.title = (timer.mode === 'work' ? '⏱ ' : '☕ ') + fmtClock(timer.left) + ' · Mon Campus';
  }
  function logStudy(min) {
    var h = S.state.habits.find(function (x) { return x.date === today(); });
    if (!h) { h = { id: S.uid(), date: today() }; S.state.habits.push(h); }
    h.study = (Number(h.study) || 0) + min;
    S.state.studyLog.push({ date: today(), courseId: timer.courseId || '', min: min });
    S.save();
  }
  function timerControl(action) {
    if (action === 'start') {
      if (timer.running) return;
      timer.running = true; timer.handle = setInterval(timerTick, 1000);
    } else if (action === 'pause') {
      timer.running = false; clearInterval(timer.handle); document.title = 'Mon Campus';
    } else if (action === 'reset') {
      timer.running = false; clearInterval(timer.handle); timer.mode = 'work'; timer.left = workMin() * 60; document.title = 'Mon Campus';
    } else if (action === 'skip') {
      timer.mode = timer.mode === 'work' ? 'break' : 'work'; timer.left = (timer.mode === 'work' ? workMin() : breakMin()) * 60;
    }
    render();
  }

  // Répartit les thèmes non maîtrisés d'une matière entre aujourd'hui et la veille de l'examen.
  function revisionPlan(exam) {
    var c = course(exam.courseId);
    var topics = c ? (c.topics || []).filter(function (t) { return !t.lv[2]; }) : [];
    topics.sort(function (a, b) { return (a.lv[1] ? 1 : 0) - (b.lv[1] ? 1 : 0); }); // non révisés d'abord
    var nDays = daysBetween(today(), exam.date);
    if (nDays <= 0) return { days: [], topics: topics };
    var studyDays = Math.max(1, nDays - (nDays > 2 ? 1 : 0)); // garde la veille pour une révision générale
    var days = [];
    for (var i = 0; i < nDays; i++) days.push({ date: addDays(today(), i), topics: [] });
    topics.forEach(function (t, i) { days[Math.floor(i * studyDays / topics.length)].topics.push(t); });
    if (nDays > 2) days[nDays - 1].general = true;
    return { days: days, topics: topics, course: c };
  }

  views.reviser = function () {
    var st = S.state, t = today();
    var html = '<div class="page-head"><div><h1>Réviser</h1><p>Minuteur, plan de révision avant les examens et fiches de formules.</p></div></div>';

    // Minuteur
    var tc = course(timer.courseId);
    html += '<section class="card" style="text-align:center"><h2>⏱ Minuteur de révision</h2>' +
      '<p style="color:var(--muted);font-size:.9rem;margin-top:4px">Choisissez vos durées. Chaque séance terminée ajoute son temps à votre suivi.</p>' +
      '<div class="actions" style="justify-content:center;margin-top:12px;gap:18px">' +
      ['work', 'break'].map(function (k) {
        var v = k === 'work' ? workMin() : breakMin();
        return '<div style="display:flex;align-items:center;gap:8px"><span style="font-weight:600">' + (k === 'work' ? '📚 Révision' : '☕ Pause') + '</span>' +
          '<button class="btn small" data-timer-adj="' + k + '|-5" aria-label="Moins 5 minutes"' + (timer.running || v <= 5 ? ' disabled' : '') + '>−5</button>' +
          '<strong style="min-width:62px;font-size:1.1rem">' + v + ' min</strong>' +
          '<button class="btn small" data-timer-adj="' + k + '|5" aria-label="Plus 5 minutes"' + (timer.running ? ' disabled' : '') + '>+5</button></div>';
      }).join('') + '</div>' +
      (timer.running ? '<p style="color:var(--muted);font-size:.8rem;margin-top:6px">Mettez en pause pour changer les durées.</p>' : '') +
      '<div id="timer-display" style="font-size:4rem;font-weight:800;letter-spacing:.02em;margin:10px 0;color:' + (timer.mode === 'work' ? 'var(--text)' : 'var(--ok)') + '">' + fmtClock(timer.left) + '</div>' +
      '<p style="margin-bottom:12px"><span class="badge ' + (timer.mode === 'work' ? 'haute' : 'ok') + '">' + (timer.mode === 'work' ? 'Travail' : 'Pause') + '</span> ' + (timer.sessions ? '<span class="badge">' + timer.sessions + ' séance(s) aujourd\'hui</span>' : '') + (tc ? ' <span class="badge">' + esc(tc.name) + '</span>' : '') + '</p>' +
      '<div class="actions" style="justify-content:center">' +
      (timer.running ? '<button class="btn primary" data-action="timer-pause">⏸ Pause</button>' : '<button class="btn primary" data-action="timer-start">▶ Démarrer</button>') +
      '<button class="btn" data-action="timer-skip">' + (timer.mode === 'work' ? 'Passer à la pause' : 'Passer au travail') + '</button>' +
      '<button class="btn ghost" data-action="timer-reset">Réinitialiser</button></div>' +
      '<div style="max-width:320px;margin:12px auto 0"><select data-timer-course aria-label="Matière travaillée"><option value="">Matière travaillée (facultatif)</option>' +
      st.courses.map(function (c) { return '<option value="' + c.id + '"' + (timer.courseId === c.id ? ' selected' : '') + '>' + esc(c.name) + '</option>'; }).join('') + '</select></div></section>';

    // Plan de révision
    var exams = st.events.filter(function (e) { return e.type === 'examen' && e.date >= t; }).sort(function (a, b) { return a.date.localeCompare(b.date); });
    html += '<section class="card"><div class="card-head"><h2>📅 Plan de révision</h2><button class="btn small" data-action="new-exam">+ Ajouter un examen</button></div>';
    if (!exams.length) {
      html += emptyState('Aucun examen à venir', 'Ajoutez la date d\'un examen (avec sa matière) : l\'application répartira automatiquement vos thèmes non maîtrisés sur les jours restants.', '<button class="btn primary small" data-action="new-exam">+ Ajouter un examen</button>');
    } else {
      if (!ui.planExam || !exams.some(function (e) { return e.id === ui.planExam; })) ui.planExam = exams[0].id;
      var ex = exams.find(function (e) { return e.id === ui.planExam; });
      html += '<select data-plan-exam aria-label="Examen" style="max-width:420px">' + exams.map(function (e) {
        return '<option value="' + e.id + '"' + (e.id === ui.planExam ? ' selected' : '') + '>' + esc((courseName(e.courseId) || e.title) + ' — ' + fmtDate(e.date) + ' (J-' + daysBetween(t, e.date) + ')') + '</option>';
      }).join('') + '</select>';
      if (!ex.courseId) {
        html += '<div class="notice warn" style="margin-top:12px">Cet examen n\'est rattaché à aucune matière. <button class="btn small" data-edit-event="' + ex.id + '">Choisir la matière</button></div>';
      } else {
        var plan = revisionPlan(ex);
        if (!plan.topics.length) {
          html += '<div class="notice ok" style="margin-top:12px">Tous les thèmes de cette matière sont « Maîtrisés » 🎉 (ou aucun thème n\'est saisi dans <a href="#progression">Progrès</a>).</div>';
        } else if (!plan.days.length) {
          html += '<div class="notice" style="margin-top:12px">L\'examen est aujourd\'hui. Bon courage !</div>';
        } else {
          html += '<p style="color:var(--muted);font-size:.9rem;margin:10px 0">' + plan.topics.length + ' thème(s) à travailler sur ' + plan.days.length + ' jour(s). Cochez « Révisé » au fur et à mesure ; un thème « Maîtrisé » sort du plan.</p><ul class="list">' +
            plan.days.map(function (d) {
              return '<li><div style="min-width:92px;font-weight:600">' + esc(relDay(d.date)) + '<div style="font-weight:400;color:var(--muted);font-size:.8rem">' + esc(fmtDate(d.date)) + '</div></div><div class="main">' +
                (d.topics.length ? d.topics.map(function (tp) {
                  return '<label class="check" style="margin:2px 0"><input type="checkbox" data-topic-lv="' + ex.courseId + '|' + tp.id + '|1"' + (tp.lv[1] ? ' checked' : '') + '> <span' + (tp.lv[1] ? ' style="text-decoration:line-through;color:var(--muted)"' : '') + '>' + esc(tp.title) + '</span></label>';
                }).join('') : (d.general ? '<strong>Révision générale</strong> : refaire des exercices d\'examen, relire les fiches.' : '<span style="color:var(--muted)">Repos ou exercices libres</span>')) + '</div></li>';
            }).join('') + '</ul>';
        }
      }
    }
    html += '</section>';

    // Fiches de formules
    if (!ui.sheetCourse || !course(ui.sheetCourse)) ui.sheetCourse = (st.courses[0] || {}).id || '';
    var sc = course(ui.sheetCourse);
    html += '<section class="card"><div class="card-head"><h2>📝 Fiches de formules</h2><span style="color:var(--muted);font-size:.85rem">Enregistrement automatique</span></div>';
    if (!sc) html += emptyState('Aucune matière', 'Ajoutez d\'abord vos cours.');
    else {
      html += '<select data-sheet-course aria-label="Matière" style="max-width:320px;margin-bottom:10px">' + st.courses.map(function (c) { return '<option value="' + c.id + '"' + (c.id === ui.sheetCourse ? ' selected' : '') + '>' + esc(c.name) + '</option>'; }).join('') + '</select>' +
        '<textarea data-sheet="' + sc.id + '" style="min-height:260px;font-family:ui-monospace,Consolas,monospace;font-size:.95rem" placeholder="Écrivez vos formules entre $ … $, par exemple :\n$v = \\frac{dx}{dt}$     $a = \\frac{dv}{dt}$\n$\\sum F = m \\cdot a$\n$E_c = \\frac{1}{2} m v^2$\n$W = F \\cdot d \\cos\\theta$">' + esc(sc.sheet || '') + '</textarea>' +
        '<p class="hint" style="font-size:.85rem;color:var(--muted);margin:8px 0 6px">Aperçu (formules affichées avec KaTeX). Écrivez une formule entre <code>$ … $</code>, ou entre <code>$$ … $$</code> pour la centrer. Exemples : <code>\\frac{a}{b}</code>, <code>x^2</code>, <code>\\sqrt{x}</code>, <code>\\int_0^1</code>, <code>\\alpha</code>.</p>' +
        '<div id="sheet-preview" class="notice math" style="white-space:pre-line;font-size:1.05rem;min-height:60px">' + (sc.sheet ? esc(sc.sheet) : '<span style="color:var(--muted)">L\'aperçu de votre fiche apparaîtra ici.</span>') + '</div>';
    }
    html += '</section>';
    html += cardsSection() + examChecklistSection();
    return html;
  };

  /* ==========================================================
     4. BILAN DE LA SEMAINE (7 derniers jours)
     ========================================================== */
  function weekSummary() {
    var st = S.state, end = today(), start = addDays(end, -6);
    var inRange = function (d) { return d && d >= start && d <= end; };
    var hs = st.habits.filter(function (h) { return inRange(h.date); });
    var sleeps = hs.filter(function (h) { return has(h.sleep); }).map(function (h) { return Number(h.sleep); });
    return {
      start: start, end: end,
      tasksDone: st.tasks.filter(function (t) { return t.status === 'termine' && inRange(t.doneAt); }).length,
      tasksLate: st.tasks.filter(function (t) { return t.status !== 'termine' && t.due && t.due < end; }).length,
      study: hs.reduce(function (a, h) { return a + (Number(h.study) || 0); }, 0),
      sport: hs.reduce(function (a, h) { return a + (Number(h.sport) || 0); }, 0),
      sportDays: hs.filter(function (h) { return Number(h.sport) > 0; }).length,
      sleep: sleeps.length ? sleeps.reduce(function (a, b) { return a + b; }, 0) / sleeps.length : null,
      daysLogged: hs.length,
      upcoming: st.events.filter(function (e) { return e.type === 'examen' && e.date > end && e.date <= addDays(end, 7); }).length +
        st.tasks.filter(function (t) { return t.status !== 'termine' && t.due > end && t.due <= addDays(end, 7); }).length
    };
  }
  function weekSummaryCard() {
    var w = weekSummary();
    var tips = [];
    if (w.sleep != null && w.sleep < 7) tips.push('Essayez de dormir un peu plus (objectif 7–8 h).');
    if (w.study < 300) tips.push('Visez au moins 5 h de révision par semaine (le minuteur aide !).');
    if (w.sportDays < 2) tips.push('2 séances de sport par semaine aident à mieux se concentrer.');
    if (w.tasksLate) tips.push(w.tasksLate + ' tâche(s) en retard à rattraper.');
    if (!tips.length) tips.push('Très bonne semaine, continuez comme ça ! 💪');
    var h = Math.floor(w.study / 60), m = w.study % 60;
    return '<section class="card"><div class="card-head"><h2>📊 Bilan de la semaine</h2><span style="color:var(--muted);font-size:.85rem">' + esc(fmtDate(w.start, { day: 'numeric', month: 'short' }) + ' → ' + fmtDate(w.end, { day: 'numeric', month: 'short' })) + '</span></div>' +
      '<div class="stats" style="margin-bottom:12px">' +
      '<div class="stat" style="padding:0"><strong>' + w.tasksDone + '</strong><span>tâches terminées</span></div>' +
      '<div class="stat" style="padding:0"><strong>' + h + ' h ' + pad(m) + '</strong><span>de révision</span></div>' +
      '<div class="stat" style="padding:0"><strong>' + (w.sleep == null ? '–' : w.sleep.toFixed(1) + ' h') + '</strong><span>sommeil moyen</span></div>' +
      '<div class="stat" style="padding:0"><strong>' + w.sport + ' min</strong><span>de sport (' + w.sportDays + ' j)</span></div></div>' +
      '<ul class="plain">' + tips.map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('') + '</ul>' +
      (w.upcoming ? '<p style="margin-top:8px;color:var(--muted);font-size:.9rem">À venir dans les 7 prochains jours : ' + w.upcoming + ' examen(s) ou remise(s).</p>' : '') + '</section>';
  }

  /* ==========================================================
     BANQUE : exercices, cours, liens et fichiers par matière
     ========================================================== */
  /* ---------- (la section Banque continue plus bas) ---------- */

  /* ==========================================================
     PRÉPA EXAM : programme de révision jour par jour
     ========================================================== */
  var PREP_KINDS = { study: '', exam: '📝 Examen', expose: '🎤 Exposé' };
  // Reconnaît une matière à partir d'un nom court (« Planos Acotados », « Empresas », « chimie »…)
  var PREP_KEYWORDS = [
    [/planos|acotad|diédric|diedric|expresi|dibujo|gráfica|grafica/i, 'Expresión Gráfica I'],
    [/física|fisica|physique/i, 'Física I'],
    [/ambiental|chimie|exposé|expose/i, 'Química Ambiental'],
    [/materiales|matériaux/i, 'Química de Materiales'],
    [/empresa|entreprise/i, 'Organización de Empresas'],
    [/matem|maths/i, 'Matemáticas I']
  ];
  function guessCourse(label) {
    var l = label.toLowerCase();
    var direct = S.state.courses.find(function (c) {
      return l.indexOf(c.name.toLowerCase()) >= 0 || (c.aliases || []).some(function (a) { return a && l.indexOf(String(a).toLowerCase()) >= 0; });
    });
    if (direct) return direct.id;
    for (var i = 0; i < PREP_KEYWORDS.length; i++) {
      if (PREP_KEYWORDS[i][0].test(label)) {
        var c = S.state.courses.find(function (x) { return x.name === PREP_KEYWORDS[i][1]; });
        if (c) return c.id;
      }
    }
    return '';
  }
  // « Planos Acotados + Física » → blocs de révision
  function parseBlocks(text, kind) {
    return (text || '').split(/\s*(?:\+|,|;|\bet\b)\s*/).map(function (s) { return s.trim(); }).filter(Boolean)
      .map(function (s) { return { label: s, courseId: guessCourse(s), kind: kind || 'study', done: false }; });
  }

  function editPrepDay(day) {
    day = day || { date: today(), blocks: [], note: '' };
    var exam = (day.blocks || []).filter(function (b) { return b.kind !== 'study'; });
    var study = (day.blocks || []).filter(function (b) { return b.kind === 'study'; });
    openForm({
      title: day.id ? 'Modifier le jour' : 'Ajouter un jour au programme',
      values: {
        date: day.date,
        study: study.map(function (b) { return b.label; }).join(' + '),
        exam: exam.map(function (b) { return b.label; }).join(' + '),
        examKind: exam.length ? exam[0].kind : 'exam',
        note: day.note || ''
      },
      fields: [
        { name: 'date', label: 'Jour', type: 'date', required: true },
        { name: 'exam', label: 'Épreuve ce jour-là (facultatif)', placeholder: 'ex. Examen Física' },
        { name: 'examKind', label: 'Type d\'épreuve', type: 'select', options: [{ value: 'exam', label: '📝 Examen' }, { value: 'expose', label: '🎤 Exposé' }] },
        { name: 'study', label: 'Matières à réviser', placeholder: 'ex. Planos Acotados + Física + Química Ambiental', hint: 'Séparez les matières par « + ». Chacune aura sa case à cocher.' },
        { name: 'note', label: 'Remarque', placeholder: 'ex. après-midi libre' }
      ],
      onSubmit: function (d) {
        var keepDone = {};
        (day.blocks || []).forEach(function (b) { keepDone[b.label.toLowerCase()] = b.done; });
        var blocks = parseBlocks(d.exam, d.examKind).concat(parseBlocks(d.study, 'study'));
        blocks.forEach(function (b) { b.done = !!keepDone[b.label.toLowerCase()]; });
        if (!blocks.length) { alert('Indiquez au moins une matière ou une épreuve.'); return false; }
        var data = { date: d.date, blocks: blocks, note: d.note };
        if (day.id) Object.assign(day, data); else { data.id = S.uid(); S.state.prep.push(data); }
        S.save(); toast('Programme enregistré.');
      },
      onDelete: day.id ? function () { S.state.prep = S.state.prep.filter(function (x) { return x.id !== day.id; }); S.save(); } : null
    });
  }

  function prepChip(b, dayId, i) {
    var c = course(b.courseId);
    var isEvent = b.kind !== 'study';
    return '<label class="prep-chip' + (isEvent ? ' prep-event' : '') + (b.done ? ' done' : '') + '" style="--c:' + esc(c ? c.color : 'var(--muted)') + '">' +
      '<input type="checkbox" data-prep="' + dayId + '|' + i + '"' + (b.done ? ' checked' : '') + '> ' +
      (isEvent ? '<strong>' + esc(PREP_KINDS[b.kind]) + '</strong> · ' : '') + esc(isEvent ? b.label.replace(/^(examen|exposé|expose)\s*/i, '') || (c ? c.name : b.label) : b.label) + '</label>';
  }

  views.prepa = function () {
    var st = S.state, t = today();
    var days = st.prep.slice().sort(function (a, b) { return a.date.localeCompare(b.date); });
    var html = '<div class="page-head"><div><h1>🎯 Prépa exam</h1><p>Votre programme de révision jour par jour. Cochez chaque matière quand elle est révisée.</p></div>' +
      '<div class="actions"><button class="btn primary" data-action="prep-add">+ Ajouter un jour</button></div></div>';
    if (!days.length) return html + emptyState('Aucun programme', 'Ajoutez vos jours de révision avant les examens : par exemple « Planos Acotados + Física ».', '<button class="btn primary" data-action="prep-add">+ Ajouter un jour</button>');

    var all = [], doneN = 0;
    days.forEach(function (d) { d.blocks.forEach(function (b) { all.push(b); if (b.done) doneN++; }); });
    var todayDay = days.find(function (d) { return d.date === t; });
    var upcomingExams = [];
    days.forEach(function (d) { d.blocks.forEach(function (b) { if (b.kind !== 'study' && d.date >= t) upcomingExams.push({ d: d, b: b }); }); });

    html += '<div class="stats" style="grid-template-columns:repeat(3,minmax(0,1fr))">' +
      '<div class="card stat"><strong>' + Math.round(all.length ? doneN / all.length * 100 : 0) + ' %</strong><span>du programme fait</span></div>' +
      '<div class="card stat"><strong>' + days.filter(function (d) { return d.date >= t; }).length + '</strong><span>jours restants</span></div>' +
      '<div class="card stat"><strong>' + (upcomingExams.length ? 'J-' + daysBetween(t, upcomingExams[0].d.date) : '–') + '</strong><span>' + (upcomingExams.length ? esc(courseName(upcomingExams[0].b.courseId) || upcomingExams[0].b.label) : 'aucune épreuve') + '</span></div></div>' +
      '<div class="progress" style="height:10px;margin-bottom:16px"><i style="width:' + (all.length ? doneN / all.length * 100 : 0) + '%"></i></div>';

    if (todayDay) {
      html += '<section class="card" style="border:2px solid var(--primary);margin-bottom:16px"><div class="card-head"><h2>Aujourd\'hui</h2><button class="btn small" data-edit-prep="' + todayDay.id + '">Modifier</button></div>' +
        '<div class="prep-chips">' + todayDay.blocks.map(function (b, i) { return prepChip(b, todayDay.id, i); }).join('') + '</div>' +
        (todayDay.note ? '<p style="color:var(--muted);margin-top:8px">' + esc(todayDay.note) + '</p>' : '') + '</section>';
    }

    html += '<div class="card"><ul class="list">' + days.map(function (d) {
      var past = d.date < t, isToday = d.date === t;
      var dn = d.blocks.filter(function (b) { return b.done; }).length;
      return '<li style="' + (past ? 'opacity:.55;' : '') + (isToday ? 'background:var(--primary-soft);border-radius:10px;padding-left:8px;' : '') + '">' +
        '<div style="min-width:86px"><div style="font-weight:700;text-transform:capitalize">' + esc(parseYmd(d.date).toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric' })) + '</div>' +
        '<div style="font-size:.8rem;color:var(--muted)">' + (isToday ? 'Aujourd\'hui' : esc(parseYmd(d.date).toLocaleDateString('fr-FR', { month: 'short' }))) + ' · ' + dn + '/' + d.blocks.length + '</div></div>' +
        '<div class="main"><div class="prep-chips">' + d.blocks.map(function (b, i) { return prepChip(b, d.id, i); }).join('') + '</div>' +
        (d.note ? '<div class="desc">' + esc(d.note) + '</div>' : '') + '</div>' +
        '<button class="icon-btn" data-edit-prep="' + d.id + '" aria-label="Modifier ce jour" title="Modifier">✎</button></li>';
    }).join('') + '</ul></div>';
    return html;
  };

  var BANK_TYPES = {
    exercice: { label: 'Exercice', icon: '✏️' },
    cours: { label: 'Cours / résumé', icon: '📘' },
    lien: { label: 'Lien', icon: '🔗' },
    fichier: { label: 'Fichier', icon: '📎' }
  };
  var BANK_STATUS = { a_faire: 'À faire', rate: 'À refaire', reussi: 'Réussi' };
  var BANK_ACCEPT = '.pdf,.png,.jpg,.jpeg,.webp,.gif,.txt,.doc,.docx,.xlsx,.pptx,.zip';

  function topicName(c, id) { var t = c && (c.topics || []).find(function (x) { return x.id === id; }); return t ? t.title : ''; }
  function bankFor(courseId) { return S.state.bank.filter(function (b) { return b.courseId === courseId; }); }

  function uploadBankFile(file) {
    if (!window.Studium.runtime.served) return Promise.reject(new Error('Les fichiers ne peuvent être ajoutés que via http://localhost:8080 (serveur lancé).'));
    if (file.size > 25 * 1024 * 1024) return Promise.reject(new Error('Fichier trop lourd (25 Mo maximum).'));
    return fetch('/api/bank-file?name=' + encodeURIComponent(file.name), { method: 'POST', headers: { 'X-MonCampus': '1' }, body: file })
      .then(function (r) { return r.json(); })
      .then(function (j) {
        if (!j.ok) throw new Error(j.error === 'type' ? 'Type de fichier non accepté (PDF, images, Word, Excel, PowerPoint, texte, zip).' : 'Envoi du fichier impossible.');
        return j.file;
      });
  }
  function deleteBankFile(name) {
    if (!name || !window.Studium.runtime.served) return;
    fetch('/api/bank-file/' + encodeURIComponent(name), { method: 'DELETE', headers: { 'X-MonCampus': '1' } }).catch(function () { /* ignore */ });
  }

  function editBankItem(item, courseId) {
    var c = course(item ? item.courseId : courseId);
    item = item || { courseId: c.id, type: 'exercice', status: 'a_faire' };
    openForm({
      title: (item.id ? 'Modifier' : 'Ajouter à la banque') + ' — ' + c.name,
      values: Object.assign({}, item, { file: item.fileName || '' }),
      fields: [
        { row: [
          { name: 'type', label: 'Type', type: 'select', options: Object.keys(BANK_TYPES).map(function (k) { return { value: k, label: BANK_TYPES[k].icon + ' ' + BANK_TYPES[k].label }; }) },
          { name: 'topicId', label: 'Thème', type: 'select', options: [{ value: '', label: '— Aucun —' }].concat((c.topics || []).map(function (t) { return { value: t.id, label: t.title }; })) }
        ] },
        { name: 'title', label: 'Titre', required: true, placeholder: 'ex. Ejercicio 3 tema 2, Résumé cinématique, Vidéo YouTube…' },
        { name: 'content', label: 'Énoncé, résumé ou notes', type: 'textarea', hint: 'Formules possibles entre $ … $ (ex. $\\frac{1}{2}mv^2$).' },
        { name: 'link', label: 'Lien', type: 'url', placeholder: 'https://…', hint: 'Facultatif : page web, vidéo, document Studium…' },
        { name: 'file', label: 'Fichier (PDF, photo, Word…)', type: 'file', accept: BANK_ACCEPT, hint: 'Facultatif, 25 Mo maximum. Le fichier est rangé sur votre PC.' },
        { name: 'status', label: 'État (pour les exercices)', type: 'select', options: Object.keys(BANK_STATUS).map(function (k) { return { value: k, label: BANK_STATUS[k] }; }) }
      ],
      onSubmit: function (d) {
        var newFile = d.file; delete d.file;
        var finish = function (fileName, fileOrig) {
          if (fileName) { if (item.file) deleteBankFile(item.file); d.file = fileName; d.fileName = fileOrig; }
          if (item.id) Object.assign(item, d);
          else { d.id = S.uid(); d.courseId = c.id; d.createdAt = today(); S.state.bank.push(d); }
          S.save();
          modal.close(); modalCtx = null;
          toast(item.id ? 'Élément modifié.' : 'Ajouté à la banque de ' + c.name + '.');
        };
        if (newFile) {
          var btn = document.getElementById('modal-submit'); btn.disabled = true; btn.textContent = 'Envoi du fichier…';
          uploadBankFile(newFile).then(function (f) { btn.disabled = false; finish(f, newFile.name); })
            .catch(function (err) { btn.disabled = false; btn.textContent = 'Enregistrer'; alert(err.message); });
        } else finish(null);
        return false; // la fenêtre se ferme une fois l'enregistrement terminé
      },
      onDelete: item.id ? function () {
        deleteBankFile(item.file);
        S.state.bank = S.state.bank.filter(function (x) { return x.id !== item.id; });
        S.save(); toast('Élément supprimé.');
      } : null,
      deleteConfirm: 'Supprimer cet élément de la banque ? Le fichier joint sera aussi supprimé.'
    });
  }

  function bankItemHtml(b, c, showCourse) {
    var T = BANK_TYPES[b.type] || BANK_TYPES.cours;
    var isEx = b.type === 'exercice';
    return '<li><span style="font-size:1.3rem;line-height:1.2" aria-hidden="true">' + T.icon + '</span>' +
      '<div class="main"><div class="clickable" data-edit-bank="' + b.id + '" role="button" tabindex="0"><div class="title math">' + esc(b.title) + '</div>' +
      '<div class="meta"><span class="badge">' + esc(T.label) + '</span>' +
      (showCourse ? courseTag(b.courseId) : '') +
      (b.topicId && topicName(c, b.topicId) ? '<span class="badge ics">' + esc(topicName(c, b.topicId)) + '</span>' : '') +
      (isEx ? '<span class="badge ' + (b.status === 'reussi' ? 'ok' : b.status === 'rate' ? 'late' : '') + '">' + esc(BANK_STATUS[b.status] || 'À faire') + '</span>' : '') +
      (b.createdAt ? '<span>' + esc(fmtDate(b.createdAt, { day: 'numeric', month: 'short' })) + '</span>' : '') + '</div>' +
      (b.content ? '<div class="desc math">' + esc(b.content.length > 500 ? b.content.slice(0, 500) + '…' : b.content) + '</div>' : '') + '</div>' +
      '<div class="actions" style="margin-top:8px">' +
      (safeUrl(b.link) ? '<a class="btn small" href="' + esc(b.link) + '" target="_blank" rel="noopener noreferrer">🔗 Ouvrir le lien</a>' : '') +
      (b.file ? '<a class="btn small" href="files/' + esc(b.file) + '" target="_blank" rel="noopener">📎 ' + esc(b.fileName || 'Fichier') + '</a>' : '') +
      (isEx ? '<button class="btn small" data-bank-status="' + b.id + '|reussi">✓ Réussi</button><button class="btn small" data-bank-status="' + b.id + '|rate">✗ À refaire</button>' : '') +
      '</div></div></li>';
  }

  views.banque = function () {
    var st = S.state;
    if (ui.bankCourse && !course(ui.bankCourse)) ui.bankCourse = '';
    if (!ui.bankCourse) {
      var html = '<div class="page-head"><div><h1>Banque</h1><p>Chaque matière a sa banque : exercices, cours trouvés, liens et fichiers.</p></div></div>';
      if (!st.courses.length) return html + emptyState('Aucune matière', 'Ajoutez d\'abord vos cours.', '<a class="btn primary" href="#cours">Mes cours</a>');
      return html + '<div class="grid grid-auto">' + st.courses.slice().sort(function (a, b) { return a.name.localeCompare(b.name); }).map(function (c) {
        var items = bankFor(c.id);
        var n = function (t) { return items.filter(function (b) { return b.type === t; }).length; };
        var redo = items.filter(function (b) { return b.type === 'exercice' && b.status === 'rate'; }).length;
        return '<article class="card course-card clickable" style="--c:' + esc(c.color) + '" data-bank-open="' + c.id + '" role="button" tabindex="0">' +
          '<h3>' + esc(c.name) + '</h3><div class="meta">' + items.length + ' élément(s)</div>' +
          '<div class="meta">✏️ ' + n('exercice') + ' exercices · 📘 ' + n('cours') + ' cours · 🔗 ' + n('lien') + ' liens · 📎 ' + n('fichier') + ' fichiers</div>' +
          (redo ? '<div><span class="badge late">' + redo + ' exercice(s) à refaire</span></div>' : '') +
          '<div class="actions"><span class="btn small primary">Ouvrir la banque →</span></div></article>';
      }).join('') + '</div>';
    }

    var c = course(ui.bankCourse), f = ui.bankF || (ui.bankF = { q: '', type: '', topic: '', status: '' });
    var all = bankFor(c.id);
    var list = all.filter(function (b) {
      return (!f.type || b.type === f.type) && (!f.topic || b.topicId === f.topic) &&
        (!f.status || (b.type === 'exercice' && b.status === f.status)) &&
        match(f.q, [b.title, b.content, b.fileName, topicName(c, b.topicId)]);
    }).sort(function (a, b) { return (b.createdAt || '').localeCompare(a.createdAt || ''); });
    var html2 = '<div class="page-head"><div><button class="btn small ghost" data-action="bank-back" style="margin-bottom:8px">← Toutes les matières</button>' +
      '<h1><span class="dot" style="width:14px;height:14px;background:' + esc(c.color) + '"></span> Banque — ' + esc(c.name) + '</h1><p>' + all.length + ' élément(s). Cliquez sur un élément pour le modifier.</p></div>' +
      '<div class="actions"><button class="btn primary" data-action="bank-add">+ Ajouter</button></div></div>';
    if (!all.length) return html2 + emptyState('Banque vide', 'Ajoutez un exercice, un cours trouvé, un lien (vidéo, site) ou un fichier (PDF, photo de feuille d\'exercices).', '<button class="btn primary" data-action="bank-add">+ Ajouter</button>');
    html2 += '<div class="filters"><input type="search" data-bank-q value="' + esc(f.q) + '" placeholder="Rechercher dans la banque…" aria-label="Rechercher dans la banque">' +
      '<select data-bank-f="type" aria-label="Type"><option value="">Tous les types</option>' + Object.keys(BANK_TYPES).map(function (k) { return '<option value="' + k + '"' + (f.type === k ? ' selected' : '') + '>' + BANK_TYPES[k].icon + ' ' + BANK_TYPES[k].label + '</option>'; }).join('') + '</select>' +
      '<select data-bank-f="topic" aria-label="Thème"><option value="">Tous les thèmes</option>' + (c.topics || []).map(function (t) { return '<option value="' + t.id + '"' + (f.topic === t.id ? ' selected' : '') + '>' + esc(t.title) + '</option>'; }).join('') + '</select>' +
      '<select data-bank-f="status" aria-label="État des exercices"><option value="">Tous les états</option>' + Object.keys(BANK_STATUS).map(function (k) { return '<option value="' + k + '"' + (f.status === k ? ' selected' : '') + '>' + BANK_STATUS[k] + '</option>'; }).join('') + '</select></div>';
    return html2 + (list.length ? '<div class="card"><ul class="list">' + list.map(function (b) { return bankItemHtml(b, c, false); }).join('') + '</ul></div>' : emptyState('Aucun résultat', 'Modifiez vos filtres.'));
  };

  /* ==========================================================
     CARTES DE RÉVISION (répétition espacée, boîtes de Leitner)
     ========================================================== */
  var BOX_DAYS = [1, 2, 4, 8, 16];
  function cardsFor(courseId) { return S.state.cards.filter(function (c) { return !courseId || c.courseId === courseId; }); }
  function dueCards(courseId) { return cardsFor(courseId).filter(function (c) { return !c.due || c.due <= today(); }); }

  function editCard(card) {
    card = card || { courseId: ui.cardCourse || (S.state.courses[0] || {}).id || '' };
    openForm({
      title: card.id ? 'Modifier la carte' : 'Nouvelle carte de révision',
      values: card,
      fields: [
        { name: 'courseId', label: 'Matière', type: 'select', options: courseOptions(true) },
        { name: 'front', label: 'Question (recto)', type: 'textarea', required: true, placeholder: 'ex. Deuxième loi de Newton ?' },
        { name: 'back', label: 'Réponse (verso)', type: 'textarea', required: true, placeholder: 'ex. $\\sum F = m \\cdot a$', hint: 'Formules : écrivez-les entre $ … $ (ex. $\\frac{1}{2}mv^2$), elles s\'afficheront joliment.' }
      ],
      onSubmit: function (d) {
        if (card.id) Object.assign(card, d);
        else { d.id = S.uid(); d.box = 1; d.due = today(); S.state.cards.push(d); }
        S.save(); toast(card.id ? 'Carte modifiée.' : 'Carte ajoutée.');
      },
      onDelete: card.id ? function () { S.state.cards = S.state.cards.filter(function (x) { return x.id !== card.id; }); S.save(); } : null
    });
  }

  function answerCard(knew) {
    var st = ui.cardStudy;
    var card = S.state.cards.find(function (c) { return c.id === st.queue[st.idx]; });
    if (card) {
      card.box = knew ? Math.min(5, (card.box || 1) + 1) : 1;
      card.due = knew ? addDays(today(), BOX_DAYS[card.box - 1]) : today();
      if (!knew) st.queue.push(card.id); // revient en fin de séance
    }
    st.idx++; st.show = false;
    st.done += knew ? 1 : 0;
    if (st.idx >= st.queue.length) { ui.cardStudy = null; toast('Séance terminée : ' + st.done + ' carte(s) sue(s).'); }
    S.save();
  }

  function cardsSection() {
    var st = S.state;
    var html = '<section class="card"><div class="card-head"><h2>🃏 Cartes de révision</h2><button class="btn small" data-action="new-card">+ Carte</button></div>';
    var cs = ui.cardStudy;
    if (cs) {
      var card = st.cards.find(function (c) { return c.id === cs.queue[cs.idx]; });
      if (!card) { ui.cardStudy = null; return cardsSection(); }
      return html + '<p style="color:var(--muted);font-size:.85rem">Carte ' + (cs.idx + 1) + ' / ' + cs.queue.length + ' · ' + esc(courseName(card.courseId) || 'Sans matière') + '</p>' +
        '<div class="notice math" style="margin:10px 0;font-size:1.15rem;text-align:center;padding:26px 16px;white-space:pre-line">' + esc(card.front) + '</div>' +
        (cs.show ? '<div class="notice ok math" style="margin-bottom:12px;font-size:1.1rem;text-align:center;padding:20px 16px;white-space:pre-line">' + esc(card.back) + '</div>' +
          '<div class="actions" style="justify-content:center"><button class="btn danger" data-action="card-no">✗ Je ne savais pas</button><button class="btn primary" data-action="card-yes">✓ Je savais</button></div>'
          : '<div class="actions" style="justify-content:center"><button class="btn primary" data-action="card-show">Voir la réponse</button></div>') +
        '<div class="actions" style="justify-content:center;margin-top:10px"><button class="btn ghost small" data-action="card-stop">Arrêter</button></div></section>';
    }
    html += '<p style="color:var(--muted);font-size:.9rem;margin-bottom:10px">Les cartes que vous savez reviennent de plus en plus tard (1, 2, 4, 8, 16 jours) ; celles que vous ratez reviennent le jour même.</p>' +
      '<div class="filters"><select data-card-course aria-label="Matière"><option value="">Toutes les matières</option>' +
      st.courses.map(function (c) { return '<option value="' + c.id + '"' + (ui.cardCourse === c.id ? ' selected' : '') + '>' + esc(c.name) + ' (' + cardsFor(c.id).length + ')</option>'; }).join('') + '</select>';
    var due = dueCards(ui.cardCourse);
    html += '<button class="btn primary" data-action="card-start"' + (due.length ? '' : ' disabled') + '>Réviser (' + due.length + ' à revoir)</button></div>';
    var list = cardsFor(ui.cardCourse);
    html += list.length ? '<ul class="list">' + list.map(function (c) {
      return '<li><div class="main clickable" data-edit-card="' + c.id + '" role="button" tabindex="0"><div class="title math">' + esc(c.front.slice(0, 120)) + '</div><div class="meta">' +
        '<span class="badge">Boîte ' + (c.box || 1) + '/5</span><span>' + esc(c.due && c.due > today() ? 'À revoir ' + relDay(c.due).toLowerCase() : 'À revoir maintenant') + '</span>' + courseTag(c.courseId) + '</div></div></li>';
    }).join('') + '</ul>' : emptyState('Aucune carte', 'Créez des cartes question/réponse : formules, définitions, unités…', '<button class="btn small primary" data-action="new-card">+ Carte</button>');
    return html + '</section>';
  }

  /* ==========================================================
     CHECKLIST DU JOUR D'EXAMEN
     ========================================================== */
  var DEFAULT_CHECK = ['DNI / carnet universitaire', 'Vérifier la salle et l\'heure', 'Calculatrice autorisée (piles OK)', 'Stylos, crayon, gomme', 'Règle, équerre, compas (si dessin)', 'Bouteille d\'eau', 'Dormir 7–8 h la veille', 'Arriver 15 min en avance'];
  function examChecklistSection() {
    var exams = S.state.events.filter(function (e) { return e.type === 'examen' && e.date >= today(); }).sort(function (a, b) { return a.date.localeCompare(b.date); });
    var html = '<section class="card"><div class="card-head"><h2>🎒 Checklist du jour d\'examen</h2></div>';
    if (!exams.length) return html + emptyState('Aucun examen à venir', 'Ajoutez un examen pour préparer sa checklist.', '<button class="btn small primary" data-action="new-exam">+ Ajouter un examen</button>') + '</section>';
    if (!ui.checkExam || !exams.some(function (e) { return e.id === ui.checkExam; })) ui.checkExam = exams[0].id;
    var ex = exams.find(function (e) { return e.id === ui.checkExam; });
    var list = ex.checklist || DEFAULT_CHECK.map(function (t) { return { text: t, done: false }; });
    var done = list.filter(function (x) { return x.done; }).length;
    html += '<select data-check-exam aria-label="Examen" style="max-width:420px;margin-bottom:10px">' + exams.map(function (e) {
      return '<option value="' + e.id + '"' + (e.id === ui.checkExam ? ' selected' : '') + '>' + esc((courseName(e.courseId) || e.title) + ' — ' + fmtDate(e.date)) + '</option>';
    }).join('') + '</select>' +
      '<p style="color:var(--muted);font-size:.9rem">' + esc(fmtDate(ex.date, { weekday: 'long', day: 'numeric', month: 'long' })) + (ex.start ? ' à ' + esc(ex.start) : '') + (ex.location ? ' · ' + esc(ex.location) : ' · salle non renseignée') + ' — ' + done + '/' + list.length + ' prêt(s)</p>' +
      '<div class="progress" style="margin:8px 0 10px"><i style="width:' + (list.length ? done / list.length * 100 : 0) + '%"></i></div><ul class="list">' +
      list.map(function (it, i) {
        return '<li class="' + (it.done ? 'done' : '') + '"><input type="checkbox" data-check="' + ex.id + '|' + i + '"' + (it.done ? ' checked' : '') + ' aria-label="' + esc(it.text) + '"><div class="main"><div class="title" style="font-weight:500">' + esc(it.text) + '</div></div><button class="icon-btn" data-check-del="' + ex.id + '|' + i + '" aria-label="Retirer">✕</button></li>';
      }).join('') + '</ul>' +
      '<div class="topic-add"><input type="text" id="check-in" data-check-input="' + ex.id + '" placeholder="Ajouter un élément (ex. formulaire autorisé)" aria-label="Ajouter un élément"><button class="btn small primary" data-check-add="' + ex.id + '">Ajouter</button></div></section>';
    return html;
  }
  function examList(id) {
    var ex = S.state.events.find(function (e) { return e.id === id; });
    if (ex && !ex.checklist) ex.checklist = DEFAULT_CHECK.map(function (t) { return { text: t, done: false }; });
    return ex;
  }

  /* ==========================================================
     STATISTIQUES DE RÉVISION (minuteur, 30 derniers jours)
     ========================================================== */
  function statsCard() {
    var from = addDays(today(), -29), by = {}, total = 0;
    S.state.studyLog.forEach(function (l) { if (l.date >= from) { by[l.courseId || ''] = (by[l.courseId || ''] || 0) + l.min; total += l.min; } });
    var rows = Object.keys(by).map(function (k) { return { id: k, min: by[k] }; }).sort(function (a, b) { return b.min - a.min; });
    var max = rows.length ? rows[0].min : 1;
    var html = '<section class="card" style="margin-bottom:16px"><div class="card-head"><h2>📈 Révisions par matière (30 jours)</h2><span class="badge">' + Math.floor(total / 60) + ' h ' + pad(total % 60) + '</span></div>';
    if (!rows.length) return html + emptyState('Pas encore de données', 'Utilisez le minuteur (page Réviser) en choisissant la matière travaillée.', '<a class="btn small primary" href="#reviser">Ouvrir le minuteur</a>') + '</section>';
    return html + rows.map(function (r) {
      var c = course(r.id);
      return '<div style="margin:10px 0"><div style="display:flex;justify-content:space-between;font-size:.9rem"><span>' + esc(c ? c.name : 'Sans matière') + '</span><strong>' + Math.floor(r.min / 60) + ' h ' + pad(r.min % 60) + '</strong></div>' +
        '<div class="progress" style="height:12px"><i style="width:' + (r.min / max * 100) + '%;background:' + esc(c ? c.color : 'var(--muted)') + '"></i></div></div>';
    }).join('') + '</section>';
  }

  /* ==========================================================
     NOTES DE SÉANCE
     ========================================================== */
  function editSeance(s) {
    s = s || { courseId: ui.seanceCourse || '', date: today() };
    openForm({
      title: s.id ? 'Modifier la séance' : 'Nouvelle note de séance',
      values: s,
      fields: [
        { row: [
          { name: 'courseId', label: 'Matière', type: 'select', required: true, options: [{ value: '', label: '— Choisir —' }].concat(courseOptions(false)) },
          { name: 'date', label: 'Date', type: 'date', required: true }
        ] },
        { name: 'content', label: 'Ce qui a été vu en cours', type: 'textarea', placeholder: 'Points clés, exemples, ce que le professeur a souligné…' },
        { name: 'questions', label: 'Questions à poser au professeur', type: 'textarea', placeholder: 'Une question par ligne' }
      ],
      onSubmit: function (d) {
        if (s.id) Object.assign(s, d); else { d.id = S.uid(); S.state.seances.push(d); }
        S.save(); toast('Séance enregistrée.');
      },
      onDelete: s.id ? function () { S.state.seances = S.state.seances.filter(function (x) { return x.id !== s.id; }); S.save(); } : null
    });
  }

  views.seances = function () {
    var st = S.state;
    var list = st.seances.filter(function (s) { return !ui.seanceCourse || s.courseId === ui.seanceCourse; })
      .filter(function (s) { return match(ui.seanceQ || '', [s.content, s.questions, courseName(s.courseId)]); })
      .sort(function (a, b) { return b.date.localeCompare(a.date); });
    var openQ = st.seances.reduce(function (a, s) { return a + (s.questions ? s.questions.split('\n').filter(function (x) { return x.trim(); }).length : 0); }, 0);
    var html = '<div class="page-head"><div><h1>Notes de séance</h1><p>Ce qui a été vu en classe et les questions à poser au professeur.</p></div><div class="actions"><button class="btn primary" data-action="new-seance">+ Nouvelle séance</button></div></div>';
    if (!st.seances.length) return html + emptyState('Aucune note de séance', 'Après un cours, notez en 2 minutes l\'essentiel et vos questions.', '<button class="btn primary" data-action="new-seance">+ Nouvelle séance</button>');
    html += '<div class="filters"><input type="search" data-seance-q value="' + esc(ui.seanceQ || '') + '" placeholder="Rechercher dans les notes…" aria-label="Rechercher dans les notes">' +
      '<select data-seance-course aria-label="Matière"><option value="">Toutes les matières</option>' + st.courses.map(function (c) { return '<option value="' + c.id + '"' + (ui.seanceCourse === c.id ? ' selected' : '') + '>' + esc(c.name) + '</option>'; }).join('') + '</select></div>';
    if (openQ) html += '<p style="color:var(--muted);font-size:.9rem;margin-bottom:10px">❓ ' + openQ + ' question(s) notée(s) au total.</p>';
    html += list.length ? '<div class="card"><ul class="list">' + list.map(function (s) {
      var qs = (s.questions || '').split('\n').filter(function (x) { return x.trim(); });
      return '<li><span class="dot" style="margin-top:7px;background:' + esc(courseColor(s.courseId) || 'var(--muted)') + '"></span><div class="main clickable" data-edit-seance="' + s.id + '" role="button" tabindex="0">' +
        '<div class="title">' + esc(courseName(s.courseId) || 'Sans matière') + ' — ' + esc(fmtDate(s.date, { weekday: 'long', day: 'numeric', month: 'long' })) + '</div>' +
        (s.content ? '<div class="desc">' + esc(s.content) + '</div>' : '') +
        (qs.length ? '<div class="notice warn" style="margin-top:8px;padding:8px 12px"><strong>❓ Questions :</strong><ul>' + qs.map(function (q) { return '<li>' + esc(q) + '</li>'; }).join('') + '</ul></div>' : '') +
        '</div></li>';
    }).join('') + '</ul></div>' : emptyState('Aucun résultat', 'Modifiez vos filtres.');
    return html;
  };

  /* ==========================================================
     BUDGET ÉTUDIANT
     ========================================================== */
  var CATEGORIES = ['Logement', 'Courses', 'Transport', 'Études', 'Loisirs', 'Santé', 'Autre'];
  var CAT_COLORS = { Logement: '#4d8dff', Courses: '#3ccf8e', Transport: '#f2b33d', 'Études': '#a78bfa', Loisirs: '#e0283e', 'Santé': '#2dd4bf', Autre: '#8f9dba' };
  function euro(n) { return (Number(n) || 0).toLocaleString('fr-FR', { style: 'currency', currency: 'EUR' }); }

  function editExpense(x) {
    x = x || { date: today(), category: 'Courses' };
    openForm({
      title: x.id ? 'Modifier la dépense' : 'Nouvelle dépense',
      values: x,
      fields: [
        { name: 'label', label: 'Libellé', required: true, placeholder: 'ex. Supermarché, abonnement bus…' },
        { row: [
          { name: 'amount', label: 'Montant (€)', type: 'number', required: true, min: 0, step: 0.01 },
          { name: 'date', label: 'Date', type: 'date', required: true }
        ] },
        { name: 'category', label: 'Catégorie', type: 'select', options: CATEGORIES.map(function (c) { return { value: c, label: c }; }) }
      ],
      onSubmit: function (d) {
        if (x.id) Object.assign(x, d); else { d.id = S.uid(); S.state.expenses.push(d); }
        S.save(); toast('Dépense enregistrée.');
      },
      onDelete: x.id ? function () { S.state.expenses = S.state.expenses.filter(function (e) { return e.id !== x.id; }); S.save(); } : null
    });
  }

  function editBudget() {
    openForm({
      title: 'Budget mensuel',
      values: { monthlyBudget: S.state.settings.monthlyBudget || '' },
      fields: [{ name: 'monthlyBudget', label: 'Budget par mois (€)', type: 'number', required: true, min: 0, step: 10 }],
      onSubmit: function (d) { S.state.settings.monthlyBudget = d.monthlyBudget; S.save(); }
    });
  }

  views.budget = function () {
    var st = S.state;
    if (!ui.budgetMonth) ui.budgetMonth = today().slice(0, 7);
    var mo = ui.budgetMonth;
    var list = st.expenses.filter(function (e) { return e.date && e.date.slice(0, 7) === mo; }).sort(function (a, b) { return b.date.localeCompare(a.date); });
    var total = list.reduce(function (a, e) { return a + Number(e.amount || 0); }, 0);
    var budget = Number(st.settings.monthlyBudget) || 0;
    var left = budget - total;
    var p = mo.split('-');
    var label = new Date(+p[0], +p[1] - 1, 1).toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' });
    var html = '<div class="page-head"><div><h1>Budget étudiant</h1><p>Vos dépenses du mois, par catégorie.</p></div><div class="actions"><button class="btn primary" data-action="new-expense">+ Dépense</button><button class="btn" data-action="edit-budget">Budget : ' + (budget ? euro(budget) : 'à définir') + '</button></div></div>';
    html += '<div class="cal-head"><div class="actions"><button class="btn small" data-budget-month="-1" aria-label="Mois précédent">‹</button><button class="btn small" data-budget-month="1" aria-label="Mois suivant">›</button></div><h2 style="text-transform:capitalize">' + esc(label) + '</h2><span></span></div>';
    html += '<div class="stats" style="grid-template-columns:repeat(3,minmax(0,1fr))"><div class="card stat"><strong>' + euro(total) + '</strong><span>dépensé</span></div>' +
      '<div class="card stat"><strong style="color:' + (!budget ? 'var(--muted)' : left < 0 ? 'var(--danger)' : 'var(--ok)') + '">' + (budget ? euro(left) : '–') + '</strong><span>' + (left < 0 ? 'de dépassement' : 'restant') + '</span></div>' +
      '<div class="card stat"><strong>' + list.length + '</strong><span>dépense(s)</span></div></div>';
    if (budget) html += '<div class="progress" style="height:12px;margin-bottom:16px"><i style="width:' + Math.min(100, total / budget * 100) + '%;background:' + (left < 0 ? 'var(--danger)' : total / budget > .8 ? 'var(--warn)' : 'var(--ok)') + '"></i></div>';
    if (!list.length) return html + emptyState('Aucune dépense ce mois-ci', 'Ajoutez vos dépenses (loyer, courses, transport…) pour suivre votre budget.', '<button class="btn primary" data-action="new-expense">+ Dépense</button>');
    var byCat = {};
    list.forEach(function (e) { byCat[e.category || 'Autre'] = (byCat[e.category || 'Autre'] || 0) + Number(e.amount || 0); });
    html += '<div class="grid grid-2"><section class="card"><h2>Par catégorie</h2><div style="position:relative;height:240px;margin:10px 0"><canvas id="chart-budget" role="img" aria-label="Répartition des dépenses par catégorie"></canvas></div>' + Object.keys(byCat).sort(function (a, b) { return byCat[b] - byCat[a]; }).map(function (k) {
      return '<div style="margin:10px 0"><div style="display:flex;justify-content:space-between;font-size:.9rem"><span>' + esc(k) + '</span><strong>' + euro(byCat[k]) + '</strong></div><div class="progress" style="height:10px"><i style="width:' + (byCat[k] / total * 100) + '%;background:' + (CAT_COLORS[k] || 'var(--muted)') + '"></i></div></div>';
    }).join('') + '</section>' +
      '<section class="card"><h2>Dépenses</h2><ul class="list" style="margin-top:10px">' + list.map(function (e) {
        return '<li><span class="dot" style="margin-top:7px;background:' + (CAT_COLORS[e.category] || 'var(--muted)') + '"></span><div class="main clickable" data-edit-expense="' + e.id + '" role="button" tabindex="0"><div class="title">' + esc(e.label) + '</div><div class="meta"><span>' + esc(fmtDate(e.date)) + '</span><span>' + esc(e.category || 'Autre') + '</span></div></div><strong>' + euro(e.amount) + '</strong></li>';
      }).join('') + '</ul></section></div>';
    return html;
  };

  /* ==========================================================
     RAPPELS (notifications du navigateur, quand l'application est ouverte)
     ========================================================== */
  function reminderItems() {
    var t = today(), tom = addDays(t, 1), out = [];
    S.state.tasks.forEach(function (x) {
      if (x.status !== 'termine' && (x.due === t || x.due === tom)) out.push({ key: 'task|' + x.id, title: (x.due === t ? 'Aujourd\'hui' : 'Demain') + ' : ' + x.title, body: courseName(x.courseId) || 'Tâche à rendre' });
    });
    S.state.events.forEach(function (e) {
      var n = daysBetween(t, e.date);
      if (e.type === 'examen' && n >= 0 && n <= 3) out.push({ key: 'exam|' + e.id, title: 'Examen ' + (n === 0 ? 'aujourd\'hui' : n === 1 ? 'demain' : 'dans ' + n + ' jours'), body: (courseName(e.courseId) || e.title) + (e.start ? ' à ' + e.start : '') });
    });
    return out;
  }
  function dailyCfg() {
    var c = S.state.settings.dailyNotifs || {};
    return {
      enabled: c.enabled !== false,
      goalHours: has(c.goalHours) ? Number(c.goalHours) : 3,
      morning: c.morning || '09:00', afternoon: c.afternoon || '18:00', evening: c.evening || '21:00'
    };
  }
  function editDaily() {
    var c = dailyCfg();
    openForm({
      title: 'Notifications quotidiennes',
      values: c,
      fields: [
        { name: 'enabled', label: 'Activer les notifications Windows', type: 'checkbox' },
        { name: 'goalHours', label: 'Objectif d\'étude par jour (heures)', type: 'number', required: true, min: 0.5, max: 12, step: 0.5 },
        { row: [
          { name: 'morning', label: 'Rappels du matin', type: 'time', required: true },
          { name: 'afternoon', label: 'Alerte objectif', type: 'time', required: true }
        ] },
        { name: 'evening', label: 'Bilan du soir', type: 'time', required: true, hint: 'L\'alerte doit être avant le bilan du soir.' }
      ],
      onSubmit: function (d) {
        if (d.afternoon >= d.evening) { alert('L\'alerte de l\'après-midi doit être avant le bilan du soir.'); return false; }
        S.state.settings.dailyNotifs = d; S.save(); toast('Réglages enregistrés.');
      }
    });
  }

  function checkReminders() {
    // Avec le serveur, ce sont les notifications Windows quotidiennes qui s'en chargent (pas de doublon).
    if (window.Studium.runtime.served && dailyCfg().enabled) return;
    if (!('Notification' in window) || Notification.permission !== 'granted') return;
    var sent = S.state.settings.notified || {};
    var t = today(), changed = false;
    Object.keys(sent).forEach(function (k) { if (sent[k] < addDays(t, -7)) { delete sent[k]; changed = true; } });
    reminderItems().forEach(function (r) {
      var k = r.key + '|' + t;
      if (sent[k]) return;
      try { new Notification('Mon Campus · ' + r.title, { body: r.body, icon: 'icon.svg', tag: k }); } catch (e) { /* ignore */ }
      sent[k] = t; changed = true;
    });
    S.state.settings.notified = sent;
    if (changed) S.saveSilent();
  }
  function remindersBanner() {
    var items = reminderItems();
    if (!items.length) return '';
    return '<div class="notice warn" style="margin-bottom:16px"><strong>🔔 Rappels</strong><ul>' + items.map(function (r) { return '<li><strong>' + esc(r.title) + '</strong> — ' + esc(r.body) + '</li>'; }).join('') + '</ul></div>';
  }

  /* ==========================================================
     SAUVEGARDE AUTOMATIQUE (via le serveur local, chaque semaine)
     ========================================================== */
  ui.backup = null;
  function apiCall(path, opts) {
    opts = opts || {};
    opts.headers = Object.assign({ 'X-MonCampus': '1' }, opts.headers || {});
    return fetch(path, opts).then(function (r) { return r.json(); });
  }
  function backupNow(manual) {
    if (!window.Studium.runtime.served) { if (manual) alert('La sauvegarde automatique fonctionne avec lancer.ps1 (http://localhost:8080). Utilisez sinon « Exporter une sauvegarde ».'); return Promise.resolve(); }
    return apiCall('/api/backup', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(S.state) }).then(function (r) {
      if (r.ok) { S.state.settings.lastAutoBackup = new Date().toISOString(); S.saveSilent(); if (manual) toast('Sauvegarde enregistrée : ' + r.file); }
      else if (manual) alert('Sauvegarde impossible.');
      return loadBackupInfo();
    }).catch(function () { if (manual) alert('Le serveur local ne répond pas.'); });
  }
  function loadBackupInfo() {
    if (!window.Studium.runtime.served) return Promise.resolve();
    return apiCall('/api/backup').then(function (r) { ui.backup = r; if (ui.view === 'parametres') render(); }).catch(function () { /* ignore */ });
  }
  function autoBackup() {
    var last = S.state.settings.lastAutoBackup;
    if (!last || (Date.now() - new Date(last).getTime()) > 7 * 86400000) backupNow(false); else loadBackupInfo();
  }

  /* ==========================================================
     Rendu et navigation
     ========================================================== */
  function renderSyncPill() {
    var pill = document.getElementById('sync-pill');
    var s = window.Studium.status(S.state.settings);
    pill.className = 'sync-pill ' + s.level;
    pill.textContent = s.text;
  }

  /* ---------- Menu simplifié : 6 pages, les autres sont des onglets ---------- */
  var TABS = {
    cours: [['cours', 'Mes cours'], ['taches', 'Tâches'], ['calendrier', 'Calendrier'], ['seances', 'Séances']],
    progression: [['progression', 'Thèmes'], ['notes', 'Notes'], ['suivi', 'Suivi'], ['budget', 'Budget']],
    parametres: [['studium', 'Studium'], ['parametres', 'Données et notifications']]
  };
  function groupOf(view) {
    for (var g in TABS) { if (TABS[g].some(function (t) { return t[0] === view; })) return g; }
    return view;
  }
  function tabsHtml(view) {
    var g = groupOf(view);
    if (!TABS[g]) return '';
    return '<nav class="tabs" aria-label="Sections">' + TABS[g].map(function (t) {
      return '<a href="#' + t[0] + '" class="tab' + (t[0] === view ? ' active' : '') + '"' + (t[0] === view ? ' aria-current="page"' : '') + '>' + esc(t[1]) + '</a>';
    }).join('') + '</nav>';
  }

  function render(keepFocus) {
    var active = document.activeElement;
    var focusKey = keepFocus && active && active.dataset ? active.dataset.filter : null;
    var caret = focusKey && active.selectionStart;
    var v = ui.query ? 'recherche' : ui.view;
    main.innerHTML = (ui.query ? '' : tabsHtml(v)) + views[v]();
    document.querySelectorAll('#nav a').forEach(function (a) {
      var on = !ui.query && a.dataset.view === groupOf(ui.view);
      a.classList.toggle('active', on);
      if (on) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
    });
    renderSyncPill();
    renderMath();
    renderCharts();
    if (focusKey) {
      var el = main.querySelector('[data-filter="' + focusKey + '"]');
      if (el) { el.focus(); if (caret != null && el.setSelectionRange) el.setSelectionRange(caret, caret); }
    }
  }

  function route() {
    var h = (location.hash || '#accueil').slice(1);
    ui.view = views[h] && h !== 'recherche' ? h : 'accueil';
    ui.query = '';
    document.getElementById('search').value = '';
    render();
    window.scrollTo(0, 0);
  }

  window.addEventListener('hashchange', function () { route(); main.focus({ preventScroll: true }); });
  S.onChange(function () { render(); });

  /* ---------- Recherche globale ---------- */
  var searchInput = document.getElementById('search');
  searchInput.addEventListener('input', function () { ui.query = searchInput.value.trim(); render(); });
  document.getElementById('search-form').addEventListener('submit', function (e) { e.preventDefault(); });

  /* ---------- Délégation d'événements ---------- */
  function byId(col, id) { return S.state[col].find(function (x) { return x.id === id; }); }

  /* ---------- KaTeX : formules entre $ … $ dans les éléments .math ---------- */
  var sheetTimer = null;
  var MATH_DELIMS = [
    { left: '$$', right: '$$', display: true },
    { left: '\\[', right: '\\]', display: true },
    { left: '$', right: '$', display: false },
    { left: '\\(', right: '\\)', display: false }
  ];
  function renderMath(root) {
    if (!window.renderMathInElement) return;
    (root || main).querySelectorAll('.math').forEach(function (el) {
      try { window.renderMathInElement(el, { delimiters: MATH_DELIMS, throwOnError: false }); } catch (err) { /* formule invalide : texte laissé tel quel */ }
    });
  }

  /* ---------- Chart.js : graphiques du suivi, des notes et du budget ---------- */
  var charts = [];
  function cssVar(n) { return getComputedStyle(document.documentElement).getPropertyValue(n).trim(); }
  function resolveColor(c) { var m = /^var\((--[\w-]+)\)$/.exec(c || ''); return m ? cssVar(m[1]) : c; }
  function renderCharts() {
    charts.forEach(function (c) { c.destroy(); });
    charts = [];
    if (!window.Chart) return;
    var Ch = window.Chart;
    Ch.defaults.color = cssVar('--muted');
    Ch.defaults.borderColor = cssVar('--border');
    Ch.defaults.font.family = cssVar('--font');
    Ch.defaults.animation = false;
    Ch.defaults.maintainAspectRatio = false;
    var st = S.state, el;

    // Suivi : 14 derniers jours (révisions en barres, sommeil en ligne, objectif en pointillés)
    if ((el = document.getElementById('chart-life'))) {
      var days = [];
      for (var i = 13; i >= 0; i--) days.push(addDays(today(), -i));
      var byDate = {};
      st.habits.forEach(function (h) { byDate[h.date] = h; });
      var goal = dailyCfg().goalHours;
      charts.push(new Ch(el, {
        data: {
          labels: days.map(function (d) { return parseYmd(d).toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric' }); }),
          datasets: [
            { type: 'bar', label: 'Révisions (h)', data: days.map(function (d) { var h = byDate[d]; return h && has(h.study) ? Math.round(Number(h.study) / 6) / 10 : 0; }), backgroundColor: cssVar('--primary'), borderRadius: 5 },
            { type: 'line', label: 'Sommeil (h)', data: days.map(function (d) { var h = byDate[d]; return h && has(h.sleep) ? Number(h.sleep) : null; }), borderColor: cssVar('--accent'), backgroundColor: cssVar('--accent'), tension: .3, spanGaps: true },
            { type: 'line', label: 'Téléphone (h)', data: days.map(function (d) { var h = byDate[d]; return h && has(h.phone) ? Number(h.phone) : null; }), borderColor: cssVar('--warn'), backgroundColor: cssVar('--warn'), tension: .3, spanGaps: true },
            { type: 'line', label: 'Productivité (/5)', yAxisID: 'y1', data: days.map(function (d) { var h = byDate[d]; return h && has(h.productivity) ? Number(h.productivity) : null; }), borderColor: cssVar('--demo'), backgroundColor: cssVar('--demo'), pointStyle: 'rectRot', pointRadius: 5, borderWidth: 2, tension: .3, spanGaps: true },
            { type: 'line', label: 'Objectif d\'étude (' + fmt1(goal) + ' h)', data: days.map(function () { return goal; }), borderColor: cssVar('--ok'), borderDash: [6, 6], pointRadius: 0, borderWidth: 2 }
          ]
        },
        options: {
          interaction: { mode: 'index', intersect: false },
          scales: {
            y: { beginAtZero: true, title: { display: true, text: 'heures' } },
            y1: { position: 'right', min: 0, max: 5, ticks: { stepSize: 1 }, grid: { drawOnChartArea: false }, title: { display: true, text: 'productivité' } }
          },
          plugins: { legend: { position: 'bottom' } }
        }
      }));
    }

    // Notes : moyenne par matière, ligne à 5
    if ((el = document.getElementById('chart-grades'))) {
      var rows = st.courses.map(function (c) { return { c: c, r: courseGrades(c) }; }).filter(function (x) { return x.r.avg != null; });
      charts.push(new Ch(el, {
        type: 'bar',
        data: {
          labels: rows.map(function (x) { return x.c.name; }),
          datasets: [{ label: 'Moyenne /10', data: rows.map(function (x) { return Math.round(x.r.avg * 100) / 100; }), backgroundColor: rows.map(function (x) { return resolveColor(gradeColor(x.r.avg)); }), borderRadius: 6 }]
        },
        options: {
          indexAxis: 'y',
          scales: { x: { min: 0, max: 10, ticks: { stepSize: 1 } } },
          plugins: { legend: { display: false }, tooltip: { callbacks: { label: function (ctx) { return ctx.parsed.x.toLocaleString('fr-FR') + ' / 10'; } } } }
        }
      }));
    }

    // Budget : répartition du mois par catégorie
    if ((el = document.getElementById('chart-budget'))) {
      var mo = ui.budgetMonth, cat = {};
      st.expenses.forEach(function (e) { if (e.date && e.date.slice(0, 7) === mo) cat[e.category || 'Autre'] = (cat[e.category || 'Autre'] || 0) + Number(e.amount || 0); });
      var keys = Object.keys(cat).sort(function (a, b) { return cat[b] - cat[a]; });
      charts.push(new Ch(el, {
        type: 'doughnut',
        data: { labels: keys, datasets: [{ data: keys.map(function (k) { return Math.round(cat[k] * 100) / 100; }), backgroundColor: keys.map(function (k) { return CAT_COLORS[k] || cssVar('--muted'); }), borderColor: cssVar('--surface'), borderWidth: 2 }] },
        options: { cutout: '62%', plugins: { legend: { position: 'bottom' }, tooltip: { callbacks: { label: function (ctx) { return ctx.label + ' : ' + euro(ctx.parsed); } } } } }
      }));
    }
  }

  // Ajout rapide dans la to-do list de l'accueil (tâche pour aujourd'hui)
  function addTodo() {
    var inp = document.getElementById('todo-in');
    var txt = inp ? inp.value.trim() : '';
    if (!txt) { toast('Écrivez ce que vous voulez faire.'); if (inp) inp.focus(); return; }
    S.state.tasks.push({ id: S.uid(), title: txt, courseId: '', due: today(), priority: 'moyenne', description: '', status: 'a_faire', source: 'manuel' });
    S.save();
    var again = document.getElementById('todo-in'); if (again) again.focus();
  }

  function addCheckItem(examId) {
    var inp = document.getElementById('check-in');
    var txt = inp ? inp.value.trim() : '';
    if (!txt) return toast('Écrivez l\'élément à ajouter.');
    examList(examId).checklist.push({ text: txt, done: false });
    S.save();
    var again = document.getElementById('check-in'); if (again) again.focus();
  }

  main.addEventListener('input', function (e) {
    if (e.target.dataset.bankQ !== undefined) {
      ui.bankF.q = e.target.value; render();
      var bq = main.querySelector('[data-bank-q]');
      if (bq) { bq.focus(); bq.setSelectionRange(bq.value.length, bq.value.length); }
      return;
    }
    if (e.target.dataset.seanceQ !== undefined) {
      ui.seanceQ = e.target.value; render();
      var sq = main.querySelector('[data-seance-q]');
      if (sq) { sq.focus(); sq.setSelectionRange(sq.value.length, sq.value.length); }
      return;
    }
    if (e.target.dataset.sheet) {
      var sc = course(e.target.dataset.sheet);
      if (sc) { sc.sheet = e.target.value; S.saveSilent(); }
      clearTimeout(sheetTimer);
      sheetTimer = setTimeout(function () {
        var pv = document.getElementById('sheet-preview');
        if (pv) { pv.textContent = e.target.value; renderMath(pv.parentNode); }
      }, 250);
      return;
    }
    var key = e.target.dataset.filter;
    if (!key) return;
    var p = key.split('.');
    ui.filters[p[0]][p[1]] = e.target.value;
    render(true);
  });

  main.addEventListener('change', function (e) {
    var el = e.target;
    if (el.dataset.toggleTask) {
      var t = byId('tasks', el.dataset.toggleTask);
      t.status = el.checked ? 'termine' : 'a_faire';
      t.doneAt = el.checked ? today() : '';
      S.save();
      toast(el.checked ? 'Tâche terminée ✓' : 'Tâche rouverte.');
    } else if (el.dataset.check) {
      var ckp = el.dataset.check.split('|'), ckex = examList(ckp[0]);
      ckex.checklist[+ckp[1]].done = el.checked; S.save();
    } else if (el.dataset.prep) {
      var pp = el.dataset.prep.split('|');
      var pd = S.state.prep.find(function (d) { return d.id === pp[0]; });
      if (pd && pd.blocks[+pp[1]]) { pd.blocks[+pp[1]].done = el.checked; S.save(); if (el.checked) toast('Bravo, une matière de plus ✓'); }
    } else if (el.dataset.bankF) {
      ui.bankF[el.dataset.bankF] = el.value; render();
    } else if (el.dataset.cardCourse !== undefined) {
      ui.cardCourse = el.value; render();
    } else if (el.dataset.checkExam !== undefined) {
      ui.checkExam = el.value; render();
    } else if (el.dataset.seanceCourse !== undefined) {
      ui.seanceCourse = el.value; render();
    } else if (el.dataset.timerCourse !== undefined) {
      timer.courseId = el.value; render();
    } else if (el.dataset.planExam !== undefined) {
      ui.planExam = el.value; render();
    } else if (el.dataset.sheetCourse !== undefined) {
      ui.sheetCourse = el.value; render();
    } else if (el.dataset.topicLv) {
      var p = el.dataset.topicLv.split('|');
      var tc = course(p[0]);
      var tp = tc && (tc.topics || []).find(function (x) { return x.id === p[1]; });
      if (tp) { tp.lv[+p[2]] = el.checked; S.save(); }
    } else if (el.dataset.toggleGoal) {
      byId('goals', el.dataset.toggleGoal).done = el.checked; S.save();
    } else if (el.dataset.action === 'toggle-sessions') {
      ui.calShowSessions = el.checked; render();
    } else if (el.dataset.action === 'toggle-life') {
      ui.calShowLife = el.checked; render();
    } else if (el.id === 'ics-input' && el.files[0]) {
      importIcsFile(el.files[0]);
    } else if (el.id === 'backup-input' && el.files[0]) {
      restoreBackup(el.files[0]);
    }
  });

  main.addEventListener('keydown', function (e) {
    if (e.key === 'Enter' && e.target.dataset && e.target.dataset.topicInput) { e.preventDefault(); return addTopic(e.target.dataset.topicInput); }
    if (e.key === 'Enter' && e.target.id === 'todo-in') { e.preventDefault(); return addTodo(); }
    if (e.key === 'Enter' && e.target.dataset && e.target.dataset.checkInput) { e.preventDefault(); return addCheckItem(e.target.dataset.checkInput); }
    if ((e.key === 'Enter' || e.key === ' ') && e.target.getAttribute('role') === 'button') { e.preventDefault(); e.target.click(); }
  });

  main.addEventListener('click', function (e) {
    var ep = e.target.closest('[data-edit-prep]');
    if (ep) return editPrepDay(S.state.prep.find(function (d) { return d.id === ep.dataset.editPrep; }));
    var dt = e.target.closest('[data-del-task]');
    if (dt) { S.remove('tasks', dt.dataset.delTask); toast('Supprimé.'); return; }
    var bk = e.target.closest('[data-bank-open],[data-edit-bank],[data-bank-status]');
    if (bk) {
      var bd = bk.dataset;
      if (bd.bankOpen) { ui.bankCourse = bd.bankOpen; ui.bankF = null; window.scrollTo(0, 0); return render(); }
      if (bd.editBank) return editBankItem(S.state.bank.find(function (b) { return b.id === bd.editBank; }));
      if (bd.bankStatus) {
        var bs = bd.bankStatus.split('|'), bi = S.state.bank.find(function (b) { return b.id === bs[0]; });
        if (bi) { bi.status = bs[1]; S.save(); toast(bs[1] === 'reussi' ? 'Exercice réussi ✓' : 'Exercice à refaire.'); }
        return;
      }
    }
    var x2 = e.target.closest('[data-edit-card],[data-edit-seance],[data-edit-expense],[data-budget-month],[data-check-del],[data-check-add],[data-goto-seances]');
    if (x2) {
      var dd = x2.dataset;
      if (dd.editCard) return editCard(S.state.cards.find(function (c) { return c.id === dd.editCard; }));
      if (dd.editSeance) return editSeance(S.state.seances.find(function (s) { return s.id === dd.editSeance; }));
      if (dd.editExpense) return editExpense(S.state.expenses.find(function (s) { return s.id === dd.editExpense; }));
      if (dd.budgetMonth) {
        var bp = ui.budgetMonth.split('-'), bd = new Date(+bp[0], +bp[1] - 1 + (+dd.budgetMonth), 1);
        ui.budgetMonth = bd.getFullYear() + '-' + pad(bd.getMonth() + 1); return render();
      }
      if (dd.checkDel) { var cdp = dd.checkDel.split('|'), cex = examList(cdp[0]); cex.checklist.splice(+cdp[1], 1); return S.save(); }
      if (dd.checkAdd) return addCheckItem(dd.checkAdd);
      if (dd.gotoSeances) { ui.seanceCourse = dd.gotoSeances; location.hash = '#seances'; return; }
    }
    var tAdj = e.target.closest('[data-timer-adj]');
    if (tAdj) { var ta = tAdj.dataset.timerAdj.split('|'); return adjustTimer(ta[0], +ta[1]); }
    var gAdd = e.target.closest('[data-add-grade]');
    if (gAdd) return editGrade(gAdd.dataset.addGrade);
    var gEd = e.target.closest('[data-edit-grade]');
    if (gEd) { var gp = gEd.dataset.editGrade.split('|'); var gc = course(gp[0]); return editGrade(gp[0], (gc.grades || []).find(function (x) { return x.id === gp[1]; })); }
    var gT = e.target.closest('[data-target-grade]');
    if (gT) return editTarget(gT.dataset.targetGrade);
    var tAdd = e.target.closest('[data-add-topic]');
    if (tAdd) return addTopic(tAdd.dataset.addTopic);
    var tEd = e.target.closest('[data-edit-topic]');
    if (tEd) { var tp2 = tEd.dataset.editTopic.split('|'); return editTopic(tp2[0], tp2[1]); }
    var el = e.target.closest('[data-action],[data-edit-task],[data-edit-ann],[data-edit-event],[data-edit-course],[data-edit-goal],[data-edit-habit],[data-read-ann],[data-cal],[data-day]');
    if (!el || el.matches('input[type="checkbox"]')) return;
    var d = el.dataset;
    if (d.editTask) return editTask(byId('tasks', d.editTask));
    if (d.editAnn) return editAnnouncement(byId('announcements', d.editAnn));
    if (d.editEvent) return editEvent(byId('events', d.editEvent));
    if (d.editCourse) return editCourse(byId('courses', d.editCourse));
    if (d.editGoal) return editGoal(byId('goals', d.editGoal));
    if (d.editHabit) return editHabit(byId('habits', d.editHabit));
    if (d.readAnn) { var a = byId('announcements', d.readAnn); a.read = !a.read; S.save(); return; }
    if (d.cal !== undefined) {
      var n = +d.cal;
      if (n === 0) { var now = new Date(); ui.calMonth = new Date(now.getFullYear(), now.getMonth(), 1); ui.calSelected = today(); }
      else if (ui.calMode === 'week') {
        ui.calSelected = addDays(ui.calSelected, 7 * n);
        var cs = parseYmd(ui.calSelected); ui.calMonth = new Date(cs.getFullYear(), cs.getMonth(), 1);
      }
      else ui.calMonth = new Date(ui.calMonth.getFullYear(), ui.calMonth.getMonth() + n, 1);
      return render();
    }
    if (d.day) { ui.calSelected = d.day; return render(); }
    switch (d.action) {
      case 'new-task': return editTask(null, d.course ? { courseId: d.course } : null);
      case 'new-course': return editCourse();
      case 'new-ann': return editAnnouncement();
      case 'new-event': return editEvent(null, ui.view === 'calendrier' ? { date: ui.calSelected } : null);
      case 'new-exam': return editEvent(null, { type: 'examen', title: 'Examen', date: today() });
      case 'new-habit': return editHabit();
      case 'day-habit': return editHabit(null, ui.calSelected);
      case 'timer-start': return timerControl('start');
      case 'timer-pause': return timerControl('pause');
      case 'timer-reset': return timerControl('reset');
      case 'timer-skip': return timerControl('skip');
      case 'cal-mode': ui.calMode = d.mode; return render();
      case 'cloud-in': return window.Cloud.signIn();
      case 'cloud-out':
        if (confirm('Se déconnecter ? Vos données restent sur cet appareil, mais ne se synchroniseront plus.')) window.Cloud.signOut();
        return;
      case 'cloud-now': window.Cloud.syncNow(); return toast('Synchronisation lancée.');
      case 'todo-add': return addTodo();
      case 'prep-add': return editPrepDay();
      case 'new-card': return editCard();
      case 'bank-back': ui.bankCourse = ''; return render();
      case 'bank-add': return editBankItem(null, ui.bankCourse);
      case 'card-start': {
        var q = dueCards(ui.cardCourse).map(function (c) { return c.id; });
        if (!q.length) return;
        ui.cardStudy = { queue: q, idx: 0, show: false, done: 0 }; return render();
      }
      case 'card-show': ui.cardStudy.show = true; return render();
      case 'card-yes': return answerCard(true);
      case 'card-no': return answerCard(false);
      case 'card-stop': ui.cardStudy = null; return render();
      case 'new-seance': return editSeance();
      case 'new-expense': return editExpense();
      case 'edit-budget': return editBudget();
      case 'backup-now': return backupNow(true);
      case 'edit-daily': return editDaily();
      case 'test-daily':
        return apiCall('/api/notify-test', { method: 'POST' }).then(function (r) {
          toast(r.ok ? 'Notification envoyée : regardez en bas à droite de l\'écran.' : 'Windows a refusé la notification (voir Paramètres > Notifications).');
        }).catch(function () { alert('Le serveur local ne répond pas.'); });
      case 'enable-reminders':
        return Notification.requestPermission().then(function (p) { render(); if (p === 'granted') { toast('Rappels activés.'); checkReminders(); } });
      case 'test-reminder':
        try { new Notification('Mon Campus · Test', { body: 'Les rappels fonctionnent.', icon: 'icon.svg' }); } catch (err) { alert('Notification impossible.'); }
        return;
      case 'new-goal': return editGoal();
      case 'load-demo': S.addDemo(); return toast('Données de démonstration ajoutées (marquées DÉMO).');
      case 'remove-demo': S.removeDemo(); return toast('Données de démonstration retirées.');
      case 'clear-search': searchInput.value = ''; ui.query = ''; return render();
      case 'refresh': return doRefresh(true);
      case 'save-cal-url': {
        var inp = document.getElementById('cal-url');
        var url = inp ? inp.value.trim() : '';
        if (!url) { toast('Collez d\'abord le lien copié depuis Studium.'); return; }
        el.disabled = true;
        return window.Studium.saveCalendarUrl(url).then(function (r) {
          if (!r.ok) { el.disabled = false; alert(r.reason); return; }
          if (inp) inp.value = '';
          toast('Lien enregistré. Synchronisation…');
          lastRefresh = 0;
          doRefresh(true);
        });
      }
      case 'remove-cal-url':
        if (!confirm('Déconnecter le calendrier Studium ? Le lien sera effacé de cet ordinateur. Les événements déjà importés restent.')) return;
        return window.Studium.removeCalendarUrl().then(function () { render(); toast('Calendrier Studium déconnecté.'); });
      case 'export': return exportBackup();
      case 'wipe':
        if (confirm('Supprimer définitivement TOUTES les données de l\'application sur cet appareil ?\n\nCette action est irréversible. Exportez une sauvegarde avant si besoin.')) { S.wipe(); toast('Toutes les données ont été supprimées.'); }
        return;
    }
  });

  /* ---------- Studium : import et actualisation ---------- */
  function importIcsFile(file) {
    if (file.size > 5 * 1024 * 1024) return toast('Fichier trop volumineux (5 Mo max).');
    var reader = new FileReader();
    reader.onload = function () {
      try {
        var r = window.Studium.importIcs(String(reader.result), file.name, S);
        toast('Import terminé : ' + r.added + ' ajouté(s), ' + r.updated + ' mis à jour.');
      } catch (err) {
        alert('Import impossible : ' + err.message);
      }
    };
    reader.onerror = function () { alert('Lecture du fichier impossible.'); };
    reader.readAsText(file);
  }

  var lastRefresh = 0;
  function doRefresh(manual) {
    // Anti-requêtes excessives : au plus une vérification par minute.
    if (Date.now() - lastRefresh < 60000 && manual) return toast('Déjà vérifié il y a moins d\'une minute.');
    lastRefresh = Date.now();
    renderSyncPill();
    window.Studium.refresh(manual, S).then(function (r) {
      if (r.ok) {
        if (manual) toast('Calendrier Studium à jour : ' + r.added + ' nouveau(x), ' + r.updated + ' mis à jour.');
      } else if (manual) {
        alert(r.reason);
      }
      render();
    });
  }

  /* ---------- Sauvegarde ---------- */
  function exportBackup() {
    var blob = new Blob([JSON.stringify(S.state, null, 2)], { type: 'application/json' });
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'mon-campus-sauvegarde-' + today() + '.json';
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 1000);
    toast('Sauvegarde téléchargée. Conservez-la en lieu sûr (elle contient vos données).');
  }
  function restoreBackup(file) {
    var reader = new FileReader();
    reader.onload = function () {
      try {
        var data = JSON.parse(String(reader.result));
        if (!data || data.version !== 1 || !Array.isArray(data.tasks)) throw new Error('format inconnu');
        if (!confirm('Remplacer toutes les données actuelles par cette sauvegarde ?')) return;
        S.replaceAll(data);
        toast('Sauvegarde restaurée.');
      } catch (e) { alert('Ce fichier n\'est pas une sauvegarde valide de Mon Campus.'); }
    };
    reader.readAsText(file);
  }

  /* ---------- Démarrage ---------- */
  route();

  // État de la synchro cloud : on rafraîchit la page Données quand il change.
  if (window.Cloud) window.Cloud.onChange(function () { if ((ui.view === 'parametres' || ui.view === 'accueil') && !modal.open) render(); });

  // Données partagées du PC : chargées au lancement, puis à chaque retour sur la fenêtre et toutes les minutes.
  S.onConflict = function () { toast('Données mises à jour depuis une autre fenêtre. Refaites votre dernière modification si elle manque.'); };
  // On attend d'avoir les données du PC avant de lancer la synchro Studium et la sauvegarde.
  S.pull().then(function () {
    doRefresh(false); // mise à jour du calendrier Studium au lancement (si le lien est enregistré)
    checkReminders();
    autoBackup();
  });
  window.addEventListener('focus', function () { S.pull(); });
  document.addEventListener('visibilitychange', function () { if (!document.hidden) S.pull(); });
  setInterval(function () { if (!document.hidden && !modal.open) S.pull(); }, 60000);

  // Rappels : au lancement puis toutes les 30 minutes. Sauvegarde hebdomadaire automatique.
  setInterval(checkReminders, 30 * 60 * 1000);

  // Installation comme application (uniquement via le serveur local, pas en fichier).
  if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
    navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).then(function (r) { r.update(); }).catch(function () { /* facultatif */ });
  }
})();
