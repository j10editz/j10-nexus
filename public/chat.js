// J10 website chat. Adds one chat button to the page. Nothing else on the page is read or changed.
(function () {
  var script = document.currentScript;
  var id = script && script.getAttribute("data-j10");
  if (!id || window.__j10chat) return;
  window.__j10chat = true;
  var origin = new URL(script.src).origin;
  var chat = "/chat/" + encodeURIComponent(id);

  function start() {
    var host = document.createElement("div");
    host.style.cssText = "all:initial";
    var root = host.attachShadow({ mode: "open" });
    var style = document.createElement("style");
    style.textContent =
      "button{position:fixed;right:20px;bottom:20px;z-index:2147483000;display:grid;place-items:center;width:58px;height:58px;padding:0;border:0;border-radius:50%;background:#1b1526;color:#fff;box-shadow:0 8px 28px #0005;cursor:pointer}" +
      "button:focus-visible{outline:3px solid #6b4fc4;outline-offset:3px}" +
      "iframe{position:fixed;right:20px;bottom:20px;z-index:2147483001;width:380px;height:min(620px,calc(100dvh - 40px));border:0;border-radius:20px;background:#fff;box-shadow:0 20px 70px #0006}" +
      "[hidden]{display:none!important}" +
      "@media(max-width:480px){iframe{inset:0;width:100%;height:100%;border-radius:0}}";
    var button = document.createElement("button");
    button.type = "button";
    button.setAttribute("aria-label", "Open chat");
    button.innerHTML = '<svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7.9 20A9 9 0 1 0 4 16.1L2 22Z"/></svg>';
    root.append(style, button);
    document.body.appendChild(host);

    var frame = null;
    function close() {
      frame.hidden = true;
      button.hidden = false;
      button.focus();
    }
    button.addEventListener("click", function () {
      if (!frame) {
        frame = document.createElement("iframe");
        frame.title = "Chat";
        frame.src = origin + chat;
        root.appendChild(frame);
      }
      frame.hidden = false;
      button.hidden = true;
      frame.focus();
    });
    window.addEventListener("message", function (event) {
      if (frame && event.source === frame.contentWindow && event.data === "j10-chat-close") close();
    });
  }

  // When the business switches the chat off, the button disappears without touching the website.
  fetch(origin + "/api" + chat).then(function (response) {
    if (!response.ok) return;
    if (document.body) start();
    else document.addEventListener("DOMContentLoaded", start);
  }).catch(function () {});
})();
