/* ==========================================================
   studium.js — connexion à Studium (Moodle de l'USAL)
   ----------------------------------------------------------
   Vérifié le 28/11/2026 (configuration publique du site) :
     - Studium 2026-27 = Moodle sur studium26.usal.es
     - Connexion uniquement via idUSAL (SAML2)
     - Service mobile activé (application officielle Moodle)

   CE QUI EST SYNCHRONISÉ AUTOMATIQUEMENT :
     - Le CALENDRIER, via le lien d'abonnement officiel de Moodle
       (Calendario > Exportar calendario > Obtener URL).
       Le lien est enregistré par le serveur local (lancer.ps1),
       chiffré, hors du projet. La page ne le revoit jamais.

   CE QUI NE L'EST PAS (aucune méthode autorisée par l'USAL) :
     - annonces, forums, ressources, notes, messages.

   Aucun mot de passe n'est demandé ni stocké.
   ========================================================== */
(function () {
  'use strict';

  var STUDIUM_URL = 'https://studium.usal.es';
  var STUDIUM_CURRENT = 'https://studium26.usal.es';

  // État d'exécution (non enregistré) : rempli par refresh().
  var runtime = { served: false, configured: false, lastSync: null, error: null, checking: false };

  function isServed() {
    return /^https?:$/.test(location.protocol) && location.hostname === 'localhost';
  }
  runtime.served = isServed();

  function api(path, opts) {
    opts = opts || {};
    opts.headers = Object.assign({ 'X-MonCampus': '1' }, opts.headers || {});
    return fetch(path, opts);
  }

  var ERRORS = {
    not_served: "La synchronisation automatique ne fonctionne que si l'application est lancée avec lancer.ps1 (adresse http://localhost:8080).",
    not_configured: "Le lien du calendrier Studium n'est pas encore enregistré.",
    network: "Impossible de joindre Studium (pas d'Internet, ou Studium indisponible). Réessayez plus tard.",
    invalid_response: "Studium a refusé le lien. Il a peut-être été régénéré : copiez le nouveau lien depuis Studium et enregistrez-le à nouveau.",
    bad_url: "Ce lien n'est pas un lien de calendrier Studium. Il doit commencer par https://studium26.usal.es/calendar/export_execute.php et contenir « authtoken ».",
    forbidden: 'Requête refusée par le serveur local.',
    server: 'Le serveur local ne répond pas. Relancez lancer.ps1.'
  };

  function errorText(code) { return ERRORS[code] || ERRORS.server; }

  function status(settings) {
    if (runtime.configured && runtime.error) {
      return { level: 'warn', text: 'Calendrier Studium : erreur de synchro' };
    }
    if (runtime.configured && runtime.lastSync) {
      var d = new Date(runtime.lastSync);
      return { level: 'ok', text: 'Calendrier Studium à jour · ' + d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }) };
    }
    if (runtime.checking) return { level: '', text: 'Studium : vérification…' };
    if (settings.lastIcsImport) {
      return { level: 'warn', text: 'Calendrier importé le ' + new Date(settings.lastIcsImport.at).toLocaleDateString('fr-FR') };
    }
    return { level: 'warn', text: 'Studium non connecté' };
  }

  function loadStatus() {
    if (!runtime.served) return Promise.resolve(runtime);
    return api('/api/studium/status').then(function (r) { return r.json(); }).then(function (s) {
      runtime.configured = !!s.configured;
      if (s.lastSync) runtime.lastSync = s.lastSync;
      return runtime;
    }).catch(function () { runtime.error = 'server'; return runtime; });
  }

  /* Appelé au lancement (force=false) et par « Actualiser » (force=true).
     Le serveur limite les téléchargements : 1 toutes les 5 min au lancement,
     1 par minute avec « Actualiser ». */
  function refresh(force, store) {
    if (!runtime.served) return Promise.resolve({ ok: false, code: 'not_served', reason: errorText('not_served') });
    runtime.checking = true;
    return loadStatus().then(function () {
      if (!runtime.configured) {
        runtime.checking = false;
        return { ok: false, code: 'not_configured', reason: errorText('not_configured') };
      }
      return api('/api/studium/calendar' + (force ? '?force=1' : '')).then(function (r) {
        if (r.ok) {
          var at = r.headers.get('X-Synced-At');
          return r.text().then(function (text) {
            var res = importIcs(text, 'Abonnement automatique Studium', store);
            runtime.lastSync = at || new Date().toISOString();
            runtime.error = null;
            runtime.checking = false;
            store.state.settings.lastCalendarSync = runtime.lastSync;
            store.save();
            return { ok: true, added: res.added, updated: res.updated, total: res.total };
          });
        }
        return r.json().then(function (j) {
          runtime.error = j.error || 'server';
          runtime.checking = false;
          return { ok: false, code: runtime.error, reason: errorText(runtime.error) };
        });
      });
    }).catch(function () {
      runtime.error = 'server';
      runtime.checking = false;
      return { ok: false, code: 'server', reason: errorText('server') };
    });
  }

  function saveCalendarUrl(url) {
    return api('/api/studium/config', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ url: url })
    }).then(function (r) { return r.json(); }).then(function (j) {
      if (j.ok) { runtime.configured = true; runtime.error = null; runtime.lastSync = null; }
      return j.ok ? { ok: true } : { ok: false, reason: errorText(j.error) };
    }).catch(function () { return { ok: false, reason: errorText('server') }; });
  }

  function removeCalendarUrl() {
    return api('/api/studium/config', { method: 'DELETE' }).then(function () {
      runtime.configured = false; runtime.lastSync = null; runtime.error = null;
    });
  }

  /* Importe des événements .ics dans le store. Met à jour les
     événements déjà importés (même UID) au lieu de les dupliquer. */
  function importIcs(text, fileName, store) {
    var parsed = window.ICS.parse(text);
    var state = store.state;
    var added = 0, updated = 0;
    parsed.forEach(function (p) {
      var courseId = matchCourse(p.categories, state.courses) || createCourse(p.categories, store);
      var item = {
        title: p.summary,
        type: window.ICS.guessType(p.summary),
        courseId: courseId,
        date: p.start.date,
        start: p.start.time,
        end: p.end && p.end.date === p.start.date && p.end.time !== p.start.time ? p.end.time : '',
        location: p.location || '',
        notes: (p.description || '').slice(0, 2000),
        categories: p.categories || '',
        source: 'ics',
        uid: p.uid || ''
      };
      var existing = item.uid ? state.events.find(function (e) { return e.source === 'ics' && e.uid === item.uid; }) : null;
      if (existing) {
        if (!courseId) item.courseId = existing.courseId;
        Object.assign(existing, item);
        updated++;
      } else {
        item.id = store.uid();
        state.events.push(item);
        added++;
      }
      if (item.type === 'devoir') syncTask(item, state, store);
    });
    state.settings.lastIcsImport = { at: new Date().toISOString(), fileName: fileName, added: added, updated: updated, total: parsed.length };
    store.save();
    return { added: added, updated: updated, total: parsed.length };
  }

  // Studium met le nom du cours dans CATEGORIES (ex. « Física I - Grupo 1 »).
  function matchCourse(categories, courses) {
    if (!categories) return '';
    var c = categories.trim().toLowerCase();
    var found = courses.find(function (k) {
      if (k.studiumCategory && k.studiumCategory.toLowerCase() === c) return true;
      // Noms courts utilisés par Studium (ex. « EGI - GIC » pour Expresión Gráfica I)
      return (k.aliases || []).some(function (a) { a = String(a).trim().toLowerCase(); return a && (c === a || c.indexOf(a) === 0); });
    }) ||
      courses.find(function (k) {
        return (k.code && c.indexOf(k.code.toLowerCase()) >= 0) || (k.name && c.indexOf(k.name.toLowerCase()) >= 0);
      });
    return found ? found.id : '';
  }

  // Crée le cours s'il n'existe pas encore (nom réel venant de Studium).
  var COLORS = ['#1f6f8b', '#b7791f', '#6b4fbb', '#2f855a', '#c53030', '#2b6cb0', '#97266d', '#dd6b20'];
  function createCourse(categories, store) {
    if (!categories || !categories.trim()) return '';
    var cat = categories.trim();
    var name = cat.replace(/\s*[-–]\s*grupo\s*\w+\s*$/i, '');
    var c = {
      id: store.uid(), name: name, code: '', professor: '', semester: '1er semestre',
      color: COLORS[store.state.courses.length % COLORS.length], schedule: [], studiumUrl: '',
      notes: 'Créé automatiquement depuis le calendrier Studium (' + cat + ').', studiumCategory: cat, source: 'studium'
    };
    store.state.courses.push(c);
    return c.id;
  }

  // Chaque remise Studium devient une tâche. L'état (fait / pas fait) choisi par vous est conservé.
  function syncTask(ev, state, store) {
    if (!ev.uid) return;
    var t = state.tasks.find(function (x) { return x.studiumUid === ev.uid; });
    var title = ev.title.replace(/^(vencimiento de |fecha l[ií]mite de |entrega de )/i, '').replace(/^entrega\s+/i, '');
    title = title.charAt(0).toUpperCase() + title.slice(1);
    if (t) {
      t.title = title; t.due = ev.date; t.courseId = t.courseId || ev.courseId;
    } else {
      state.tasks.push({
        id: store.uid(), title: title, courseId: ev.courseId, due: ev.date, priority: 'moyenne',
        description: 'Remise publiée sur Studium' + (ev.start ? ', avant ' + ev.start : '') + '.',
        status: 'a_faire', source: 'studium', studiumUid: ev.uid
      });
    }
  }

  window.Studium = {
    URL: STUDIUM_URL,
    CURRENT_URL: STUDIUM_CURRENT,
    links: {
      home: STUDIUM_URL,
      calendar: STUDIUM_CURRENT + '/calendar/view.php?view=month',
      calendarExport: STUDIUM_CURRENT + '/calendar/export.php',
      notifications: STUDIUM_CURRENT + '/message/output/popup/notifications.php',
      notificationPrefs: STUDIUM_CURRENT + '/message/notificationpreferences.php',
      myCourses: STUDIUM_CURRENT + '/my/courses.php',
      support: 'mailto:studium@usal.es'
    },
    runtime: runtime,
    status: status,
    refresh: refresh,
    loadStatus: loadStatus,
    saveCalendarUrl: saveCalendarUrl,
    removeCalendarUrl: removeCalendarUrl,
    errorText: errorText,
    importIcs: importIcs
  };
})();
