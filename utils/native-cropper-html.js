// utils/native-cropper-html.js — Self-contained 60fps HTML5 touch cropper
// rendered inside react-native-webview for native Android/iOS. Works 100%
// offline with zero CDN dependency, GPU-composited mask, rule-of-thirds grid,
// corner + edge handles, and live CSS filter preview.

export function buildNativeCropperHtml(imageUri, initialFilterCss = '') {
  const safeUri = JSON.stringify(String(imageUri || ''));
  const safeFilter = JSON.stringify(String(initialFilterCss || 'none'));
  return `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no" />
<style>
  * { box-sizing: border-box; -webkit-tap-highlight-color: transparent; }
  html, body {
    margin: 0; padding: 0; width: 100%; height: 100%;
    overflow: hidden; background: #0f172a;
    touch-action: none; overscroll-behavior: none;
    user-select: none; -webkit-user-select: none;
  }
  #stage {
    position: relative; width: 100vw; height: 100vh;
    overflow: hidden; touch-action: none;
  }
  #img {
    position: absolute; display: block; pointer-events: none;
    user-select: none; -webkit-user-drag: none;
  }
  #crop-box {
    position: absolute; display: none; pointer-events: none;
    border: 1.5px solid #ffffff;
    box-shadow: 0 0 0 9999px rgba(2, 6, 23, 0.58);
  }
  .grid-v {
    position: absolute; top: 0; bottom: 0; width: 1px;
    background: rgba(255, 255, 255, 0.38);
  }
  .grid-h {
    position: absolute; left: 0; right: 0; height: 1px;
    background: rgba(255, 255, 255, 0.38);
  }
  .corner {
    position: absolute; width: 22px; height: 22px;
    border-color: #38bdf8; border-style: solid;
  }
  .c-tl { top: -3px; left: -3px; border-width: 4px 0 0 4px; }
  .c-tr { top: -3px; right: -3px; border-width: 4px 4px 0 0; }
  .c-bl { bottom: -3px; left: -3px; border-width: 0 0 4px 4px; }
  .c-br { bottom: -3px; right: -3px; border-width: 0 4px 4px 0; }
  .edge {
    position: absolute; background: #ffffff; border-radius: 3px;
    box-shadow: 0 1px 3px rgba(0, 0, 0, 0.45);
  }
  .e-t { top: -3px; left: 50%; width: 28px; height: 5px; transform: translateX(-50%); }
  .e-b { bottom: -3px; left: 50%; width: 28px; height: 5px; transform: translateX(-50%); }
  .e-l { left: -3px; top: 50%; width: 5px; height: 28px; transform: translateY(-50%); }
  .e-r { right: -3px; top: 50%; width: 5px; height: 28px; transform: translateY(-50%); }
</style>
</head>
<body>
<div id="stage">
  <img id="img" />
  <div id="crop-box">
    <div class="grid-v" style="left:33.33%"></div>
    <div class="grid-v" style="left:66.66%"></div>
    <div class="grid-h" style="top:33.33%"></div>
    <div class="grid-h" style="top:66.66%"></div>
    <div class="corner c-tl"></div>
    <div class="corner c-tr"></div>
    <div class="corner c-bl"></div>
    <div class="corner c-br"></div>
    <div class="edge e-t"></div>
    <div class="edge e-b"></div>
    <div class="edge e-l"></div>
    <div class="edge e-r"></div>
  </div>
</div>
<script>
(function () {
  var stage = document.getElementById('stage');
  var img = document.getElementById('img');
  var boxEl = document.getElementById('crop-box');
  var bounds = null;
  var rect = null;
  var gesture = null;
  var MIN_SIZE = 36;
  var postTimer = null;

  function schedulePost() {
    if (postTimer) return;
    postTimer = setTimeout(function () {
      postTimer = null;
      postRect();
    }, 80);
  }

  window.__setFilter = function (css) {
    img.style.filter = css || 'none';
  };

  window.__bakeCrop = function () {
    if (!window.ReactNativeWebView) return;
    try {
      if (!bounds || !rect || !img.naturalWidth || !img.naturalHeight) {
        window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'bakeError', message: 'Image not ready' }));
        return;
      }
      var nx = Math.max(0, Math.min(1, (rect.x - bounds.x) / bounds.w));
      var ny = Math.max(0, Math.min(1, (rect.y - bounds.y) / bounds.h));
      var nw = Math.max(0.02, Math.min(1 - nx, rect.w / bounds.w));
      var nh = Math.max(0.02, Math.min(1 - ny, rect.h / bounds.h));
      var sx = Math.max(0, Math.min(bounds.natW - 2, Math.floor(nx * bounds.natW)));
      var sy = Math.max(0, Math.min(bounds.natH - 2, Math.floor(ny * bounds.natH)));
      var sw = Math.max(2, Math.min(bounds.natW - sx, Math.floor(nw * bounds.natW)));
      var sh = Math.max(2, Math.min(bounds.natH - sy, Math.floor(nh * bounds.natH)));
      var canvas = document.createElement('canvas');
      canvas.width = sw;
      canvas.height = sh;
      var ctx = canvas.getContext('2d');
      var cssFilter = img.style.filter || 'none';
      if (ctx && ctx.filter !== undefined && cssFilter !== 'none') {
        ctx.filter = cssFilter;
      }
      ctx.drawImage(img, sx, sy, sw, sh, 0, 0, sw, sh);
      var dataUrl = canvas.toDataURL('image/jpeg', 0.92);
      window.ReactNativeWebView.postMessage(JSON.stringify({
        type: 'bakedCrop',
        dataUrl: dataUrl,
        width: sw,
        height: sh
      }));
    } catch (err) {
      window.ReactNativeWebView.postMessage(JSON.stringify({
        type: 'bakeError',
        message: String(err && err.message || err || 'Crop bake failed')
      }));
    }
  };

  function postRect() {
    if (!bounds || !rect || !window.ReactNativeWebView) return;
    var nx = Math.max(0, Math.min(1, (rect.x - bounds.x) / bounds.w));
    var ny = Math.max(0, Math.min(1, (rect.y - bounds.y) / bounds.h));
    var nw = Math.max(0.02, Math.min(1 - nx, rect.w / bounds.w));
    var nh = Math.max(0.02, Math.min(1 - ny, rect.h / bounds.h));
    window.ReactNativeWebView.postMessage(JSON.stringify({
      type: 'cropRect', nx: nx, ny: ny, nw: nw, nh: nh,
      natW: bounds.natW, natH: bounds.natH
    }));
  }

  function applyBox() {
    if (!rect) return;
    boxEl.style.display = 'block';
    boxEl.style.left = rect.x + 'px';
    boxEl.style.top = rect.y + 'px';
    boxEl.style.width = rect.w + 'px';
    boxEl.style.height = rect.h + 'px';
  }

  function layout() {
    if (!img.naturalWidth || !img.naturalHeight) return;
    var sw = stage.clientWidth || window.innerWidth;
    var sh = stage.clientHeight || window.innerHeight;
    var natW = img.naturalWidth;
    var natH = img.naturalHeight;
    var scale = Math.min(sw / natW, sh / natH);
    var w = natW * scale;
    var h = natH * scale;
    var x = (sw - w) / 2;
    var y = (sh - h) / 2;
    img.style.left = x + 'px';
    img.style.top = y + 'px';
    img.style.width = w + 'px';
    img.style.height = h + 'px';
    bounds = { x: x, y: y, w: w, h: h, natW: natW, natH: natH };
    var rw = w * 0.95;
    var rh = h * 0.95;
    rect = { x: x + (w - rw) / 2, y: y + (h - rh) / 2, w: rw, h: rh };
    applyBox();
    postRect();
  }

  function hitMode(px, py) {
    if (!rect) return null;
    var cTol = 40;
    var eTol = 28;
    var corners = [
      ['tl', rect.x, rect.y],
      ['tr', rect.x + rect.w, rect.y],
      ['bl', rect.x, rect.y + rect.h],
      ['br', rect.x + rect.w, rect.y + rect.h]
    ];
    for (var i = 0; i < corners.length; i++) {
      if (Math.abs(px - corners[i][1]) <= cTol && Math.abs(py - corners[i][2]) <= cTol) {
        return corners[i][0];
      }
    }
    var inX = px >= rect.x - eTol && px <= rect.x + rect.w + eTol;
    var inY = py >= rect.y - eTol && py <= rect.y + rect.h + eTol;
    if (inX && Math.abs(py - rect.y) <= eTol) return 't';
    if (inX && Math.abs(py - (rect.y + rect.h)) <= eTol) return 'b';
    if (inY && Math.abs(px - rect.x) <= eTol) return 'l';
    if (inY && Math.abs(px - (rect.x + rect.w)) <= eTol) return 'r';
    if (px >= rect.x && px <= rect.x + rect.w && py >= rect.y && py <= rect.y + rect.h) return 'move';
    return null;
  }

  function startAt(px, py) {
    var mode = hitMode(px, py);
    if (!mode) { gesture = null; return; }
    gesture = {
      mode: mode,
      sx: px,
      sy: py,
      orig: { x: rect.x, y: rect.y, w: rect.w, h: rect.h }
    };
  }

  function moveTo(px, py) {
    if (!gesture || !bounds) return;
    var dx = px - gesture.sx;
    var dy = py - gesture.sy;
    var o = gesture.orig;
    var m = gesture.mode;
    var minX = bounds.x;
    var minY = bounds.y;
    var maxX = bounds.x + bounds.w;
    var maxY = bounds.y + bounds.h;
    if (m === 'move') {
      rect = {
        x: Math.max(minX, Math.min(maxX - o.w, o.x + dx)),
        y: Math.max(minY, Math.min(maxY - o.h, o.y + dy)),
        w: o.w,
        h: o.h
      };
    } else {
      var left = o.x;
      var top = o.y;
      var right = o.x + o.w;
      var bottom = o.y + o.h;
      if (m.indexOf('l') !== -1) left = Math.max(minX, Math.min(right - MIN_SIZE, o.x + dx));
      if (m.indexOf('r') !== -1) right = Math.min(maxX, Math.max(left + MIN_SIZE, o.x + o.w + dx));
      if (m.indexOf('t') !== -1) top = Math.max(minY, Math.min(bottom - MIN_SIZE, o.y + dy));
      if (m.indexOf('b') !== -1) bottom = Math.min(maxY, Math.max(top + MIN_SIZE, o.y + o.h + dy));
      rect = { x: left, y: top, w: right - left, h: bottom - top };
    }
    applyBox();
    schedulePost();
  }

  function endGesture() {
    if (!gesture) return;
    gesture = null;
    postRect();
  }

  stage.addEventListener('touchstart', function (e) {
    e.preventDefault();
    var t = e.touches[0];
    if (t) startAt(t.clientX, t.clientY);
  }, { passive: false });

  stage.addEventListener('touchmove', function (e) {
    e.preventDefault();
    var t = e.touches[0];
    if (t) moveTo(t.clientX, t.clientY);
  }, { passive: false });

  stage.addEventListener('touchend', function (e) {
    e.preventDefault();
    endGesture();
  }, { passive: false });

  stage.addEventListener('touchcancel', function () {
    endGesture();
  }, { passive: false });

  img.style.filter = ${safeFilter};
  img.onload = layout;
  window.addEventListener('resize', layout);
  img.src = ${safeUri};
  if (img.complete && img.naturalWidth) layout();
})();
</script>
</body>
</html>`;
}
