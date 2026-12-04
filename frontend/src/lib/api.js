const BASE = "http://127.0.0.1:8000";

export const getToken = () => localStorage.getItem("token");
export const setSession = (token, name) => {
  localStorage.setItem("token", token);
  localStorage.setItem("name", name);
};
export const clearSession = () => {
  localStorage.removeItem("token");
  localStorage.removeItem("name");
};

export async function api(path, { method = "GET", body } = {}) {
  const headers = { "Content-Type": "application/json" };
  const token = getToken();
  if (token) headers.Authorization = `Bearer ${token}`;

  const res = await fetch(BASE + path, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined,
  });

  if (res.status === 401 && token) {
    clearSession();
    window.location.href = "/login";
    return;
  }
  if (res.status === 204) return null;

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const detail = Array.isArray(data.detail)
      ? data.detail.map((d) => d.msg).join(", ")
      : data.detail;
    throw new Error(detail || "Something went wrong");
  }
  return data;
}