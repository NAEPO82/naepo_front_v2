/* ============================================================
 * 내포농기계 ERP — 공통 코어 (모든 기능 스크립트보다 먼저 로드)
 * - API 주소 설정을 한 곳에서 관리 (기존 16곳 중복 제거)
 * - NAEPO.http(url, init): fetch와 같은 사용법. 다음을 공통 처리
 *     · 요청 제한시간(무료 서버 기동 지연 고려)
 *     · 변경 요청에 Idempotency-Key 부여 + 네트워크 오류 시 1회 안전 재시도
 *     · 관리자 비밀번호 헤더 → 30분 관리자 세션 토큰으로 교환(비밀번호를 매 요청 전송/저장하지 않음)
 *     · 서버 기동 중(503) GET 자동 재시도, 세션 만료(401) 알림
 * - 공통 유틸: escapeHtml, money
 * ============================================================ */
(function () {
  "use strict";
  var meta = document.querySelector('meta[name="naepo-api-base"]');
  var API_BASE = String((meta && meta.content) || "https://naepo-back.onrender.com").replace(/\/+$/, "");
  var TOKEN_KEY = "npo_session_token";
  var ADMIN_TOKEN_KEY = "npo_admin_session";
  var nativeFetch = window.fetch.bind(window);

  function getToken() {
    try { return sessionStorage.getItem(TOKEN_KEY) || ""; } catch (_) { return ""; }
  }

  function uuid() {
    if (window.crypto && typeof window.crypto.randomUUID === "function") return window.crypto.randomUUID();
    return "k" + Date.now().toString(36) + Math.random().toString(36).slice(2);
  }

  function sleep(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }

  function isApiUrl(url) {
    return typeof url === "string" && url.indexOf(API_BASE) === 0;
  }

  function toHeaderObject(h) {
    var out = {};
    if (!h) return out;
    if (typeof Headers !== "undefined" && h instanceof Headers) { h.forEach(function (v, k) { out[k] = v; }); return out; }
    Object.keys(h).forEach(function (k) { out[k] = h[k]; });
    return out;
  }

  function headerKey(obj, name) {
    var lower = name.toLowerCase();
    return Object.keys(obj).find(function (k) { return k.toLowerCase() === lower; });
  }

  // ---------------- 관리자 세션 ----------------
  var adminSession = null;
  try { adminSession = JSON.parse(sessionStorage.getItem(ADMIN_TOKEN_KEY) || "null"); } catch (_) { adminSession = null; }

  function adminTokenValid() {
    return adminSession && adminSession.token && adminSession.sessionToken === getToken() && Date.parse(adminSession.expiresAt) - Date.now() > 30000;
  }

  function clearAdminSession() {
    adminSession = null;
    try { sessionStorage.removeItem(ADMIN_TOKEN_KEY); } catch (_) {}
  }

  async function obtainAdminToken(password) {
    var res = await nativeFetch(API_BASE + "/api/admin/login", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: "Bearer " + getToken() },
      body: JSON.stringify({ password: password }),
    });
    var data = await res.json().catch(function () { return null; });
    if (!res.ok || !data || !data.adminToken) {
      var err = new Error((data && data.error) || "관리자 인증 실패");
      err.status = res.status;
      throw err;
    }
    adminSession = { token: data.adminToken, expiresAt: data.expiresAt, sessionToken: getToken() };
    try { sessionStorage.setItem(ADMIN_TOKEN_KEY, JSON.stringify(adminSession)); } catch (_) {}
    return adminSession.token;
  }

  function errorResponse(status, message) {
    return new Response(JSON.stringify({ error: message }), { status: status, headers: { "Content-Type": "application/json" } });
  }

  // ---------------- GET 중복 요청 합치기 ----------------
  // 로그인 직후 여러 화면이 같은 목록(거래내역 5번, 수리기록 4번 등)을 동시에 받아 가던 것을 한 번으로 합친다.
  // 짧게(4초)만 재사용하고, 저장·수정·삭제 요청이 나가면 즉시 비운다.
  var GET_CACHE_MS = 4000;
  var getCache = new Map();
  function clearGetCache() { getCache.clear(); }

  // ---------------- fetch 호환 HTTP ----------------
  async function http(url, init) {
    if (!isApiUrl(url)) return nativeFetch(url, init);
    var m0 = String((init && init.method) || "GET").toUpperCase();
    var h0 = toHeaderObject(init && init.headers);
    if (m0 === "GET" && !headerKey(h0, "X-Admin-Password") && !(init && init.signal)) {
      var key = String(url) + "|" + (getToken() || "");
      var hit = getCache.get(key);
      if (hit && Date.now() - hit.at < GET_CACHE_MS) return (await hit.promise).clone();
      var entry = { at: Date.now(), promise: null };
      entry.promise = httpRaw(url, init).then(function (res) {
        if (!res.ok) getCache.delete(key);
        return res;
      }, function (err) { getCache.delete(key); throw err; });
      getCache.set(key, entry);
      return (await entry.promise).clone();
    }
    if (m0 !== "GET" && m0 !== "HEAD") clearGetCache();
    try { return await httpRaw(url, init); }
    finally { if (m0 !== "GET" && m0 !== "HEAD") clearGetCache(); }
  }

  async function httpRaw(url, init) {
    init = Object.assign({}, init || {});
    var method = String(init.method || "GET").toUpperCase();
    var headers = toHeaderObject(init.headers);
    var mutating = method !== "GET" && method !== "HEAD";

    // 관리자 비밀번호 헤더 → 관리자 세션 토큰
    var pwKey = headerKey(headers, "X-Admin-Password");
    if (pwKey) {
      var pw = String(headers[pwKey] || "").trim();
      delete headers[pwKey];
      if (!adminTokenValid()) {
        if (!pw) return errorResponse(403, "관리자 비밀번호를 입력해주세요.");
        try { await obtainAdminToken(pw); } catch (e) { return errorResponse(e.status || 403, e.message); }
      }
      headers["X-Admin-Token"] = adminSession.token;
    }
    if (mutating && !headerKey(headers, "Idempotency-Key")) headers["Idempotency-Key"] = uuid();
    init.headers = headers;

    var timeoutMs = method === "GET" ? 75000 : 90000; // 무료 서버 첫 기동(최대 ~1분) 고려
    var attempt = 0;
    for (;;) {
      attempt += 1;
      var ctrl = typeof AbortController !== "undefined" ? new AbortController() : null;
      var timer = ctrl ? setTimeout(function () { ctrl.abort(); }, timeoutMs) : null;
      var res;
      try {
        res = await nativeFetch(url, Object.assign({}, init, ctrl ? { signal: init.signal || ctrl.signal } : {}));
      } catch (err) {
        if (timer) clearTimeout(timer);
        // 같은 Idempotency-Key로 1회 재시도: 첫 요청이 서버에 반영됐어도 중복 반영되지 않음
        if (attempt < 2) { await sleep(1200); continue; }
        throw err;
      }
      if (timer) clearTimeout(timer);
      if (res.status === 503 && method === "GET" && attempt < 4) {
        var ra = Number(res.headers.get("Retry-After")) || 3;
        await sleep(Math.min(10, ra) * 1000);
        continue;
      }
      if (res.status === 403 && headers["X-Admin-Token"]) {
        var copy = res.clone();
        var body = await copy.json().catch(function () { return null; });
        if (body && body.adminExpired) clearAdminSession();
      }
      if (res.status === 401 && getToken() && url.indexOf("/api/login") < 0) {
        try { window.dispatchEvent(new CustomEvent("naepo:session-expired")); } catch (_) {}
      }
      return res;
    }
  }

  function escapeHtml(v) {
    return String(v == null ? "" : v).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
  }

  function money(v) {
    return (Number(v) || 0).toLocaleString("ko-KR");
  }

  window.NAEPO = Object.freeze({
    config: Object.freeze({ apiBase: API_BASE, tokenKey: TOKEN_KEY }),
    http: http,
    getToken: getToken,
    clearAdminSession: clearAdminSession,
    escapeHtml: escapeHtml,
    money: money,
    uuid: uuid,
  });

  window.addEventListener("naepo:logout", clearAdminSession);
})();
