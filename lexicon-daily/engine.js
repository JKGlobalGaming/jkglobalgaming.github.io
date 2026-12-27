// Lexicon Daily: the game rules, with no page code.
//
// This is a port of the app's daily puzzle (board_generator.dart,
// game_controller.dart, word_validator.dart) for the Garden biome at 6x6.
// The random numbers follow Dart's Random(seed), so a given date has the same
// starting board and the same new letters as the app. Keep the order of the
// random calls as it is: changing it changes every board.
//
// One deliberate difference: in the app, a grown S, N, R, L or T turns into a
// symbol that no dictionary word contains, so it can't be used. Here it still
// counts as its letter (and T links diagonally, as the app's help says).
// Pass { strict: true } for the app's exact behaviour, to compare the two.
(function (root) {
  'use strict';

  var SIZE = 6;
  var MAX_ENTROPY = 100;
  var ENTROPY_PER_VOID = 5;
  var ENTROPY_PER_SPREADER = 3;
  var FADING_TURNS = 3;
  var ELDER_TURNS = 2;
  var SPREADER = 0.15, FADING = 0.10, ELDER = 0.05;

  var WEIGHTS = [['E', 12], ['T', 9], ['A', 8], ['O', 8], ['I', 7], ['N', 7],
    ['S', 6], ['H', 6], ['R', 6], ['D', 4], ['L', 4], ['C', 3], ['U', 3],
    ['M', 3], ['W', 2], ['F', 2], ['G', 2], ['Y', 2], ['P', 2], ['B', 2],
    ['V', 1], ['K', 1], ['J', 1], ['X', 1], ['Q', 1], ['Z', 1]];
  var TOTAL_WEIGHT = WEIGHTS.reduce(function (n, w) { return n + w[1]; }, 0);
  var VOWELS = ['A', 'E', 'I', 'O', 'U'];
  var ELDER_LETTERS = ['A', 'E', 'I', 'O', 'U', 'S', 'T', 'N', 'R', 'L'];
  var GROWN = { A: 'Æ', E: 'Ë', I: 'Ï', O: 'Ø', U: 'Ü', S: '§', T: '†', N: 'Ñ', R: '®', L: '£' };
  var BASE = {};
  Object.keys(GROWN).forEach(function (k) { BASE[GROWN[k]] = k; });
  var VALUES = { A: 1, B: 3, C: 3, D: 2, E: 1, F: 4, G: 2, H: 4, I: 1, J: 8,
    K: 5, L: 1, M: 3, N: 1, O: 1, P: 3, Q: 10, R: 1, S: 1, T: 1, U: 1, V: 4,
    W: 4, X: 8, Y: 4, Z: 10, 'Æ': 3, 'Ë': 3, 'Ï': 3, 'Ø': 3, 'Ü': 3,
    '§': 4, 'Ñ': 4, '®': 4, '£': 4, '†': 5 };
  var MULTIPLIER = { normal: 1, spreader: 0.5, elder: 2, fading: 1.5 };

  function isWild(letter) { return 'ÆËÏØÜ'.indexOf(letter) >= 0; }

  // ---- Dart's Random(seed) ------------------------------------------------
  var M64 = (1n << 64n) - 1n, M32 = 0xffffffffn;
  function Random(seed, state) {
    if (state !== undefined) { this.state = BigInt(state); return; }
    var n = BigInt(seed);
    n = (~n + (n << 21n)) & M64;
    n ^= n >> 24n;
    n = (n * 265n) & M64;
    n ^= n >> 14n;
    n = (n * 21n) & M64;
    n ^= n >> 28n;
    n = (n + (n << 31n)) & M64;
    this.state = n === 0n ? 0x5a17n : n;
    for (var i = 0; i < 4; i++) this.next();
  }
  Random.prototype.next = function () {
    this.state = (0xffffda61n * (this.state & M32) + (this.state >> 32n)) & M64;
    return Number(this.state & M32);
  };
  Random.prototype.int = function (max) {
    if ((max & -max) === max) return (this.next() & (max - 1)) >>> 0;
    var r, result;
    do { r = this.next(); result = r % max; } while (r - result + max > 4294967296);
    return result;
  };
  Random.prototype.double = function () {
    var hi = this.int(1 << 26), lo = this.int(1 << 27);
    return (hi * 134217728 + lo) / 9007199254740992;
  };

  // ---- Words --------------------------------------------------------------
  function unpackWords(packed) {
    var words = new Set(), prev = '', re = /(\d)([A-Z]+)/g, m;
    while ((m = re.exec(packed))) { prev = prev.slice(0, +m[1]) + m[2]; words.add(prev); }
    return words;
  }

  // ---- Game ---------------------------------------------------------------
  function tile(letter, trait) {
    return { letter: letter, trait: trait || 'normal', age: 0, unused: 0, grown: false, blocked: false };
  }

  function Game(seed, words, options) {
    this.seed = seed;
    this.words = words;
    this.strict = !!(options && options.strict);
    this.random = new Random(seed);
    this.grid = this.newBoard();
    this.turn = 0;
    this.entropy = 0;
    this.score = 0;
    this.flow = 0;
    this.history = [];
    this.over = null;
    this.past = [];
  }

  Game.prototype.letter = function () {
    var roll = this.random.int(TOTAL_WEIGHT);
    for (var i = 0; i < WEIGHTS.length; i++) {
      roll -= WEIGHTS[i][1];
      if (roll < 0) return WEIGHTS[i][0];
    }
    return 'E';
  };
  Game.prototype.elderLetter = function () {
    return ELDER_LETTERS[this.random.int(ELDER_LETTERS.length)];
  };

  // The app redraws a board with fewer than 12 words in it. No date up to the
  // end of 2036 needs that, so it is left out here.
  Game.prototype.newBoard = function () {
    var total = SIZE * SIZE, tiles = [], i, self = this;
    for (i = 0; i < Math.round(total * SPREADER); i++) tiles.push(tile(this.letter(), 'spreader'));
    for (i = 0; i < Math.round(total * FADING); i++) tiles.push(tile(this.letter(), 'fading'));
    for (i = 0; i < Math.round(total * ELDER); i++) tiles.push(tile(this.elderLetter(), 'elder'));
    while (tiles.length < total) tiles.push(tile(this.letter()));
    for (i = tiles.length; i > 1;) {
      var pos = this.random.int(i);
      i--;
      var swap = tiles[i]; tiles[i] = tiles[pos]; tiles[pos] = swap;
    }
    var isVowel = function (t) { return VOWELS.indexOf(t.letter) >= 0; };
    var vowels = tiles.filter(isVowel).length;
    for (; vowels < Math.round(total * 0.30); vowels++) {
      var consonants = [];
      tiles.forEach(function (t, n) { if (!isVowel(t)) consonants.push(n); });
      var at = consonants[self.random.int(consonants.length)];
      tiles[at].letter = VOWELS[self.random.int(VOWELS.length)];
    }
    return tiles;
  };

  Game.prototype.newTile = function () {
    var roll = this.random.double();
    if (roll < SPREADER) return tile(this.letter(), 'spreader');
    if (roll < SPREADER + FADING) return tile(this.letter(), 'fading');
    if (roll < SPREADER + FADING + ELDER) return tile(this.elderLetter(), 'elder');
    return tile(this.letter());
  };

  Game.prototype.usable = function (i) { var t = this.grid[i]; return !!t && !t.blocked; };

  Game.prototype.linked = function (a, b) {
    var dx = Math.abs(a % SIZE - b % SIZE), dy = Math.abs((a / SIZE | 0) - (b / SIZE | 0));
    if (dx + dy === 1) return true;
    if (this.strict || dx !== 1 || dy !== 1) return false;
    return this.grid[a].letter === '†' || this.grid[b].letter === '†';
  };
  Game.prototype.neighbours = function (i) {
    var out = [], x = i % SIZE, y = i / SIZE | 0;
    for (var ny = Math.max(0, y - 1); ny <= Math.min(SIZE - 1, y + 1); ny++) {
      for (var nx = Math.max(0, x - 1); nx <= Math.min(SIZE - 1, x + 1); nx++) {
        var n = ny * SIZE + nx;
        if (n !== i && this.usable(n) && this.linked(i, n)) out.push(n);
      }
    }
    return out;
  };

  // The dictionary word a path spells, or null. Wildcards try every vowel.
  Game.prototype.resolve = function (path) {
    if (path.length < 3) return null;
    var options = [''], self = this;
    path.forEach(function (i) {
      var letter = self.grid[i].letter, choices;
      if (isWild(letter)) choices = VOWELS;
      else choices = [self.strict ? letter : BASE[letter] || letter];
      var next = [];
      options.forEach(function (o) { choices.forEach(function (c) { next.push(o + c); }); });
      options = next;
    });
    for (var i = 0; i < options.length; i++) if (this.words.has(options[i])) return options[i];
    return null;
  };

  // A path on the board spelling what someone typed, or null.
  Game.prototype.findPath = function (typed) {
    var self = this;
    function fits(i, ch) {
      var l = self.grid[i].letter;
      return isWild(l) ? VOWELS.indexOf(ch) >= 0 : (BASE[l] || l) === ch;
    }
    function walk(path) {
      if (path.length === typed.length) return path;
      var from = path.length ? self.neighbours(path[path.length - 1]) : self.grid.map(function (_, i) { return i; });
      for (var n = 0; n < from.length; n++) {
        var i = from[n];
        if (!self.usable(i) || path.indexOf(i) >= 0 || !fits(i, typed[path.length])) continue;
        var found = walk(path.concat(i));
        if (found) return found;
      }
      return null;
    }
    return typed ? walk([]) : [];
  };

  Game.prototype.hasWord = function () {
    var self = this;
    function walk(path) {
      if (self.resolve(path)) return true;
      if (path.length === 7) return false;
      return self.neighbours(path[path.length - 1]).some(function (n) {
        return path.indexOf(n) < 0 && walk(path.concat(n));
      });
    }
    return this.grid.some(function (_, i) { return self.usable(i) && walk([i]); });
  };

  Game.prototype.multiplier = function () { return this.flow < 0.5 ? 1 : 0.5 + 1.5 * this.flow; };

  Game.prototype.wordScore = function (path) {
    var self = this, total = (path.length - 3) * 5;
    path.forEach(function (i) {
      var t = self.grid[i];
      // A grown §, Ñ, ® or £ is worth 4 in both of the app's value tables.
      total += Math.round(VALUES[t.letter] * MULTIPLIER[t.trait]);
      if (t.age >= 1) total += 5;
      if (t.trait === 'fading' && t.unused >= FADING_TURNS - 1) total += 15;
      if (t.trait === 'spreader') total += 10;
    });
    return Math.round(total * this.multiplier());
  };

  Game.prototype.snapshot = function () {
    return { grid: this.grid.map(function (t) { return t && Object.assign({}, t); }), turn: this.turn,
      entropy: this.entropy, score: this.score, flow: this.flow, history: this.history.slice(), over: this.over };
  };

  Game.prototype.submit = function (path) {
    var word = this.over ? null : this.resolve(path);
    if (!word) return null;
    this.past.push(this.snapshot());
    if (this.past.length > 10) this.past.shift();
    var score = this.wordScore(path), self = this, i, t;
    this.score += score;
    this.flow = Math.min(1, this.flow + 0.25);
    this.history.push({ word: word, score: score });
    path.forEach(function (p) { self.grid[p] = null; });

    // End of turn. New letters land first, then everything ages.
    var fresh = [], faded = [], grown = [], choked = 0;
    for (i = 0; i < this.grid.length; i++) if (!this.grid[i]) { this.grid[i] = this.newTile(); fresh.push(i); }
    this.grid.forEach(function (t) { if (!t.blocked) { t.age++; t.unused++; } });
    // The board is always full here, so a spreader never has room to copy
    // itself: each one adds entropy instead.
    this.grid.forEach(function (t) { if (t.trait === 'spreader' && t.unused >= 1) choked++; });
    for (i = 0; i < this.grid.length; i++) {
      t = this.grid[i];
      if (t.trait === 'fading' && t.unused >= FADING_TURNS) {
        // The app makes a void here and clears it in the same step, so the
        // square is empty until the next word lands.
        this.grid[i] = null;
        faded.push(i);
      } else if (t.trait === 'elder' && !t.grown && t.unused >= ELDER_TURNS) {
        t.letter = GROWN[t.letter];
        t.grown = true;
        grown.push(i);
      }
    }
    this.turn++;
    this.entropy = Math.min(MAX_ENTROPY, this.entropy + choked * ENTROPY_PER_SPREADER + faded.length * ENTROPY_PER_VOID);
    if (this.entropy >= MAX_ENTROPY) this.over = 'entropy';
    else if (!this.hasWord()) this.over = 'words';
    return { word: word, score: score, fresh: fresh, faded: faded, grown: grown, choked: choked };
  };

  Game.prototype.undo = function () {
    var last = this.past.pop();
    if (last) Object.assign(this, last);
    return !!last;
  };

  Game.prototype.save = function () {
    var s = this.snapshot();
    s.seed = this.seed; s.random = String(this.random.state); s.past = this.past;
    return s;
  };
  Game.load = function (saved, words, options) {
    var g = new Game(saved.seed, words, options);
    ['grid', 'turn', 'entropy', 'score', 'flow', 'history', 'over', 'past'].forEach(function (k) { g[k] = saved[k]; });
    g.random = new Random(0, saved.random);
    return g;
  };

  Game.prototype.shareText = function (url) {
    var out = 'Lexicon Daily #' + this.seed + '\nScore ' + this.score + ' · ' + this.history.length + ' words\n\n';
    var marks = { normal: '🟦', spreader: '🌿', fading: '🍂', elder: '🪨' };
    this.grid.forEach(function (t, i) {
      out += !t ? '⬜' : t.grown ? '✨' : marks[t.trait];
      if (i % SIZE === SIZE - 1) out += '\n';
    });
    return out + 'Play at ' + url;
  };

  var api = { Game: Game, Random: Random, unpackWords: unpackWords, SIZE: SIZE, BASE: BASE, isWild: isWild,
    FADING_TURNS: FADING_TURNS, ELDER_TURNS: ELDER_TURNS };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.Lexicon = api;
})(this);
