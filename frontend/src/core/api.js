/**
 * XNK API Client with JWT Bearer Interceptor, Toast Notifications, and Global Modal Controller
 */

// Dynamic API base: dev frontend (:4200/:4201) talks to local API (:5000); production VPS uses same HTTPS origin
export const API_BASE =
  typeof window !== "undefined" && (window.location.port === "4200" || window.location.port === "4201")
    ? "http://localhost:5000"
    : (typeof window !== "undefined" && window.location.origin && window.location.origin !== "null"
        ? window.location.origin
        : "http://localhost:5000");

export const MAX_UPLOAD_SIZE_MB = 15;
export const MAX_UPLOAD_SIZE_BYTES = MAX_UPLOAD_SIZE_MB * 1024 * 1024;
export const ALLOWED_UPLOAD_EXTENSIONS = [
  ".pdf", ".xlsx", ".xlsm", ".xls", ".docx", ".doc",
  ".csv", ".txt", ".xml", ".png", ".jpg", ".jpeg", ".webp"
];

export function validateUploadFile(file, allowedExts = ALLOWED_UPLOAD_EXTENSIONS) {
  if (!file) return { ok: false, message: "Vui lòng chọn tệp hợp lệ." };
  if (file.size <= 0) return { ok: false, message: `Tệp "${file.name}" rỗng, không thể tải lên.` };
  if (file.size > MAX_UPLOAD_SIZE_BYTES) {
    return { ok: false, message: `Tệp "${file.name}" vượt quá giới hạn tối đa ${MAX_UPLOAD_SIZE_MB}MB.` };
  }
  const dot = String(file.name || "").lastIndexOf(".");
  const ext = dot >= 0 ? file.name.slice(dot).toLowerCase() : "";
  if (!ext || !allowedExts.includes(ext)) {
    return { ok: false, message: `Định dạng tệp "${ext || 'không xác định'}" không được phép tải lên.` };
  }
  return { ok: true };
}

export function getToken() {
  return sessionStorage.getItem("xnk_token") || localStorage.getItem("xnk_token");
}

export function setToken(token, persist = true) {
  invalidateApiCache();
  if (!token) {
    localStorage.removeItem("xnk_token");
    sessionStorage.removeItem("xnk_token");
    return;
  }
  if (persist) {
    localStorage.setItem("xnk_token", token);
    sessionStorage.removeItem("xnk_token");
  } else {
    sessionStorage.setItem("xnk_token", token);
    localStorage.removeItem("xnk_token");
  }
}

// Toast notification helper - Rich version với icon
export function toast(message, type = "success", title = null) {
  let shelf = document.getElementById("toastShelf");
  if (!shelf) {
    shelf = document.createElement("div");
    shelf.id = "toastShelf";
    document.body.appendChild(shelf);
  }

  const icons = {
    success: `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="20 6 9 17 4 12"></polyline></svg>`,
    error:   `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg>`,
    info:    `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><circle cx="12" cy="12" r="10"></circle><line x1="12" y1="8" x2="12" y2="12"></line><line x1="12" y1="16" x2="12.01" y2="16"></line></svg>`,
    warning: `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"></path><line x1="12" y1="9" x2="12" y2="13"></line><line x1="12" y1="17" x2="12.01" y2="17"></line></svg>`
  };
  const defaultTitles = { success: 'Thành công', error: 'Lỗi', info: 'Thông báo', warning: 'Cảnh báo' };

  const toastEl = document.createElement("div");
  toastEl.className = `toast toast-${type}`;
  toastEl.innerHTML = `
    <div class="toast-icon">${icons[type] || icons.info}</div>
    <div class="toast-content">
      <div class="toast-title">${title || defaultTitles[type] || ''}</div>
      <div class="toast-msg">${message}</div>
    </div>
  `;
  shelf.appendChild(toastEl);

  setTimeout(() => {
    toastEl.style.opacity = "0";
    toastEl.style.transform = "translateX(30px) scale(0.95)";
    setTimeout(() => toastEl.remove(), 320);
  }, 3800);
}

// Alias
export const showToast = toast;

// Global Modal & Slide-Over Drawer Controller
export function openModal(title, contentHtml, footerHtml, options = {}) {
  const overlay = document.getElementById("modalOverlay") || document.getElementById("modal-backdrop");
  const container = document.getElementById("modalContainer");
  const titleEl = document.getElementById("modalTitle") || document.getElementById("modal-title");
  const bodyEl = document.getElementById("modalBody") || document.getElementById("modal-body");
  const tabs = document.getElementById("modalTabs");
  const footer = document.getElementById("modalFooter");

  if (!overlay || !titleEl || !bodyEl) return;

  const isDrawer = options?.variant === "drawer";
  const hasForm = typeof contentHtml === "string" && /<form[\s>]/i.test(contentHtml);
  const isStatic = options?.staticBackdrop !== undefined ? Boolean(options.staticBackdrop) : (isDrawer || hasForm);

  overlay.classList.toggle("is-drawer", isDrawer);
  overlay.classList.toggle("modal-static", isStatic);

  if (container) {
    container.style.width = "";
    if (isDrawer) {
      container.style.maxWidth = "";
      container.style.setProperty("--drawer-width", options?.width || "780px");
    } else {
      container.style.removeProperty("--drawer-width");
      container.style.maxWidth = options?.width || "";
    }
  }

  if (title !== undefined) titleEl.innerHTML = title;
  if (contentHtml !== undefined) bodyEl.innerHTML = contentHtml;
  if (tabs) tabs.style.display = "none";
  if (footerHtml !== undefined) {
    footer.innerHTML = footerHtml;
  } else if (contentHtml !== undefined) {
    footer.innerHTML = "";
  }

  overlay.style.display = "flex";
  overlay.classList.add("show");
}

export function openDrawer(title, contentHtml, footerHtml, width = "780px") {
  openModal(title, contentHtml, footerHtml, {
    variant: "drawer",
    width,
    staticBackdrop: true
  });
}

export function closeModal() {
  const overlay = document.getElementById("modalOverlay") || document.getElementById("modal-backdrop");
  const container = document.getElementById("modalContainer");
  if (overlay) {
    overlay.style.display = "none";
    overlay.classList.remove("show", "is-drawer", "modal-static");
  }
  if (container) {
    container.style.removeProperty("--drawer-width");
    container.style.maxWidth = "";
    container.style.width = "";
  }
}

window.openModal = openModal;
window.openDrawer = openDrawer;
window.closeModal = closeModal;
window.closeGlobalModal = closeModal;

// =====================================================
// CONFIRM DIALOG - Dùng thay thế window.confirm()
// Trả về Promise<boolean>
// =====================================================
export function showConfirm({ title = 'Xác nhận', message = '', highlight = '', type = 'danger', confirmText = 'Xác nhận', cancelText = 'Hủy bỏ' } = {}) {
  return new Promise((resolve) => {
    // Tạo overlay nếu chưa có
    let overlay = document.getElementById('xnkConfirmOverlay');
    if (!overlay) {
      overlay = document.createElement('div');
      overlay.id = 'xnkConfirmOverlay';
      document.body.appendChild(overlay);
    }

    const iconSvgs = {
      danger: `<svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="3 6 5 6 21 6"></polyline><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path></svg>`,
      warning: `<svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"></path><line x1="12" y1="9" x2="12" y2="13"></line><line x1="12" y1="17" x2="12.01" y2="17"></line></svg>`,
      info: `<svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"></circle><line x1="12" y1="8" x2="12" y2="12"></line><line x1="12" y1="16" x2="12.01" y2="16"></line></svg>`
    };

    const confirmBtnClass = type === 'danger' ? 'btn-danger' : type === 'warning' ? 'btn btn-orange' : 'btn-primary';

    overlay.innerHTML = `
      <div class="xnk-confirm-dialog" id="xnkConfirmDialog">
        <div class="xnk-confirm-icon-wrap">
          <div class="xnk-confirm-icon ${type}">${iconSvgs[type] || iconSvgs.danger}</div>
        </div>
        <div class="xnk-confirm-body">
          <p class="xnk-confirm-title">${title}</p>
          <p class="xnk-confirm-message">${message}${highlight ? `<br><span class="xnk-confirm-highlight">${highlight}</span>` : ''}</p>
        </div>
        <div class="xnk-confirm-footer">
          <button id="xnkConfirmCancel" class="btn btn-default">${cancelText}</button>
          <button id="xnkConfirmOk" class="btn ${confirmBtnClass}">${confirmText}</button>
        </div>
      </div>
    `;

    overlay.classList.add('active');

    const close = (result) => {
      overlay.classList.remove('active');
      resolve(result);
    };

    let confirmMouseDownTarget = null;
    const onMouseDown = (e) => { confirmMouseDownTarget = e.target; };
    const onOverlayClick = (e) => {
      if (e.target === overlay && confirmMouseDownTarget === overlay) {
        overlay.removeEventListener('mousedown', onMouseDown);
        overlay.removeEventListener('click', onOverlayClick);
        close(false);
      }
    };

    document.getElementById('xnkConfirmOk').onclick = () => {
      overlay.removeEventListener('mousedown', onMouseDown);
      overlay.removeEventListener('click', onOverlayClick);
      close(true);
    };
    document.getElementById('xnkConfirmCancel').onclick = () => {
      overlay.removeEventListener('mousedown', onMouseDown);
      overlay.removeEventListener('click', onOverlayClick);
      close(false);
    };
    overlay.addEventListener('mousedown', onMouseDown);
    overlay.addEventListener('click', onOverlayClick);
  });
}

window.showConfirm = showConfirm;
window.switchFormTab = function(tabId) {
  const g = document.getElementById("tabGeneral");
  const s = document.getElementById("tabSpec");
  const btns = document.querySelectorAll(".modal-tab-btn");
  if (tabId === "tabGeneral") {
    if (g) g.style.display = "block";
    if (s) s.style.display = "none";
    btns[0]?.classList.add("active");
    btns[1]?.classList.remove("active");
  } else {
    if (g) g.style.display = "none";
    if (s) s.style.display = "block";
    btns[0]?.classList.remove("active");
    btns[1]?.classList.add("active");
  }
};

let _lastSessionExpiredDispatch = 0;

// In-flight GET deduplication + 60s Stale-While-Revalidate read cache (invalidated immediately on any mutation/auth change)
const _inflightGets = new Map();
const _getCache = new Map();
const GET_CACHE_FRESH_MS = 15_000;
const GET_CACHE_STALE_MS = 60_000;
const NO_CACHE_PREFIXES = [
  "/api/auth/",
  "/api/admin/security",
  "/api/system/backups",
  "/api/system/audit-logs",
  "/api/search"
];

export function invalidateApiCache(prefix = "") {
  if (!prefix) {
    _getCache.clear();
    return;
  }
  for (const key of _getCache.keys()) {
    if (key.includes(prefix)) _getCache.delete(key);
  }
}

function shouldCacheGet(endpoint, options) {
  if (options?.noCache || options?.isBlob) return false;
  const ep = String(endpoint || "");
  return !NO_CACHE_PREFIXES.some((p) => ep.startsWith(p));
}

function cloneJsonSafe(data) {
  if (data === null || data === undefined || typeof data !== "object") return data;
  try {
    return typeof structuredClone === "function" ? structuredClone(data) : JSON.parse(JSON.stringify(data));
  } catch {
    return data;
  }
}

// Active route AbortController so uncached/long requests cancel cleanly on navigation
let _activeRouteController = null;
export function beginRouteRequests() {
  if (_activeRouteController) {
    try { _activeRouteController.abort(); } catch {}
  }
  _activeRouteController = typeof AbortController !== 'undefined' ? new AbortController() : null;
  return _activeRouteController?.signal || null;
}

export function getActiveRouteSignal() {
  return _activeRouteController?.signal || null;
}

// HTTP request helper
export async function request(endpoint, options = {}) {
  const method = String(options.method || "GET").toUpperCase();
  const token = getToken();
  const cacheable = method === "GET" && shouldCacheGet(endpoint, options);
  const cacheKey = cacheable ? `${token ? token.slice(-16) : "anon"}::${endpoint}` : null;

  if (method !== "GET") {
    _getCache.clear();
    if (typeof window !== "undefined") {
      window.dispatchEvent(new CustomEvent("xnk:data-mutated", { detail: { method, endpoint } }));
    }
  } else if (cacheKey) {
    if (!options._bgRevalidate) {
      const hit = _getCache.get(cacheKey);
      const now = Date.now();
      if (hit && hit.staleUntil > now) {
        // Stale-While-Revalidate: return cached data in 0ms; silently refresh in background if past fresh window
        if (hit.freshUntil <= now && !_inflightGets.has(cacheKey)) {
          request(endpoint, { ...options, noCache: false, _bgRevalidate: true }).catch(() => {});
        }
        return cloneJsonSafe(hit.data);
      }
      if (hit) _getCache.delete(cacheKey);

      const inflight = _inflightGets.get(cacheKey);
      if (inflight) {
        return inflight.then(cloneJsonSafe);
      }
    }
  }

  const headers = { ...(options.headers || {}) };

  if (token) {
    headers["Authorization"] = `Bearer ${token}`;
  }

  if (!(options.body instanceof FormData) && !headers["Content-Type"]) {
    headers["Content-Type"] = "application/json";
  }

  const isLoginCall = String(endpoint || "").toLowerCase().includes("/api/auth/login");

  const execFetch = async () => {
    try {
      const fetchOpts = { ...options, headers };
      delete fetchOpts.noCache;
      delete fetchOpts.isBlob;
      delete fetchOpts._bgRevalidate;
      // Only attach route abort signal to non-deduplicated/explicit requests so shared GET cache hits finish cleanly
      if (!fetchOpts.signal && !cacheKey && !options._bgRevalidate && method === "GET" && _activeRouteController) {
        fetchOpts.signal = _activeRouteController.signal;
      }

      const res = await fetch(`${API_BASE}${endpoint}`, fetchOpts);

      if (res.status === 401) {
        if (!isLoginCall) {
          setToken(null);
          localStorage.removeItem("xnk_user");
          sessionStorage.removeItem("xnk_user");
          const now = Date.now();
          if (now - _lastSessionExpiredDispatch > 2000) {
            _lastSessionExpiredDispatch = now;
            window.dispatchEvent(new CustomEvent("xnk:session-expired"));
          }
          const err = new Error("Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.");
          err.isSessionExpired = true;
          throw err;
        }
        let loginMsg = "Sai tên đăng nhập hoặc mật khẩu.";
        try {
          const j = await res.json();
          if (j?.message) loginMsg = j.message;
        } catch {}
        throw new Error(loginMsg);
      }

      if (res.status === 429) {
        let msg = "Quá nhiều yêu cầu trong thời gian ngắn. Vui lòng chờ 1 phút rồi thử lại.";
        try {
          const j = await res.json();
          if (j?.message) msg = j.message;
        } catch {}
        throw new Error(msg);
      }

      if (res.status === 413) {
        let msg = `Dung lượng tệp tải lên vượt quá giới hạn tối đa ${MAX_UPLOAD_SIZE_MB}MB.`;
        try {
          const j = await res.json();
          if (j?.message) msg = j.message;
        } catch {}
        throw new Error(msg);
      }

      if (options.isBlob) {
        if (!res.ok) throw new Error("Tải file thất bại");
        return await res.blob();
      }

      // Xử lý response rỗng (204 No Content hoặc body trống)
      const contentType = res.headers.get("content-type") || "";
      const contentLength = res.headers.get("content-length");
      const hasBody = contentType.includes("application/json") && contentLength !== "0";

      if (!hasBody && res.status === 204) return null;

      // Nếu không có body JSON thì không parse
      const text = await res.text();
      if (!text || text.trim() === "") {
        if (!res.ok) throw new Error("Đã xảy ra lỗi khi gọi API.");
        return null;
      }

      let json;
      try {
        json = JSON.parse(text);
      } catch {
        if (!res.ok) throw new Error("Đã xảy ra lỗi khi gọi API.");
        return null;
      }

      if (!res.ok) {
        throw new Error(json.message || "Đã xảy ra lỗi khi gọi API.");
      }

      if (cacheKey) {
        if (_getCache.size > 150) _getCache.clear();
        const savedAt = Date.now();
        _getCache.set(cacheKey, {
          data: json,
          freshUntil: savedAt + GET_CACHE_FRESH_MS,
          staleUntil: savedAt + GET_CACHE_STALE_MS
        });
      }
      return json;
    } catch (err) {
      if (!err?.isSessionExpired && !options._bgRevalidate && err?.name !== "AbortError") {
        toast(err.message, "error");
      }
      throw err;
    }
  };

  if (cacheKey) {
    const promise = execFetch().finally(() => _inflightGets.delete(cacheKey));
    _inflightGets.set(cacheKey, promise);
    return promise.then(cloneJsonSafe);
  }
  return execFetch();
}

export const api = {
  get: (url, opts) => request(url, { method: "GET", ...(opts || {}) }),
  post: (url, body) => request(url, { method: "POST", body: JSON.stringify(body) }),
  put: (url, body) => request(url, { method: "PUT", body: JSON.stringify(body) }),
  patch: (url, body) => request(url, { method: "PATCH", body: JSON.stringify(body) }),
  delete: (url) => request(url, { method: "DELETE" }),
  invalidateCache: invalidateApiCache,
  upload: (url, formData, opts = {}) => {
    if (!opts.skipDefaultValidation && formData instanceof FormData) {
      for (const [, val] of formData.entries()) {
        if (typeof File !== "undefined" && val instanceof File) {
          const check = validateUploadFile(val);
          if (!check.ok) {
            toast(check.message, "error");
            return Promise.reject(new Error(check.message));
          }
        }
      }
    }
    return request(url, { method: "POST", body: formData });
  }
};
