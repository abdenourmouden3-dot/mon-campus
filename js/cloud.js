/* ==========================================================
   cloud.js — synchronisation PC ↔ téléphone (Firebase)
   ----------------------------------------------------------
   - Connexion avec votre compte Google (Firebase Authentication).
   - Vos données sont rangées dans Firestore, dans le document
     users/{votre identifiant}/data/main. Les règles de sécurité
     du projet n'autorisent QUE vous à le lire ou le modifier.
   - Chaque modification est envoyée ~1,5 s après, et les
     modifications des autres appareils arrivent en direct.
   - Si deux appareils modifient en même temps, la dernière
     modification enregistrée gagne.
   La configuration ci-dessous n'est pas un secret : elle indique
   seulement quel projet Firebase utiliser.
   ========================================================== */
(function () {
  'use strict';

  var CONFIG = {
    apiKey: 'AIzaSyA9kxIuffYTB9MS1jOcgeAymkK06fWE2zo',
    authDomain: 'mon-campus-7be8c.firebaseapp.com',
    projectId: 'mon-campus-7be8c',
    storageBucket: 'mon-campus-7be8c.firebasestorage.app',
    messagingSenderId: '410497094667',
    appId: '1:410497094667:web:9b32d99d50ae788212230e'
  };
  var MAX_BYTES = 900 * 1024; // limite d'un document Firestore : 1 Mo
  var S = window.Store;
  var DEVICE_KEY = 'moncampus.device';

  var status = { available: !!window.firebase, user: null, state: 'off', lastSync: null, error: '' };
  var listeners = [];
  function notify() { listeners.forEach(function (fn) { try { fn(); } catch (e) { /* ignore */ } }); }

  var deviceId;
  try {
    deviceId = localStorage.getItem(DEVICE_KEY);
    if (!deviceId) { deviceId = Math.random().toString(36).slice(2) + Date.now().toString(36); localStorage.setItem(DEVICE_KEY, deviceId); }
  } catch (e) { deviceId = Math.random().toString(36).slice(2); }

  if (!status.available) { window.Cloud = { status: status, onChange: function () {}, signIn: function () {}, signOut: function () {} }; return; }

  var app = firebase.initializeApp(CONFIG);
  var auth = firebase.auth();
  var db = firebase.firestore();
  try { db.enablePersistence({ synchronizeTabs: true }).catch(function () { /* facultatif */ }); } catch (e) { /* ignore */ }

  var docRef = null, unsubscribe = null, uploadTimer = null, applyingRemote = false, ready = false;

  function hasData(st) {
    return ['courses', 'tasks', 'events', 'habits', 'prep', 'bank', 'seances', 'expenses'].some(function (k) { return (st[k] || []).length; });
  }

  function upload() {
    if (!docRef || !ready) return;
    var json = JSON.stringify(S.state);
    if (json.length > MAX_BYTES) {
      status.state = 'error'; status.error = 'Données trop volumineuses pour la synchronisation (' + Math.round(json.length / 1024) + ' Ko).'; notify(); return;
    }
    status.state = 'sync'; notify();
    docRef.set({ json: json, device: deviceId, updatedAt: firebase.firestore.FieldValue.serverTimestamp(), size: json.length })
      .then(function () { status.state = 'ok'; status.error = ''; status.lastSync = new Date(); notify(); })
      .catch(function (err) { status.state = 'error'; status.error = 'Envoi impossible : ' + (err.code || err.message); notify(); });
  }

  // Toute modification locale part vers le cloud (regroupées toutes les 1,5 s).
  S.onLocalChange(function () {
    if (applyingRemote || !docRef || !ready) return;
    clearTimeout(uploadTimer);
    uploadTimer = setTimeout(upload, 1500);
  });

  function applyRemote(data) {
    try {
      var obj = JSON.parse(data.json);
      applyingRemote = true;
      S.adoptCloud(obj);
    } catch (e) { /* document illisible : ignoré */ }
    finally { applyingRemote = false; }
    status.state = 'ok'; status.lastSync = new Date(); notify();
  }

  // Première connexion sur cet appareil : on choisit quelles données garder.
  function firstSync(snap) {
    var local = S.state;
    if (!snap.exists) { ready = true; upload(); return; }
    var remote = snap.data();
    var remoteObj = null;
    try { remoteObj = JSON.parse(remote.json); } catch (e) { /* ignore */ }
    if (!remoteObj) { ready = true; upload(); return; }
    var linkedKey = 'moncampus.cloud.' + auth.currentUser.uid;
    var linked = false;
    try { linked = localStorage.getItem(linkedKey) === '1'; } catch (e) { /* ignore */ }
    if (!linked && hasData(local) && JSON.stringify(local) !== remote.json) {
      var keepCloud = confirm('Synchronisation : des données existent déjà dans votre compte et sur cet appareil.\n\nOK = garder les données du COMPTE (recommandé si vous les avez déjà mises depuis votre PC).\nAnnuler = garder celles de CET APPAREIL et remplacer celles du compte.');
      ready = true;
      if (keepCloud) applyRemote(remote); else upload();
    } else {
      ready = true;
      // Données venant d'un autre appareil : on les prend. Sinon ce sont les nôtres : on renvoie la version locale (peut-être plus récente).
      if (remote.device !== deviceId || !hasData(local)) applyRemote(remote); else upload();
    }
    try { localStorage.setItem(linkedKey, '1'); } catch (e) { /* ignore */ }
  }

  auth.onAuthStateChanged(function (user) {
    if (unsubscribe) { unsubscribe(); unsubscribe = null; }
    ready = false; docRef = null;
    status.user = user ? { name: user.displayName || '', email: user.email || '' } : null;
    if (!user) { status.state = 'off'; notify(); return; }
    status.state = 'sync'; notify();
    docRef = db.collection('users').doc(user.uid).collection('data').doc('main');
    // Sur le PC, on attend d'avoir lu le fichier local avant de comparer avec le cloud.
    Promise.resolve(S.pull ? S.pull() : null).then(function () { return docRef.get(); }).then(firstSync).then(function () {
      // Mises à jour en direct depuis les autres appareils
      unsubscribe = docRef.onSnapshot(function (snap) {
        if (!snap.exists || snap.metadata.hasPendingWrites) return;
        var d = snap.data();
        if (d.device === deviceId) { status.state = 'ok'; status.lastSync = new Date(); notify(); return; }
        if (d.json === JSON.stringify(S.state)) return;
        applyRemote(d);
      }, function (err) { status.state = 'error'; status.error = 'Synchronisation interrompue : ' + (err.code || err.message); notify(); });
    }).catch(function (err) { status.state = 'error'; status.error = 'Connexion au cloud impossible : ' + (err.code || err.message); notify(); });
  });

  function signIn() {
    var provider = new firebase.auth.GoogleAuthProvider();
    provider.setCustomParameters({ prompt: 'select_account' });
    return auth.signInWithPopup(provider).catch(function (err) {
      // Fenêtre bloquée (fréquent sur téléphone ou en mode application) : on passe par une redirection.
      if (err && (err.code === 'auth/popup-blocked' || err.code === 'auth/operation-not-supported-in-this-environment')) return auth.signInWithRedirect(provider);
      if (err && err.code !== 'auth/popup-closed-by-user' && err.code !== 'auth/cancelled-popup-request') alert('Connexion impossible : ' + (err.code || err.message));
    });
  }
  // Retour d'une connexion par redirection
  auth.getRedirectResult().catch(function (err) { status.error = 'Connexion impossible : ' + (err.code || err.message); status.state = 'error'; notify(); });

  function signOut() { return auth.signOut(); }

  window.Cloud = {
    status: status,
    onChange: function (fn) { listeners.push(fn); },
    signIn: signIn,
    signOut: signOut,
    syncNow: function () { clearTimeout(uploadTimer); upload(); }
  };
})();
