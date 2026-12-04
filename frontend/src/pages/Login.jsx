import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { fetch, setSession } from "../lib/api";

export default function Login() {
  const nav = useNavigate();
  const [form, setForm] = useState({ email: "", password: "" });
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });

  const submit = async (e) => {
    e.preventDefault();
    setError("");
    setBusy(true);
    try {
      const r = await api("/api/auth/login", { method: "POST", body: form });
      setSession(r.token, r.name);
      nav("/ideas");
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mx-auto max-w-md p-6">
      <h1 className="mb-4 text-2xl font-semibold">Log in</h1>
      <form onSubmit={submit} className="space-y-3 rounded-xl border border-[#E3E1D8] bg-white p-5">
        <label className="block text-sm">Email
          <input type="email" className="mt-1 w-full rounded-lg border border-[#CFCDC2] p-2"
            value={form.email} onChange={set("email")} required />
        </label>
        <label className="block text-sm">Password
          <input type="password" className="mt-1 w-full rounded-lg border border-[#CFCDC2] p-2"
            value={form.password} onChange={set("password")} required />
        </label>
        {error && <p className="text-sm text-[#C0463A]">{error}</p>}
        <button disabled={busy}
          className="w-full rounded-lg bg-[#2F6F5E] p-2 font-medium text-white disabled:bg-gray-300">
          {busy ? "Logging in..." : "Log in"}
        </button>
      </form>
      <p className="mt-3 text-sm">New here? <Link className="text-[#2F6F5E] underline" to="/register">Create an account</Link></p>
    </div>
  );
}

