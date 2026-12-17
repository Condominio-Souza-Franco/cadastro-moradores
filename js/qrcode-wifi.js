// ==========================================
// QR CODE DO WI-FI (gerado no navegador, sem biblioteca externa)
// ==========================================
// O site não usa dependências (sem npm, sem CDN), então o QR code é montado aqui mesmo: modo byte
// (UTF-8), correção de erro nível M (aguenta ~15% do código sujo ou riscado, bom para papel colado na
// portaria), versões 1 a 10 (até ~210 bytes, sobra para qualquer nome + senha de Wi-Fi).
// O texto segue o padrão que Android e iPhone reconhecem pela câmera ("Conectar à rede"):
//   WIFI:T:WPA;S:<nome>;P:<senha>;;   com \ ; , : " escapados por barra invertida.
// A saída é um SVG (fica nítido em qualquer tamanho, inclusive impresso).
// Uso: window.QrWifi.textoWifi(rede, senha) e window.QrWifi.svg(texto, { tamanho: 220 }).
(function() {
  // Nível M. Por versão: [codewords de correção por bloco, blocos do grupo 1, dados por bloco do grupo 1,
  // blocos do grupo 2, dados por bloco do grupo 2] (tabela da norma ISO/IEC 18004).
  var BLOCOS_M = [null,
    [10, 1, 16, 0, 0], [16, 1, 28, 0, 0], [26, 1, 44, 0, 0], [18, 2, 32, 0, 0], [24, 2, 43, 0, 0],
    [16, 4, 27, 0, 0], [18, 4, 31, 0, 0], [22, 2, 38, 2, 39], [22, 3, 36, 2, 37], [26, 4, 43, 1, 44]];
  var ALINHAMENTO = [null, [], [6, 18], [6, 22], [6, 26], [6, 30], [6, 34], [6, 22, 38], [6, 24, 42], [6, 26, 46], [6, 28, 50]];

  // ---- Reed-Solomon em GF(256), polinômio 0x11D ----
  var EXP = [], LOG = [];
  (function() {
    var x = 1;
    for (var i = 0; i < 255; i++) { EXP[i] = x; LOG[x] = i; x <<= 1; if (x & 0x100) x ^= 0x11D; }
    for (i = 255; i < 512; i++) EXP[i] = EXP[i - 255];
  })();
  function mult(a, b) { return a && b ? EXP[LOG[a] + LOG[b]] : 0; }

  function gerador(grau) {
    var g = [1];
    for (var i = 0; i < grau; i++) {
      var novo = [];
      for (var j = 0; j <= g.length; j++) novo[j] = (j < g.length ? g[j] : 0) ^ (j > 0 ? mult(g[j - 1], EXP[i]) : 0);
      g = novo;
    }
    return g; // coeficientes do maior grau para o menor; g[0] = 1
  }

  function correcao(dados, grau) {
    var g = gerador(grau), resto = dados.slice();
    for (var i = 0; i < grau; i++) resto.push(0);
    for (i = 0; i < dados.length; i++) {
      var c = resto[i];
      if (c) for (var j = 1; j < g.length; j++) resto[i + j] ^= mult(g[j], c);
    }
    return resto.slice(dados.length);
  }

  function utf8(texto) {
    var s = unescape(encodeURIComponent(texto)), r = [];
    for (var i = 0; i < s.length; i++) r.push(s.charCodeAt(i));
    return r;
  }

  function capacidade(v) { var b = BLOCOS_M[v]; return b[1] * b[2] + b[3] * b[4]; }

  // Bits de dados -> codewords (com terminador e enchimento) -> blocos intercalados com a correção.
  function codewords(bytes, v) {
    var bits = [];
    function por(valor, n) { for (var i = n - 1; i >= 0; i--) bits.push((valor >>> i) & 1); }
    por(4, 4); // modo byte
    por(bytes.length, v < 10 ? 8 : 16);
    bytes.forEach(function(b) { por(b, 8); });
    var total = capacidade(v) * 8;
    for (var t = 0; t < 4 && bits.length < total; t++) bits.push(0);
    while (bits.length % 8) bits.push(0);
    var dados = [];
    for (var i = 0; i < bits.length; i += 8) {
      var byte = 0;
      for (var k = 0; k < 8; k++) byte = (byte << 1) | bits[i + k];
      dados.push(byte);
    }
    for (var p = 0; dados.length < capacidade(v); p++) dados.push(p % 2 ? 0x11 : 0xEC);

    var b = BLOCOS_M[v], blocos = [], pos = 0;
    for (i = 0; i < b[1] + b[3]; i++) {
      var tam = i < b[1] ? b[2] : b[4];
      var bloco = dados.slice(pos, pos + tam);
      pos += tam;
      blocos.push({ dados: bloco, ec: correcao(bloco, b[0]) });
    }
    var saida = [], maior = Math.max(b[2], b[4]);
    for (i = 0; i < maior; i++) blocos.forEach(function(bl) { if (i < bl.dados.length) saida.push(bl.dados[i]); });
    for (i = 0; i < b[0]; i++) blocos.forEach(function(bl) { saida.push(bl.ec[i]); });
    return saida;
  }

  // ---- Matriz ----
  function Matriz(v) {
    this.v = v;
    this.n = v * 4 + 17;
    this.m = [];   // true = escuro
    this.fixo = []; // módulos de padrão (não recebem dados nem máscara)
    for (var y = 0; y < this.n; y++) { this.m.push([]); this.fixo.push([]); for (var x = 0; x < this.n; x++) { this.m[y].push(false); this.fixo[y].push(false); } }
  }
  Matriz.prototype.marcar = function(x, y, escuro) { this.m[y][x] = !!escuro; this.fixo[y][x] = true; };

  Matriz.prototype.padroes = function() {
    var n = this.n, self = this, i;
    for (i = 0; i < n; i++) { this.marcar(6, i, i % 2 === 0); this.marcar(i, 6, i % 2 === 0); } // linhas de tempo
    function localizador(cx, cy) {
      for (var dy = -4; dy <= 4; dy++) for (var dx = -4; dx <= 4; dx++) {
        var x = cx + dx, y = cy + dy;
        if (x < 0 || y < 0 || x >= n || y >= n) continue;
        var d = Math.max(Math.abs(dx), Math.abs(dy));
        self.marcar(x, y, d !== 2 && d !== 4);
      }
    }
    localizador(3, 3); localizador(n - 4, 3); localizador(3, n - 4);
    var pos = ALINHAMENTO[this.v], ult = pos.length - 1;
    for (i = 0; i < pos.length; i++) for (var j = 0; j < pos.length; j++) {
      if ((i === 0 && j === 0) || (i === 0 && j === ult) || (i === ult && j === 0)) continue;
      for (var dy = -2; dy <= 2; dy++) for (var dx = -2; dx <= 2; dx++) this.marcar(pos[i] + dx, pos[j] + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
    }
    this.formato(0); // reserva a área (os bits certos entram depois da máscara)
    if (this.v >= 7) {
      var resto = this.v;
      for (i = 0; i < 12; i++) resto = (resto << 1) ^ ((resto >>> 11) * 0x1F25);
      var bits = (this.v << 12) | resto;
      for (i = 0; i < 18; i++) {
        var bit = (bits >>> i) & 1, a = n - 11 + (i % 3), b = Math.floor(i / 3);
        this.marcar(a, b, bit); this.marcar(b, a, bit);
      }
    }
  };

  // Nível M = 00; 15 bits com BCH e a máscara fixa 0x5412.
  Matriz.prototype.formato = function(mascara) {
    var dado = mascara, resto = dado, n = this.n, i;
    for (i = 0; i < 10; i++) resto = (resto << 1) ^ ((resto >>> 9) * 0x537);
    var bits = ((dado << 10) | resto) ^ 0x5412;
    function b(k) { return (bits >>> k) & 1; }
    for (i = 0; i <= 5; i++) this.marcar(8, i, b(i));
    this.marcar(8, 7, b(6)); this.marcar(8, 8, b(7)); this.marcar(7, 8, b(8));
    for (i = 9; i < 15; i++) this.marcar(14 - i, 8, b(i));
    for (i = 0; i < 8; i++) this.marcar(n - 1 - i, 8, b(i));
    for (i = 8; i < 15; i++) this.marcar(8, n - 15 + i, b(i));
    this.marcar(8, n - 8, 1); // módulo escuro fixo
  };

  Matriz.prototype.dados = function(cw) {
    var n = this.n, i = 0, total = cw.length * 8;
    for (var dir = n - 1; dir >= 1; dir -= 2) {
      if (dir === 6) dir = 5;
      for (var vert = 0; vert < n; vert++) for (var j = 0; j < 2; j++) {
        var x = dir - j, subindo = ((dir + 1) & 2) === 0, y = subindo ? n - 1 - vert : vert;
        if (this.fixo[y][x]) continue;
        this.m[y][x] = i < total ? ((cw[i >>> 3] >>> (7 - (i & 7))) & 1) === 1 : false;
        i++;
      }
    }
  };

  function regraMascara(k, x, y) {
    switch (k) {
      case 0: return (x + y) % 2 === 0;
      case 1: return y % 2 === 0;
      case 2: return x % 3 === 0;
      case 3: return (x + y) % 3 === 0;
      case 4: return (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0;
      case 5: return (x * y) % 2 + (x * y) % 3 === 0;
      case 6: return ((x * y) % 2 + (x * y) % 3) % 2 === 0;
      default: return ((x + y) % 2 + (x * y) % 3) % 2 === 0;
    }
  }
  Matriz.prototype.mascarar = function(k) {
    for (var y = 0; y < this.n; y++) for (var x = 0; x < this.n; x++) if (!this.fixo[y][x] && regraMascara(k, x, y)) this.m[y][x] = !this.m[y][x];
  };

  // Penalidade da norma: sequências longas, blocos 2x2, padrões parecidos com o localizador e
  // desequilíbrio claro/escuro. A máscara com menor penalidade é a que a câmera lê melhor.
  Matriz.prototype.penalidade = function() {
    var n = this.n, m = this.m, p = 0, x, y, escuros = 0;
    function linha(get) {
      var pts = 0, run = 1, seq = [];
      for (var i = 0; i < n; i++) {
        seq.push(get(i) ? 1 : 0);
        if (i > 0 && get(i) === get(i - 1)) { run++; if (run === 5) pts += 3; else if (run > 5) pts++; } else run = 1;
      }
      var s = seq.join("");
      [/(?=10111010000)/g, /(?=00001011101)/g].forEach(function(re) { var c = s.match(re); if (c) pts += 40 * c.length; });
      return pts;
    }
    for (y = 0; y < n; y++) p += linha(function(i) { return m[y][i]; });
    for (x = 0; x < n; x++) p += linha(function(i) { return m[i][x]; });
    for (y = 0; y < n - 1; y++) for (x = 0; x < n - 1; x++) {
      var c = m[y][x];
      if (c === m[y][x + 1] && c === m[y + 1][x] && c === m[y + 1][x + 1]) p += 3;
    }
    for (y = 0; y < n; y++) for (x = 0; x < n; x++) if (m[y][x]) escuros++;
    p += Math.floor(Math.abs(escuros * 20 - n * n * 10) / (n * n)) * 10;
    return p;
  };

  // Matriz final (array de linhas de true/false) ou null se o texto não couber na versão 10.
  function gerar(texto) {
    var bytes = utf8(texto), v;
    for (v = 1; v <= 10; v++) if (bytes.length + (v < 10 ? 2 : 3) <= capacidade(v)) break;
    if (v > 10) return null;
    var cw = codewords(bytes, v);
    var melhor = null, menor = Infinity;
    for (var k = 0; k < 8; k++) {
      var mat = new Matriz(v);
      mat.padroes();
      mat.dados(cw);
      mat.mascarar(k);
      mat.formato(k);
      var pen = mat.penalidade();
      if (pen < menor) { menor = pen; melhor = mat; }
    }
    return melhor.m;
  }

  function svg(texto, opcoes) {
    opcoes = opcoes || {};
    var m = gerar(texto);
    if (!m) return "";
    var borda = 4, n = m.length, total = n + borda * 2, caminho = "";
    for (var y = 0; y < n; y++) for (var x = 0; x < n; x++) if (m[y][x]) caminho += "M" + (x + borda) + " " + (y + borda) + "h1v1h-1z";
    var tam = opcoes.tamanho ? ' width="' + opcoes.tamanho + '" height="' + opcoes.tamanho + '"' : "";
    return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + total + " " + total + '"' + tam +
      ' shape-rendering="crispEdges" role="img" aria-label="' + escaparAtributo(opcoes.rotulo || "QR code") + '">' +
      '<rect width="' + total + '" height="' + total + '" fill="#fff"/><path d="' + caminho + '" fill="#000"/></svg>';
  }

  function escaparAtributo(t) {
    return String(t).replace(/[&<>"']/g, function(c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; });
  }

  function escaparCampo(t) { return String(t == null ? "" : t).replace(/([\\;,:"])/g, "\\$1"); }
  function textoWifi(rede, senha) {
    return "WIFI:T:WPA;S:" + escaparCampo(rede) + ";P:" + escaparCampo(senha) + ";;";
  }

  window.QrWifi = { gerar: gerar, svg: svg, textoWifi: textoWifi };
})();
