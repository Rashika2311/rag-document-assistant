// One helper that every page uses to talk to the backend.
const API = import.meta.env.VITE_API_URL || "http://localhost:4000";

export class ApiError extends Error {
  constructor(message, status) {
    super(message);
    this.status = status;
  }
}

export function getToken() {
  try { return localStorage.getItem("token"); } catch { return null; }
}

export async function api(path, { method = "GET", body } = {}) {
  const token = getToken();
  const isForm = body instanceof FormData;

  let res;
  try {
    res = await fetch(API + path, {
      method,
      headers: {
        ...(body && !isForm ? { "Content-Type": "application/json" } : {}),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: body ? (isForm ? body : JSON.stringify(body)) : undefined,
    });
  } catch {
    throw new ApiError("Can't reach the server. Is the backend running on " + API + "?", 0);
  }

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    // Expired or invalid login: tell the app to log out
    if (res.status === 401) window.dispatchEvent(new Event("auth-expired"));
    throw new ApiError(data.error || "Something went wrong. Please try again.", res.status);
  }
  return data;
}
