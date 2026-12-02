/* ==========================================================
   store.js — stockage local des données
   ----------------------------------------------------------
   Toutes les données restent dans le navigateur (localStorage),
   sur cet appareil uniquement. Rien n'est envoyé sur Internet.
   Clé utilisée : "moncampus.v1"
   ========================================================== */
(function () {
  'use strict';

  var KEY = 'moncampus.v1';

  function emptyState() {
    return {
      version: 1,
      courses: [],        // {id, name, code, professor, color, semester, schedule:[{day,start,end,room}], studiumUrl, notes, source}
      announcements: [],  // {id, courseId, type, title, body, date, link, read, source}
      tasks: [],          // {id, title, courseId, due, priority, description, status, source}
      events: [],         // {id, title, type, courseId, date, start, end, location, notes, source, uid}
      habits: [],         // {id, date, sleep, study, breaks, note}
      goals: [],          // {id, title, done, source}
      cards: [],          // cartes de révision {id, courseId, front, back, box, due}
      seances: [],        // notes de séance {id, courseId, date, content, questions}
      expenses: [],       // budget {id, date, label, amount, category}
      studyLog: [],       // temps du minuteur {date, courseId, min}
      prep: [],           // programme Prépa exam {id, date, blocks:[{label, courseId, kind:'study'|'exam'|'expose', done}], note}
      bank: [],           // banque par matière {id, courseId, type, title, topicId, content, link, file, fileName, status, createdAt}
      settings: {
        studiumUrl: 'https://studium.usal.es',
        lastIcsImport: null,     // {at, fileName, added, updated, total}
        showTracking: true
      }
    };
  }

  function normalize(data) {
    var base = emptyState();
    Object.keys(base).forEach(function (k) {
      if (data[k] === undefined) data[k] = base[k];
    });
    data.settings = Object.assign(base.settings, data.settings || {});
    return data;
  }

  function load() {
    try {
      var raw = localStorage.getItem(KEY);
      if (!raw) return emptyState();
      return normalize(JSON.parse(raw));
    } catch (e) {
      console.warn('Lecture des données impossible, démarrage à vide.', e);
      return emptyState();
    }
  }

  var state = load();
  var listeners = [];

  /* ---------- Fichier partagé sur le PC (via lancer.ps1) ----------
     Quand l'application est ouverte sur http://localhost, les données sont
     enregistrées dans %LOCALAPPDATA%\MonCampus\donnees.json : tous les
     navigateurs de ce PC voient alors les mêmes données. Le localStorage
     sert seulement de copie de secours hors ligne. */
  var served = /^https?:$/.test(location.protocol) && location.hostname === 'localhost';
  var rev = 0;
  try { rev = Number(localStorage.getItem(KEY + '.rev')) || 0; } catch (e) { /* ignore */ }
  var sync = { served: served, status: served ? 'connexion' : 'local', lastSaved: null };
  var pushTimer = null, pushing = false, dirty = false;

  function cacheLocal() {
    try {
      localStorage.setItem(KEY, JSON.stringify(state));
      localStorage.setItem(KEY + '.rev', String(rev));
    } catch (e) { /* stockage plein ou désactivé : le fichier du PC reste la référence */ }
  }
  function notify() { listeners.forEach(function (fn) { fn(); }); }
  // Appelés à chaque modification venant de cet appareil (ou du fichier du PC) : sert à la synchro cloud.
  var changeHooks = [];
  function fireChange() { changeHooks.forEach(function (fn) { try { fn(); } catch (e) { /* ignore */ } }); }
  function adopt(text) {
    state = normalize(JSON.parse(text));
    cacheLocal();
    notify();
    fireChange();
  }
  // Données reçues du cloud (autre appareil) : on les garde ici et dans le fichier du PC, sans les renvoyer au cloud.
  function adoptCloud(data) {
    state = normalize(data);
    cacheLocal();
    push();
    notify();
  }

  function push() {
    if (!served) return;
    dirty = true;
    clearTimeout(pushTimer);
    pushTimer = setTimeout(doPush, 400);
  }
  function doPush() {
    if (pushing) { pushTimer = setTimeout(doPush, 400); return; }
    pushing = true; dirty = false;
    fetch('/api/data', {
      method: 'POST',
      headers: { 'X-MonCampus': '1', 'Content-Type': 'application/json', 'X-Base-Rev': String(rev) },
      body: JSON.stringify(state)
    }).then(function (r) {
      if (r.status === 409) {
        // Une autre fenêtre (ou Claude) a modifié les données : on reprend la version du PC.
        rev = Number(r.headers.get('X-Rev')) || rev;
        return r.text().then(function (t) {
          adopt(t);
          sync.status = 'ok';
          if (window.Store.onConflict) window.Store.onConflict();
        });
      }
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return r.json().then(function (j) { rev = j.rev; sync.status = 'ok'; sync.lastSaved = new Date(); cacheLocal(); });
    }).catch(function () {
      sync.status = 'hors-ligne';
      dirty = true; // réessaiera à la prochaine modification ou synchronisation
    }).then(function () { pushing = false; });
  }

  // Récupère la version du PC si elle est plus récente. À appeler au lancement et au retour sur la fenêtre.
  function pull() {
    if (!served || pushing) return Promise.resolve(false);
    if (dirty) { doPush(); return Promise.resolve(false); }
    return fetch('/api/data', { headers: { 'X-MonCampus': '1' } }).then(function (r) {
      if (r.status === 204) {
        // Aucun fichier encore : on y enregistre les données de ce navigateur.
        rev = 0; push(); sync.status = 'ok';
        return false;
      }
      if (!r.ok) throw new Error('HTTP ' + r.status);
      sync.status = 'ok';
      var nr = Number(r.headers.get('X-Rev')) || 0;
      if (nr === rev) return false;
      return r.text().then(function (t) { rev = nr; adopt(t); return true; });
    }).catch(function () { sync.status = 'hors-ligne'; return false; });
  }

  function save() {
    cacheLocal();
    push();
    notify();
    fireChange();
  }

  function uid() {
    return Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  }

  function upsert(collection, item) {
    var list = state[collection];
    if (!item.id) {
      item.id = uid();
      list.push(item);
    } else {
      var i = list.findIndex(function (x) { return x.id === item.id; });
      if (i >= 0) list[i] = Object.assign({}, list[i], item); else list.push(item);
    }
    save();
    return item;
  }

  function remove(collection, id) {
    state[collection] = state[collection].filter(function (x) { return x.id !== id; });
    // Supprimer un cours détache les éléments liés (ils ne sont pas supprimés).
    if (collection === 'courses') {
      ['announcements', 'tasks', 'events'].forEach(function (c) {
        state[c].forEach(function (x) { if (x.courseId === id) x.courseId = ''; });
      });
    }
    save();
  }

  function replaceAll(data) {
    var base = emptyState();
    Object.keys(base).forEach(function (k) { if (data[k] === undefined) data[k] = base[k]; });
    state = data;
    save();
  }

  function wipe() {
    state = emptyState();
    save(); // vide aussi le fichier partagé du PC
  }

  /* ---------- Données de démonstration (fictives) ----------
     Toutes marquées source:"demo" et affichées avec un badge DÉMO.
     Elles ne proviennent PAS de Studium. */
  function addDemo() {
    removeDemo(true);
    var t = new Date();
    function d(offset) {
      var x = new Date(t.getFullYear(), t.getMonth(), t.getDate() + offset);
      return x.getFullYear() + '-' + String(x.getMonth() + 1).padStart(2, '0') + '-' + String(x.getDate()).padStart(2, '0');
    }
    var c1 = { id: uid(), name: 'Cours d\'exemple : Mathématiques I', code: 'DEMO-101', professor: 'Prof. Exemple A', color: '#1f6f8b', semester: '1er semestre', schedule: [{ day: 1, start: '09:00', end: '11:00', room: 'Salle exemple 1' }, { day: 3, start: '09:00', end: '11:00', room: 'Salle exemple 1' }], studiumUrl: '', notes: 'Cours fictif pour découvrir l\'application.', source: 'demo' };
    var c2 = { id: uid(), name: 'Cours d\'exemple : Physique I', code: 'DEMO-102', professor: 'Prof. Exemple B', color: '#b7791f', semester: '1er semestre', schedule: [{ day: 2, start: '11:30', end: '13:30', room: 'Laboratoire exemple' }], studiumUrl: '', notes: '', source: 'demo' };
    var c3 = { id: uid(), name: 'Cours d\'exemple : Expression graphique', code: 'DEMO-103', professor: 'Prof. Exemple C', color: '#6b4fbb', semester: '1er semestre', schedule: [{ day: 4, start: '16:00', end: '18:00', room: 'Atelier exemple' }], studiumUrl: '', notes: '', source: 'demo' };
    state.courses.push(c1, c2, c3);

    state.announcements.push(
      { id: uid(), courseId: c1.id, type: 'annonce', title: '[DÉMO] Exemple d\'annonce : changement de salle', body: 'Ceci est une annonce fictive pour montrer l\'affichage. Elle ne vient pas de Studium.', date: d(-1), link: '', read: false, source: 'demo' },
      { id: uid(), courseId: c2.id, type: 'ressource', title: '[DÉMO] Exemple de ressource : feuille d\'exercices', body: 'Ressource fictive.', date: d(-2), link: '', read: false, source: 'demo' },
      { id: uid(), courseId: c3.id, type: 'devoir', title: '[DÉMO] Exemple de devoir publié', body: 'Devoir fictif à rendre.', date: d(-4), link: '', read: true, source: 'demo' }
    );
    state.tasks.push(
      { id: uid(), title: 'Exemple : réviser le chapitre 2', courseId: c1.id, due: d(2), priority: 'haute', description: 'Tâche fictive.', status: 'a_faire', source: 'demo' },
      { id: uid(), title: 'Exemple : rapport de TP', courseId: c2.id, due: d(5), priority: 'moyenne', description: '', status: 'en_cours', source: 'demo' },
      { id: uid(), title: 'Exemple : planche de dessin', courseId: c3.id, due: d(-1), priority: 'basse', description: '', status: 'termine', source: 'demo' }
    );
    state.events.push(
      { id: uid(), title: 'Exemple : examen partiel', type: 'examen', courseId: c1.id, date: d(9), start: '10:00', end: '12:00', location: 'Salle exemple', notes: '', source: 'demo' },
      { id: uid(), title: 'Exemple : sortie sportive', type: 'perso', courseId: '', date: d(3), start: '18:00', end: '19:30', location: '', notes: '', source: 'demo' }
    );
    state.goals.push({ id: uid(), title: 'Exemple : réviser 30 min chaque jour', done: false, source: 'demo' });
    for (var i = 6; i >= 1; i--) {
      state.habits.push({ id: uid(), date: d(-i), sleep: 6.5 + (i % 3) * 0.5, study: 40 + i * 10, breaks: 2 + (i % 2), note: '', source: 'demo' });
    }
    save();
  }

  function removeDemo(silent) {
    ['courses', 'announcements', 'tasks', 'events', 'habits', 'goals'].forEach(function (c) {
      state[c] = state[c].filter(function (x) { return x.source !== 'demo'; });
    });
    if (!silent) save();
  }

  function hasDemo() {
    return ['courses', 'announcements', 'tasks', 'events', 'habits', 'goals'].some(function (c) {
      return state[c].some(function (x) { return x.source === 'demo'; });
    });
  }

  window.Store = {
    get state() { return state; },
    save: save,
    // Enregistre sans redessiner l'écran (utile pendant la saisie d'un texte).
    saveSilent: function () { cacheLocal(); push(); fireChange(); },
    adoptCloud: adoptCloud,
    onLocalChange: function (fn) { changeHooks.push(fn); },
    pull: pull,
    sync: sync,
    uid: uid,
    upsert: upsert,
    remove: remove,
    replaceAll: replaceAll,
    wipe: wipe,
    addDemo: addDemo,
    removeDemo: function () { removeDemo(false); },
    hasDemo: hasDemo,
    onChange: function (fn) { listeners.push(fn); },
    KEY: KEY
  };
})();
