const BASE = (import.meta.env.VITE_API_URL || "http://127.0.0.1:8000").replace(/\/+$/, "");

export const getToken = () => localStorage.getItem("token");
export const getRole = () => localStorage.getItem("role") || "owner";
export const setSession = (token, name, role = "owner", language = "en") => {
  localStorage.setItem("token", token);
  localStorage.setItem("name", name);
  localStorage.setItem("role", role || "owner");
  if (language) localStorage.setItem("lang", language);
};
export const clearSession = () => {
  localStorage.removeItem("token");
  localStorage.removeItem("name");
  localStorage.removeItem("role");
};

async function handle(res, token) {
  if (res.status === 401 && token) {
    clearSession();
    window.location.href = "/login";
    return;
  }
  if (res.status === 204) return null;

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const detail = Array.isArray(data.detail)
      ? data.detail.map((d) => d.msg.replace(/^Value error, /, "")).join(", ")
      : data.detail;
    throw new Error(detail || "Something went wrong");
  }
  return data;
}

export async function api(path, { method = "GET", body } = {}) {
  const headers = { "Content-Type": "application/json" };
  const token = getToken();
  if (token) headers.Authorization = `Bearer ${token}`;

  const res = await fetch(BASE + path, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined,
  });
  return handle(res, token);
}

// Send one file as multipart form data (the browser sets the content type)
export async function upload(path, file) {
  const token = getToken();
  const form = new FormData();
  form.append("file", file);
  const res = await fetch(BASE + path, {
    method: "POST",
    headers: token ? { Authorization: `Bearer ${token}` } : {},
    body: form,
  });
  return handle(res, token);
}