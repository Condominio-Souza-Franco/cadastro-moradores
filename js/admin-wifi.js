// ==========================================
// WI-FI DA PORTARIA (home do admin)
// ==========================================
// Seção recolhível na página inicial (fechada por padrão, layout de "Últimas alterações cadastrais"),
// com o nome da rede, a senha e o QR code (js/qrcode-wifi.js) à mostra quando aberta. "Editar" troca os textos por campos; o QR code acompanha o que é digitado, e "Salvar"
// grava no servidor (fbSalvarWifi). Os mesmos dois textos aparecem no Kit de Boas-vindas (kit.html),
// com o QR code gerado do mesmo jeito, então a troca vale para os dois lugares.
// Quem vê: autorização "wifi"; quem edita: "wifiEscrever" (Síndico e Conselho, por padrão). As duas
// ficam na tabela de Membros > Autorizações e o backend (wifi.gs) confere de novo ao salvar.
// "Imprimir cartaz" monta uma folha com o QR code grande, para colar na parede.
(function() {
  var escaparHtml = window.Utils.escaparHtml;
  var atual = null;      // { rede, senha, atualizadoEm, atualizadoPor, podeEditar }
  var editando = false;
  var carregando = false;

  function $(id) { return document.getElementById(id); }

  function pode(chave) { return !window.AdminPermissoes || window.AdminPermissoes.pode(chave); }

  function setStatus(texto, tipo) {
    var el = $("statusWifi");
    if (!el) return;
    el.className = "status" + (tipo ? " " + tipo : "");
    el.textContent = texto || "";
  }

  function desenharQr(rede, senha) {
    var caixa = $("qrWifiAdmin");
    if (!caixa) return;
    caixa.innerHTML = rede && senha ? window.QrWifi.svg(window.QrWifi.textoWifi(rede, senha), { rotulo: "QR code para conectar ao Wi-Fi " + rede }) : "";
    caixa.classList.toggle("vazio", !(rede && senha));
  }

  function textoAtualizado(r) {
    if (!r.atualizadoEm) return "";
    var d = new Date(r.atualizadoEm);
    if (isNaN(d)) return "";
    function z(n) { return (n < 10 ? "0" : "") + n; }
    return "Alterado em " + z(d.getDate()) + "/" + z(d.getMonth() + 1) + "/" + d.getFullYear() + (r.atualizadoPor ? " por " + r.atualizadoPor : "");
  }

  function renderizar() {
    var cartao = $("cartaoWifi");
    if (!cartao) return;
    var semVer = !pode("wifi");
    cartao.classList.toggle("sem-autorizacao-wifi", semVer);
    if (semVer) {
      $("conteudoWifi").hidden = true;
      $("acoesWifi").hidden = true;
      setStatus("Seu cargo não tem autorização para ver o Wi-Fi da portaria.", "");
      return;
    }
    if (!atual) return;
    $("conteudoWifi").hidden = false;
    $("acoesWifi").hidden = false;
    $("textosWifi").hidden = editando;
    $("formWifi").hidden = !editando;
    $("acoesWifiLeitura").hidden = editando;
    $("acoesWifiEdicao").hidden = !editando;
    if (!editando) {
      $("redeWifiTexto").textContent = atual.rede;
      $("senhaWifiTexto").textContent = atual.senha;
      $("atualizadoWifi").textContent = textoAtualizado(atual);
      desenharQr(atual.rede, atual.senha);
    }
    var podeEditar = atual.podeEditar !== false && pode("wifiEscrever");
    var editar = $("btnEditarWifi");
    editar.disabled = !podeEditar;
    editar.classList.toggle("sem-autorizacao", !podeEditar);
    editar.title = podeEditar ? "" : "Seu cargo não tem autorização para editar o Wi-Fi";
  }

  function carregar() {
    if (carregando || !$("cartaoWifi")) return;
    if (!pode("wifi")) { renderizar(); return; }
    carregando = true;
    if (!atual) setStatus("Carregando", "carregando");
    DataService.obterWifi()
      .then(function(r) {
        if (!r || !r.sucesso) throw new Error((r && r.mensagem) || "Não foi possível carregar o Wi-Fi.");
        atual = r;
        if (!editando) setStatus("", "");
        renderizar();
      })
      .catch(function(erro) { setStatus((erro && erro.message) || "Não foi possível carregar o Wi-Fi.", "erro"); })
      .then(function() { carregando = false; });
  }

  function abrirEdicao() {
    if (!atual) return;
    editando = true;
    $("redeWifiCampo").value = atual.rede;
    $("senhaWifiCampo").value = atual.senha;
    setStatus("", "");
    renderizar();
    $("redeWifiCampo").focus();
  }

  function fecharEdicao() {
    editando = false;
    setStatus("", "");
    renderizar();
  }

  // Mesmas regras do backend: os dois campos obrigatórios; senha WPA2 de 8 a 63 caracteres.
  function validar(rede, senha) {
    var faltando = [];
    if (!rede) faltando.push("Nome da rede");
    if (!senha) faltando.push("Senha");
    if (faltando.length) return "Preencha o campo obrigatório: " + faltando.join(" e ") + ".";
    if (rede.length > 32) return "O nome da rede pode ter no máximo 32 caracteres.";
    if (senha.length < 8 || senha.length > 63) return "A senha do Wi-Fi precisa ter de 8 a 63 caracteres.";
    return "";
  }

  function gravar(dados) {
    return DataService.salvarWifi(dados).then(function(r) {
      if (!r || !r.sucesso) throw new Error((r && r.mensagem) || "Não foi possível salvar.");
      atual = r;
      return r;
    });
  }

  function salvar(e) {
    if (e) e.preventDefault();
    var rede = $("redeWifiCampo").value.trim();
    var senha = $("senhaWifiCampo").value;
    var erro = validar(rede, senha);
    if (erro) {
      setStatus(erro, "erro");
      (!rede ? $("redeWifiCampo") : $("senhaWifiCampo")).focus();
      return;
    }
    if (rede === atual.rede && senha === atual.senha) { fecharEdicao(); setStatus("Nada mudou.", ""); return; }
    var anterior = { rede: atual.rede, senha: atual.senha };
    $("btnSalvarWifi").disabled = true;
    if (window.setOverlayAdmin) window.setOverlayAdmin(true, "Aguarde: salvando o Wi-Fi");
    gravar({ rede: rede, senha: senha })
      .then(function() {
        editando = false;
        renderizar();
        setStatus("Salvo. O Kit de Boas-vindas já mostra o novo nome, a nova senha e o novo QR code.", "ok");
        if (window.Desfazer) window.Desfazer.mostrar({
          texto: "Wi-Fi salvo",
          reverter: function() {
            return gravar(anterior).then(function() {
              renderizar();
              setStatus("Alteração desfeita. O Wi-Fi anterior voltou a valer.", "ok");
            });
          }
        });
      })
      .catch(function(err) { setStatus((err && err.message) || "Não foi possível salvar.", "erro"); })
      .then(function() {
        $("btnSalvarWifi").disabled = false;
        if (window.setOverlayAdmin) window.setOverlayAdmin(false);
      });
  }

  // Folha para colar na portaria: impressa por um iframe escondido, sem abrir aba nova.
  function imprimir() {
    if (!atual) return;
    var qr = window.QrWifi.svg(window.QrWifi.textoWifi(atual.rede, atual.senha), { rotulo: "QR code do Wi-Fi" });
    var html = '<!DOCTYPE html><html lang="pt-BR"><head><meta charset="UTF-8"><title>Wi-Fi da portaria</title><style>' +
      "@page{size:A4;margin:18mm}body{font-family:'Segoe UI',Tahoma,Arial,sans-serif;color:#243447;text-align:center;margin:0}" +
      "h1{font-size:30pt;margin:0 0 4mm}p{font-size:14pt;margin:0 0 8mm;color:#43566b}" +
      ".qr svg{width:120mm;height:120mm}.dados{margin:6mm auto 0}.dados div{margin-top:5mm}" +
      ".dados b{display:block;font-size:13pt;color:#5f7287;font-weight:600}" +
      ".dados span{display:block;font-family:Consolas,'Courier New',monospace;font-size:28pt;font-weight:700;line-height:1.2;overflow-wrap:anywhere}</style></head><body>" +
      "<h1>Wi-Fi da portaria</h1><p>Aponte a câmera do celular para o código e toque em conectar.</p>" +
      '<div class="qr">' + qr + '</div><div class="dados"><div><b>Rede</b><span>' + escaparHtml(atual.rede) + "</span></div>" +
      "<div><b>Senha</b><span>" + escaparHtml(atual.senha) + "</span></div></div></body></html>";
    var antigo = $("iframeImpressaoWifi");
    if (antigo) antigo.parentNode.removeChild(antigo);
    var frame = document.createElement("iframe");
    frame.id = "iframeImpressaoWifi";
    frame.setAttribute("aria-hidden", "true");
    frame.style.cssText = "position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden";
    document.body.appendChild(frame);
    var doc = frame.contentWindow.document;
    doc.open(); doc.write(html); doc.close();
    setTimeout(function() { frame.contentWindow.focus(); frame.contentWindow.print(); }, 150);
  }

  document.addEventListener("DOMContentLoaded", function() {
    if (!$("cartaoWifi")) return;
    $("btnEditarWifi").addEventListener("click", abrirEdicao);
    $("btnImprimirWifi").addEventListener("click", imprimir);
    $("btnCancelarWifi").addEventListener("click", fecharEdicao);
    $("formWifi").addEventListener("submit", salvar);
    // O QR code acompanha o que está sendo digitado (prévia antes de salvar).
    ["redeWifiCampo", "senhaWifiCampo"].forEach(function(id) {
      $(id).addEventListener("input", function() { setStatus("", ""); desenharQr($("redeWifiCampo").value.trim(), $("senhaWifiCampo").value); });
    });
  });
  window.addEventListener("admin-auth-success", carregar);
  // Revalidação em segundo plano do cache (DataService) trouxe dados novos: redesenha, menos durante a edição.
  window.addEventListener("dados-admin-atualizados", function(e) {
    if (e.detail && e.detail.nome === "obterWifi" && !editando) { atual = null; carregar(); }
  });
})();
