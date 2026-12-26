(function() {
  var THRESHOLD = 10 * 1024 * 1024;
  var LOGO_SRC = "/echoza-logo.svg";
  var THEMES = {
    light: {
      card: "#FBF6EA",
      border: "#241F18",
      input: "#F7F1E3",
      text: "#6E6455",
      accent: "#B3341C",
      shadowSm: "2px 2px 0 #241F18",
      shadowMd: "4px 4px 0 #241F18"
    },
    dark: {
      card: "#1D1913",
      border: "#3A3227",
      input: "#191510",
      text: "#A99D88",
      accent: "#E2683F",
      shadowSm: "2px 2px 0 #050403",
      shadowMd: "4px 4px 0 #050403"
    }
  };
  var overlay = null;
  var logoEl = null;
  var textEl = null;
  var barOuter = null;
  var barInner = null;

  function currentTheme() {
    try {
      if (localStorage.getItem("echoza-theme") === "dark") return THEMES.dark;
    } catch (e) {}
    return THEMES.light;
  }

  function ensureOverlay() {
    if (overlay) return;
    overlay = document.createElement("div");
    overlay.id = "echoza-upload-overlay";
    overlay.style.cssText = "position:fixed;right:20px;bottom:20px;z-index:99999;display:none;align-items:center;gap:12px;max-width:min(340px,calc(100vw - 24px));box-sizing:border-box;padding:14px 16px;border-style:solid;border-width:2px;border-radius:10px;pointer-events:none;";
    logoEl = document.createElement("img");
    logoEl.src = LOGO_SRC;
    logoEl.alt = "";
    logoEl.setAttribute("aria-hidden", "true");
    logoEl.style.cssText = "width:34px;height:34px;object-fit:contain;flex-shrink:0;display:block;";
    var content = document.createElement("div");
    content.style.cssText = "display:flex;flex-direction:column;gap:8px;min-width:0;flex:1;";
    textEl = document.createElement("p");
    textEl.style.cssText = "margin:0;font-size:13px;letter-spacing:0.4px;line-height:1.3;word-break:break-word;text-align:left;animation:echoza-upload-pulse 1.6s ease-in-out infinite;";
    barOuter = document.createElement("div");
    barOuter.style.cssText = "width:168px;max-width:100%;height:12px;padding:2px;box-sizing:border-box;border-style:solid;border-width:2px;border-radius:9999px;overflow:hidden;";
    barInner = document.createElement("div");
    barInner.style.cssText = "height:100%;width:0%;border-radius:9999px;";
    barOuter.appendChild(barInner);
    content.appendChild(textEl);
    content.appendChild(barOuter);
    overlay.appendChild(logoEl);
    overlay.appendChild(content);
    var style = document.createElement("style");
    style.textContent = "@keyframes echoza-upload-pulse{0%,100%{opacity:0.4}50%{opacity:1}}@keyframes echoza-upload-indet{from{width:0%}to{width:100%}}@media (max-width:480px){#echoza-upload-overlay{left:12px !important;right:12px !important;bottom:12px !important;max-width:none !important;}}";
    document.head.appendChild(style);
    document.body.appendChild(overlay);
  }

  function applyTheme() {
    var t = currentTheme();
    overlay.style.backgroundColor = t.card;
    overlay.style.borderColor = t.border;
    overlay.style.boxShadow = t.shadowMd;
    overlay.style.fontFamily = "'Chillax', -apple-system, BlinkMacSystemFont, sans-serif";
    textEl.style.color = t.text;
    barOuter.style.borderColor = t.border;
    barOuter.style.backgroundColor = t.input;
    barOuter.style.boxShadow = t.shadowSm;
    barInner.style.backgroundColor = t.accent;
  }

  function show(text) {
    ensureOverlay();
    applyTheme();
    textEl.textContent = text;
    barInner.style.transition = "none";
    barInner.style.width = "0%";
    barInner.style.animation = "none";
    void barInner.offsetWidth;
    barInner.style.animation = "echoza-upload-indet 0.9s cubic-bezier(0.22, 1, 0.36, 1) infinite";
    overlay.style.display = "flex";
  }

  function setProgress(ratio) {
    if (!barInner) return;
    var pct = Math.max(0, Math.min(100, Math.round(ratio * 100)));
    if (pct <= 0) {
      barInner.style.transition = "none";
      barInner.style.animation = "none";
      barInner.style.width = "0%";
      void barInner.offsetWidth;
      barInner.style.animation = "echoza-upload-indet 0.9s cubic-bezier(0.22, 1, 0.36, 1) infinite";
      return;
    }
    barInner.style.animation = "none";
    barInner.style.transition = "width 0.15s linear";
    barInner.style.width = pct + "%";
  }

  function setText(text) {
    if (textEl) textEl.textContent = text;
  }

  function hide() {
    if (overlay) overlay.style.display = "none";
  }

  function decodeBase64(dataUrl) {
    var comma = dataUrl.indexOf(",");
    var b64 = comma >= 0 ? dataUrl.slice(comma + 1) : dataUrl;
    var bin = atob(b64);
    var len = bin.length;
    var bytes = new Uint8Array(len);
    for (var i = 0; i < len; i++) bytes[i] = bin.charCodeAt(i);
    return bytes;
  }

  function newUploadId() {
    try {
      if (window.crypto && typeof window.crypto.randomUUID === "function") return window.crypto.randomUUID();
    } catch (e) {}
    return "u-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 12);
  }

  var origFetch = window.fetch ? window.fetch.bind(window) : null;
  if (!origFetch) return;

  window.fetch = function(input, init) {
    try {
      var url = typeof input === "string" ? input : input && input.url || "";
      var method = (init && init.method || input && input.method || "GET").toUpperCase();
      if (method !== "POST" || !/\/api\/uploads(\?|$)/.test(url)) {
        return origFetch(input, init);
      }
      var body = init && init.body;
      if (typeof body !== "string") return origFetch(input, init);
      var payload;
      try {
        payload = JSON.parse(body);
      } catch (e) {
        return origFetch(input, init);
      }
      var data = payload && payload.data;
      if (typeof data !== "string" || !data) return origFetch(input, init);
      var metaMatch = /^data:([^;,]+)/.exec(data);
      var mime = payload.mime || metaMatch && metaMatch[1] || "application/octet-stream";
      var bytes = decodeBase64(data);
      var blob = new Blob([bytes], { type: mime });
      var fileName = payload.name || "file";

      if (blob.size <= THRESHOLD) {
        show("uploading " + fileName + "...");
        return origFetch(input, init).then(
          function(res) {
            hide();
            return res;
          },
          function(err) {
            hide();
            throw err;
          }
        );
      }

      var jobId = newUploadId();
      return new Promise(function(resolve, reject) {
        var pollTimer = null;
        var stopped = false;

        function stopPolling() {
          stopped = true;
          if (pollTimer) {
            clearInterval(pollTimer);
            pollTimer = null;
          }
        }

        function startPolling() {
          stopped = false;
          function tick() {
            if (stopped) return;
            origFetch("/api/files/progress/" + encodeURIComponent(jobId), {
              credentials: "same-origin",
              cache: "no-store"
            }).then(function(r) {
              return r.ok ? r.json() : null;
            }).then(function(p) {
              if (!p || stopped) return;
              if (p.stage === "compressing") {
                if (typeof p.percent === "number") {
                  setProgress(p.percent / 100);
                  setText("compressing " + fileName + "... " + p.percent + "%");
                } else {
                  setProgress(0);
                  setText("compressing " + fileName + "...");
                }
              } else if (p.stage === "saving") {
                if (typeof p.percent === "number") {
                  setProgress(p.percent / 100);
                  setText("saving " + fileName + "... " + p.percent + "%");
                } else {
                  setProgress(0);
                  setText("saving " + fileName + "...");
                }
              } else if (p.stage === "receiving") {
                setProgress(0);
                setText("preparing " + fileName + "...");
              }
            }).catch(function() {});
          }
          tick();
          pollTimer = setInterval(tick, 400);
        }

        show("uploading " + fileName + "... 0%");
        var xhr = new XMLHttpRequest();
        xhr.open("POST", "/api/files/upload", true);
        xhr.withCredentials = true;
        xhr.setRequestHeader("Content-Type", "application/octet-stream");
        xhr.setRequestHeader("X-File-Name", encodeURIComponent(fileName));
        xhr.setRequestHeader("X-File-Type", mime);
        xhr.setRequestHeader("X-Upload-Id", jobId);
        xhr.upload.onprogress = function(e) {
          if (e.lengthComputable) {
            var r = e.loaded / e.total;
            setProgress(r);
            setText("uploading " + fileName + "... " + Math.round(r * 100) + "%");
          }
        };
        xhr.upload.onload = function() {
          setProgress(0);
          setText("compressing " + fileName + "...");
          startPolling();
        };
        xhr.onload = function() {
          stopPolling();
          hide();
          resolve(
            new Response(xhr.responseText, {
              status: xhr.status,
              headers: { "Content-Type": "application/json" }
            })
          );
        };
        xhr.onerror = function() {
          stopPolling();
          hide();
          reject(new TypeError("Upload failed"));
        };
        xhr.onabort = function() {
          stopPolling();
          hide();
          reject(new DOMException("Upload aborted", "AbortError"));
        };
        xhr.send(blob);
      });
    } catch (err) {
      hide();
      return origFetch(input, init);
    }
  };
})();
