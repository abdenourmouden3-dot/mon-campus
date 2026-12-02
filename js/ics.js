/* ==========================================================
   ics.js — lecture d'un fichier calendrier iCalendar (.ics)
   ----------------------------------------------------------
   Sert à importer le calendrier exporté depuis Studium
   (Calendrier > Exportar calendario > Exportar). Le fichier
   est lu localement ; rien n'est envoyé sur Internet.
   ========================================================== */
(function () {
  'use strict';

  function unfold(text) {
    // RFC 5545 : une ligne qui commence par un espace ou une tabulation prolonge la précédente.
    return text.replace(/\r\n/g, '\n').replace(/\r/g, '\n').replace(/\n[ \t]/g, '');
  }

  function unescapeText(v) {
    return v.replace(/\\n/gi, '\n').replace(/\\,/g, ',').replace(/\\;/g, ';').replace(/\\\\/g, '\\');
  }

  function pad(n) { return String(n).padStart(2, '0'); }

  // Renvoie {date:'YYYY-MM-DD', time:'HH:MM' | ''} en heure locale.
  function parseDate(value, params) {
    var v = value.trim();
    if (/VALUE=DATE(?!-)/i.test(params) || /^\d{8}$/.test(v)) {
      return { date: v.slice(0, 4) + '-' + v.slice(4, 6) + '-' + v.slice(6, 8), time: '' };
    }
    var m = v.match(/^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})?(Z)?$/);
    if (!m) return null;
    var d;
    if (m[7]) {
      d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +(m[6] || 0)));
    } else {
      // Heure "flottante" ou avec TZID : interprétée comme heure locale (Europe/Madrid pour Studium).
      d = new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +(m[6] || 0));
    }
    return {
      date: d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()),
      time: pad(d.getHours()) + ':' + pad(d.getMinutes())
    };
  }

  function parse(text) {
    var lines = unfold(text).split('\n');
    if (!/BEGIN:VCALENDAR/i.test(lines.slice(0, 5).join('\n'))) {
      throw new Error("Ce fichier n'est pas un calendrier .ics valide.");
    }
    var events = [];
    var cur = null;
    lines.forEach(function (line) {
      if (/^BEGIN:VEVENT/i.test(line)) { cur = {}; return; }
      if (/^END:VEVENT/i.test(line)) { if (cur) events.push(cur); cur = null; return; }
      if (!cur) return;
      var idx = line.indexOf(':');
      if (idx < 0) return;
      var left = line.slice(0, idx);
      var value = line.slice(idx + 1);
      var name = left.split(';')[0].toUpperCase();
      var params = left.slice(name.length);
      switch (name) {
        case 'UID': cur.uid = value.trim(); break;
        case 'SUMMARY': cur.summary = unescapeText(value); break;
        case 'DESCRIPTION': cur.description = unescapeText(value); break;
        case 'LOCATION': cur.location = unescapeText(value); break;
        case 'CATEGORIES': cur.categories = unescapeText(value); break;
        case 'URL': cur.url = value.trim(); break;
        case 'DTSTART': cur.start = parseDate(value, params); break;
        case 'DTEND': cur.end = parseDate(value, params); break;
      }
    });
    return events.filter(function (e) { return e.start && e.summary; });
  }

  // Devine le type d'événement à partir du titre (Studium ne donne pas toujours le type).
  function guessType(summary) {
    var s = (summary || '').toLowerCase();
    // Les remises sont testées d'abord : « Tarea … vence » est un devoir, même si le titre contient « prueba ».
    if (/entrega|vence|vencimiento|fecha l[ií]mite|due|tarea|assignment|pr[aá]ctica/.test(s)) return 'devoir';
    if (/examen|exam\b|parcial|prueba|test\b|cuestionario|quiz/.test(s)) return 'examen';
    return 'studium';
  }

  window.ICS = { parse: parse, guessType: guessType };
})();
