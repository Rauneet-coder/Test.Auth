import axios from "axios";
import { getAction } from "../lib/workspace.js";

// Keep the access token in memory. The browser manages the HttpOnly refresh cookie.
let accessToken = null;
export const setAccessToken = (token) => {
  accessToken = typeof token === "string" && token.trim() && !/[\r\n]/.test(token) ? token : null;
};
const api = axios.create({
  baseURL: import.meta.env?.VITE_API_URL || "",
  withCredentials: true,
  headers: { "Content-Type": "application/json" },
  timeout: 15_000,
});
api.interceptors.request.use((config) => {
  const isProtected = config.url === "/api/auth/me" || /^\/api\/incidents(?:\/|$)/.test(config.url);
  if (accessToken && isProtected) {
    config.headers.Authorization = `Bearer ${accessToken}`;
  }
  return config;
});
export function retryDelaySeconds(value, now = Date.now()) {
  if (value === undefined || value === null || value === "") return null;
  const seconds = Number(value);
  const delay = Number.isFinite(seconds) ? seconds : (Date.parse(value) - now) / 1000;
  return Number.isFinite(delay) && delay >= 0 ? Math.ceil(delay) : null;
}

export function describeRequestError(error, { online = true } = {}) {
  const status = error?.response?.status;
  const body = error?.response?.data;
  const isRecord = body && typeof body === "object" && !Array.isArray(body);
  const errObj = isRecord && body.error && typeof body.error === "object" && !Array.isArray(body.error)
    ? body.error
    : null;
  const detailsList = Array.isArray(errObj?.details)
    ? errObj.details
    : (Array.isArray(body?.errors) ? body.errors : null);
  const issues = Array.isArray(detailsList)
    ? detailsList.filter((item) => typeof item?.message === "string").map((item) => item.message).join(" ")
    : "";
  let kind = "server";
  let message = issues ||
    (errObj && typeof errObj.message === "string" ? errObj.message : "") ||
    (isRecord && typeof body.message === "string" ? body.message : "");
  if (error?.code === "INVALID_RESPONSE") {
    kind = "invalid-response";
    message = error.message;
  } else if (!online) {
    kind = "offline";
    message = "You are offline. Reconnect, then try your request again.";
  } else if (error?.code === "ECONNABORTED" || error?.code === "ETIMEDOUT") {
    kind = "timeout";
    message = "The request took too long. Check your connection and try again.";
  } else if (error?.code === "ERR_CANCELED") {
    kind = "cancelled";
    message = "The request was cancelled.";
  } else if (status === 401) {
    kind = "unauthorized";
    message = "Your session is no longer active. Sign in again or refresh your session.";
  } else if (status === 429) {
    kind = "rate-limit";
    const retryAfter = retryDelaySeconds(error.response?.headers?.["retry-after"]);
    message = retryAfter === null
      ? "Too many attempts. Wait a moment before trying again."
      : `Too many attempts. Try again in ${retryAfter} seconds.`;
  } else if (!status) {
    kind = "connection";
    message = "Could not reach the API. Check the backend connection and try again.";
  } else if (!message) {
    message = `Request failed (${status}). Please try again.`;
  }
  return { kind, message, status: kind === "invalid-response" ? "INVALID" : status || "ERR" };
}

api.interceptors.response.use(
  (response) => response,
  (error) => {
    const details = describeRequestError(error, { online: globalThis.navigator?.onLine !== false });
    error.message = details.message;
    return Promise.reject(error);
  },
);

export function assertAuthResponse(action, response) {
  getAction(action);
  const data = response?.data;
  const record = (value) => value !== null && typeof value === "object" && !Array.isArray(value);
  const text = (value) => typeof value === "string" && value.trim().length > 0;
  const needsUser = ["login", "getMe", "register", "verifyEmail"].includes(action);
  const needsToken = ["login", "refreshToken"].includes(action);
  if (!record(data) || !text(data.message) ||
      (needsUser && (!record(data.user) || !text(data.user.username) || !text(data.user.email))) ||
      (needsToken && !text(data.accessToken)) ||
      (action === "verifyEmail" && data.user?.verified !== true)) {
    const error = new Error("The API returned an incomplete response. Check the backend connection and try again.");
    error.code = "INVALID_RESPONSE";
    error.response = { status: response?.status, data: { message: error.message } };
    throw error;
  }
  return response;
}

async function request(action, payload, options = {}) {
  const { method, path } = getAction(action);
  const response = await api.request({ method, url: path, data: payload, signal: options.signal });
  return assertAuthResponse(action, response);
}

export const authApi = {
  register: (payload, options) => request("register", payload, options),
  login: (payload, options) => request("login", payload, options),
  verifyEmail: (payload, options) => request("verifyEmail", payload, options),
  refreshToken: (_payload, options) => request("refreshToken", undefined, options),
  logout: (_payload, options) => request("logout", undefined, options),
  logoutAll: (_payload, options) => request("logoutAll", undefined, options),
  getMe: (_payload, options) => request("getMe", undefined, options),
};

export const incidentsApi = {
  list: async (signal) => {
    const { data } = await api.get("/api/incidents", { signal });
    if (!Array.isArray(data?.incidents) || typeof data.analysisEnabled !== "boolean" ||
        !Number.isInteger(data.rule?.failureThreshold) || !Number.isInteger(data.rule?.windowMinutes)) {
      throw new Error("The API returned an incomplete incident response. Check the backend connection and try again.");
    }
    return data;
  },
  explain: (id, signal) => api.post(`/api/incidents/${encodeURIComponent(id)}/analysis`, undefined, { signal }),
};

export default api;
