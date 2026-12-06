/**
 * Authentication management with JWT expiration validation
 */
import { api, setToken, getToken, showToast } from "./api.js";

export function parseJwtPayload(token) {
  if (!token || typeof token !== "string") return null;
  const parts = token.split(".");
  if (parts.length !== 3) return null;
  try {
    const base64 = parts[1].replace(/-/g, "+").replace(/_/g, "/");
    const padded = base64 + "=".repeat((4 - (base64.length % 4)) % 4);
    const jsonStr = atob(padded);
    return JSON.parse(jsonStr);
  } catch {
    return null;
  }
}

export function isTokenExpired(token, skewSeconds = 10) {
  const payload = parseJwtPayload(token);
  if (!payload) return true;
  if (typeof payload.exp !== "number") return false;
  return Date.now() >= (payload.exp * 1000) - (skewSeconds * 1000);
}

export function clearSession() {
  setToken(null);
  localStorage.removeItem("xnk_user");
  sessionStorage.removeItem("xnk_user");
}

export async function login(username, password, options = {}) {
  const persistSession = Boolean(options.persistSession);
  const consentAccepted = options.consentAccepted === true;
  const payload = {
    username,
    password,
    consentAccepted,
    consentPersistSession: persistSession,
    consentPolicyVersion: options.policyVersion || "PDP-91/2025-v1.0",
    consentClientTime: new Date().toISOString()
  };

  const res = await api.post("/api/auth/login", payload);
  if (res.success && res.data && res.data.accessToken) {
    setToken(res.data.accessToken, persistSession);
    const userJson = JSON.stringify(res.data.user);
    if (persistSession) {
      localStorage.setItem("xnk_user", userJson);
      sessionStorage.removeItem("xnk_user");
    } else {
      sessionStorage.setItem("xnk_user", userJson);
      localStorage.removeItem("xnk_user");
    }
    showToast("Đăng nhập thành công!", "success");
    return res.data;
  }
  throw new Error(res?.message || "Đăng nhập không thành công.");
}

export function logout(emitEvent = true) {
  clearSession();
  sessionStorage.removeItem("xnk_post_login_path");
  if (emitEvent && typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent("xnk:logged-out"));
  }
}

export function getUser() {
  try {
    const str = sessionStorage.getItem("xnk_user") || localStorage.getItem("xnk_user");
    return str ? JSON.parse(str) : null;
  } catch {
    return null;
  }
}

export function isAuthenticated() {
  const token = getToken();
  if (!token) return false;
  if (isTokenExpired(token)) {
    clearSession();
    return false;
  }
  return true;
}

export const auth = {
  login,
  logout,
  clearSession,
  getUser,
  isAuthenticated,
  isTokenExpired,
  parseJwtPayload
};
