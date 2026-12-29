(function () {
  'use strict';
  var L = window.Lexicon, SIZE = L.SIZE;
  var URL_TO_SHARE = 'https://jkglobalgaming.github.io/lexicon-daily/';
  var UNDOS = 5; // the app gives five free undos a day
  var $ = function (id) { return document.getElementById(id); };
  var words = L.unpackWords(window.LEXICON_WORDS);
  var game, undosLeft, finishing = false, path = [], fresh = [], tiles = [];

  // Saved progress is a nicety: private windows can refuse storage.
  var store = {
    get: function (key) { try { return JSON.parse(localStorage.getItem(key)); } catch (e) { return null; } },
    set: function (key, value) { try { localStorage.setItem(key, JSON.stringify(value)); } catch (e) { /* play on */ } }
  };

  // Like the app, the puzzle follows the player's own calendar date.
  function seedFor(d) { return d.getFullYear() * 10000 + (d.getMonth() + 1) * 100 + d.getDate(); }

  function start() {
    var today = new Date(), seed = seedFor(today), saved = store.get('lexicon-daily');
    game = null;
    if (saved && saved.game && saved.game.seed === seed) {
      try { game = L.Game.load(saved.game, words); undosLeft = saved.undos; } catch (e) { game = null; }
    }
    if (!game) { game = new L.Game(seed, words); undosLeft = UNDOS; }
    path = []; fresh = [];
    $('date').textContent = today.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' });
    say('Same puzzle for everyone today.');
    draw();
    if ($('result').open) $('result').close();
    if (game.over) showResult();
    else if (!store.get('lexicon-seen-help')) $('help').showModal();
  }

  function save() { store.set('lexicon-daily', { game: game.save(), undos: undosLeft }); }
  function say(text) { $('message').textContent = text; }

  function describe(t) {
    if (!t) return 'Empty';
    if (t.grown) {
      if (L.isWild(t.letter)) return 'Wild vowel';
      return L.BASE[t.letter] + (t.letter === '†' ? ', grown, joins diagonally' : ', grown, scores more');
    }
    if (t.trait === 'fading') return t.letter + ', fading, ' + turnsLeft(t);
    return t.letter + (t.trait === 'normal' ? '' : ', ' + t.trait);
  }
  function turnsLeft(t) { var n = L.FADING_TURNS - t.unused; return n + (n === 1 ? ' turn left' : ' turns left'); }

  function drawTile(el, t, i) {
    var at = path.indexOf(i), mark = '', corner = '', face = t ? t.letter : '';
    var cls = 'tile';
    if (!t) cls += ' empty';
    else if (t.grown) {
      cls += ' grown';
      if (L.isWild(t.letter)) { face = '✱'; corner = 'any'; }
      else { face = L.BASE[t.letter]; corner = t.letter === '†' ? '⤢' : '+'; }
    } else if (t.trait !== 'normal') {
      cls += ' ' + t.trait;
      mark = { spreader: '🌿', fading: '🍂', elder: '🪨' }[t.trait];
      if (t.trait === 'fading') {
        corner = String(L.FADING_TURNS - t.unused);
        if (t.unused >= L.FADING_TURNS - 1) cls += ' last-turn';
      }
    }
    if (at >= 0) cls += ' picked';
    if (fresh.indexOf(i) >= 0) cls += ' fresh';
    el.className = cls;
    el.disabled = !t || !!game.over;
    el.textContent = face;
    if (mark) el.appendChild(document.createElement('b')).textContent = mark;
    if (corner) el.appendChild(document.createElement('em')).textContent = corner;
    el.setAttribute('aria-label', describe(t));
    el.setAttribute('aria-pressed', at >= 0);
  }

  function draw() {
    if (!tiles.length) {
      for (var n = 0; n < SIZE * SIZE; n++) {
        var b = document.createElement('button');
        b.type = 'button'; b.dataset.i = n;
        tiles.push($('board').appendChild(b));
      }
    }
    tiles.forEach(function (el, i) { drawTile(el, game.grid[i], i); });

    var word = game.resolve(path);
    var shown = word || path.map(function (i) {
      var l = game.grid[i].letter;
      return L.isWild(l) ? '✱' : L.BASE[l] || l;
    }).join('');
    $('word').textContent = shown || (game.over ? 'Come back tomorrow' : 'Swipe, tap or type');
    $('word').className = !shown ? 'hint' : word ? 'valid' : '';
    $('submit').disabled = !word;
    $('clear').disabled = !path.length;
    $('undo').disabled = !game.past.length || !undosLeft || !!game.over;
    $('undo').textContent = 'Undo (' + undosLeft + ')';
    $('undo').hidden = !!game.over;
    $('result-open').hidden = !game.over;
    $('score').textContent = game.score;
    $('words').textContent = game.history.length;
    $('multiplier').textContent = '×' + (Math.round(game.multiplier() * 100) / 100);
    $('entropy-value').textContent = game.entropy + '%';
    var bar = $('entropy-bar');
    bar.className = 'track' + (game.entropy >= 66 ? ' high' : game.entropy >= 33 ? ' mid' : '');
    bar.setAttribute('aria-valuenow', game.entropy);
    bar.firstElementChild.style.width = game.entropy + '%';
  }

  function setPath(next) { path = next; fresh = []; draw(); }

  // ---- Picking letters: swipe, tap or keyboard ----
  function pick(i) {
    if (game.over || !game.usable(i)) return;
    var at = path.indexOf(i), last = path[path.length - 1];
    if (at >= 0) setPath(path.slice(0, at === path.length - 1 ? at : at + 1));
    else if (path.length && game.linked(last, i)) setPath(path.concat(i));
    else setPath([i]);
  }

  var drag = null;
  function tileAt(e, margin) {
    var hit = null;
    tiles.forEach(function (el, i) {
      var r = el.getBoundingClientRect(), m = r.width * margin;
      if (e.clientX > r.left + m && e.clientX < r.right - m && e.clientY > r.top + m && e.clientY < r.bottom - m) hit = i;
    });
    return hit;
  }
  $('board').addEventListener('pointerdown', function (e) {
    if (e.button || game.over) return;
    var i = tileAt(e, 0);
    if (i === null || !game.usable(i)) return;
    drag = { id: e.pointerId, from: i, moved: false };
    try { $('board').setPointerCapture(e.pointerId); } catch (err) { /* not a live pointer */ }
  });
  $('board').addEventListener('pointermove', function (e) {
    if (!drag || drag.id !== e.pointerId) return;
    // A smaller target while swiping, so corners don't catch the wrong letter.
    var i = tileAt(e, 0.16);
    if (i === null || !game.usable(i)) return;
    if (!drag.moved) {
      if (i === drag.from) return;
      drag.moved = true;
      path = [drag.from];
    }
    var at = path.indexOf(i);
    if (at === path.length - 1) return;
    if (at >= 0) setPath(path.slice(0, at + 1));
    else if (game.linked(path[path.length - 1], i)) setPath(path.concat(i));
  });
  function endDrag(e) {
    if (!drag || drag.id !== e.pointerId) return;
    var d = drag;
    drag = null;
    if (!d.moved && e.type === 'pointerup') pick(d.from);
  }
  $('board').addEventListener('pointerup', endDrag);
  $('board').addEventListener('pointercancel', endDrag);
  // Enter or Space on a focused tile gives a click with no pointer (detail 0).
  $('board').addEventListener('click', function (e) {
    var b = e.target.closest('button');
    if (b && e.detail === 0) pick(+b.dataset.i);
  });

  document.addEventListener('keydown', function (e) {
    if (e.metaKey || e.ctrlKey || e.altKey || document.querySelector('dialog[open]') || game.over) return;
    if (e.key === 'Escape') return setPath([]);
    if (e.key === 'Backspace') { e.preventDefault(); return setPath(path.slice(0, -1)); }
    if (e.key === 'Enter' && !(e.target.closest && e.target.closest('button, a'))) return play();
    if (!/^[a-z]$/i.test(e.key)) return;
    var typed = path.map(function (i) {
      var l = game.grid[i].letter;
      return L.isWild(l) ? (typedAs[i] || L.BASE[l]) : L.BASE[l] || l;
    }).join('') + e.key.toUpperCase();
    var found = game.findPath(typed);
    if (!found) return say('No path for ' + typed + ' on the board.');
    typedAs = {};
    found.forEach(function (i, n) { typedAs[i] = typed[n]; });
    say('');
    setPath(found);
  });
  var typedAs = {};

  // ---- Playing ----
  function play() {
    var r = game.submit(path);
    if (!r) { if (path.length) say(path.length < 3 ? 'Words need three letters or more.' : 'That isn’t in the word list.'); return; }
    path = []; typedAs = {}; fresh = r.fresh;
    var text = r.word + ' scored ' + r.score + '.';
    if (r.faded.length) text += r.faded.length === 1 ? ' One letter faded.' : ' ' + r.faded.length + ' letters faded.';
    if (r.grown.length) text += r.grown.length === 1 ? ' An elder changed.' : ' ' + r.grown.length + ' elders changed.';
    say(text);
    if (game.over) countDay();
    save();
    draw();
    if (game.over) { finishing = true; setTimeout(showResult, 700); }
  }
  $('submit').addEventListener('click', play);
  $('clear').addEventListener('click', function () { setPath([]); });
  $('undo').addEventListener('click', function () {
    if (!undosLeft || !game.undo()) return;
    undosLeft--;
    say('Your board is back. New letters will be different this time.');
    setPath([]);
    save();
  });

  // ---- Finishing ----
  function countDay() {
    var stats = store.get('lexicon-stats') || { best: 0, streak: 0, last: 0 };
    if (stats.last === game.seed) return;
    var y = String(game.seed);
    var before = seedFor(new Date(+y.slice(0, 4), +y.slice(4, 6) - 1, +y.slice(6) - 1));
    stats.streak = stats.last === before ? stats.streak + 1 : 1;
    stats.last = game.seed;
    stats.best = Math.max(stats.best, game.score);
    store.set('lexicon-stats', stats);
  }

  function showResult() {
    finishing = false;
    if (!game.over || $('result').open) return;
    var stats = store.get('lexicon-stats') || { best: game.score, streak: 1 };
    var top = game.history.reduce(function (a, b) { return b.score > a.score ? b : a; });
    var n = game.history.length;
    $('result-reason').textContent = game.over === 'entropy' ? 'Entropy reached 100%.' : 'There were no words left on the board.';
    $('final-score').textContent = game.score;
    $('result-line').textContent = n + (n === 1 ? ' word' : ' words') + ', best was ' + top.word + ' for ' + top.score + '.'
      + (stats.streak > 1 ? ' ' + stats.streak + ' days in a row.' : '')
      + (stats.best > game.score ? ' Your record is ' + stats.best + '.' : '');
    $('share').textContent = 'Share result';
    $('result').showModal();
    tick();
  }
  $('result-open').addEventListener('click', showResult);

  $('share').addEventListener('click', function () {
    var text = game.shareText(URL_TO_SHARE), button = this;
    function copy() {
      var modern = navigator.clipboard ? navigator.clipboard.writeText(text) : Promise.reject();
      return modern.catch(function () {
        // Inside another site's frame the newer copy is often refused.
        var box = document.createElement('textarea');
        box.value = text;
        $('result').appendChild(box);
        box.select();
        var ok = document.execCommand('copy');
        box.remove();
        if (!ok) throw new Error('copy refused');
      }).then(function () { button.textContent = 'Copied, ready to paste'; });
    }
    // Phones get the share sheet; on a computer copying is more useful.
    var phone = navigator.share && window.matchMedia('(pointer: coarse)').matches;
    (phone ? navigator.share({ text: text }) : copy()).catch(function (err) {
      if (err && err.name === 'AbortError') return;
      copy().catch(function () { button.textContent = 'Couldn’t share from this browser'; });
    });
  });

  function tick() {
    var now = new Date();
    if (seedFor(now) !== game.seed) {
      // Don't take a half-played board, or its result, away at midnight.
      if ($('result').open) $('next').textContent = 'The next puzzle is ready.';
      else if (!finishing && (game.over || !game.turn)) start();
      return;
    }
    var left = Math.ceil((new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1) - now) / 1000);
    var two = function (n) { return (n < 10 ? '0' : '') + n; };
    $('next').textContent = 'Next puzzle in ' + two(left / 3600 | 0) + ':' + two((left / 60 | 0) % 60) + ':' + two(left % 60);
  }
  setInterval(tick, 1000);

  // ---- Panels ----
  $('help-open').addEventListener('click', function () { $('help').showModal(); });
  $('result').addEventListener('close', tick);
  $('help').addEventListener('close', function () { store.set('lexicon-seen-help', true); });
  document.querySelectorAll('[data-close]').forEach(function (b) {
    b.addEventListener('click', function () { b.closest('dialog').close(); });
  });

  start();
})();
