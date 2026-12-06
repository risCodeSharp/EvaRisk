import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { api, setSession } from "../lib/api";
import { UI } from "../components/ui";

export default function Register() {
  const nav = useNavigate();
  const [form, setForm] = useState({ name: "", email: "", password: "", language: "en" });
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });

  const submit = async (e) => {
    e.preventDefault();
    setError("");
    setBusy(true);
    try {
      const r = await api("/api/auth/register", { method: "POST", body: form });
      setSession(r.token, r.name, r.role, "en");
      nav("/ideas");
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mx-auto max-w-md px-4 py-12 sm:py-16">
      <div className="mb-6">
        <h1 className="text-2xl font-bold tracking-tight text-[#171717]">Create your account</h1>
        <p className="mt-1 text-sm text-[#737373]">Start testing your business idea in 8 clear steps.</p>
      </div>
      <form onSubmit={submit} className={`${UI.card} space-y-4`}>
        <label className={UI.label}>
          Name
          <input className={UI.input} value={form.name} onChange={set("name")} required minLength={2} maxLength={60} />
        </label>
        <label className={UI.label}>
          Email
          <input type="email" className={UI.input} value={form.email} onChange={set("email")} required />
        </label>
        <label className={UI.label}>
          Password (8 or more characters)
          <input
            type="password"
            className={UI.input}
            value={form.password}
            onChange={set("password")}
            required
            minLength={8}
            maxLength={72}
          />
        </label>
        {error && (
          <p className="rounded-lg border border-[#FECACA] bg-[#FEE2E2] px-3 py-2 text-sm font-medium text-[#991B1B]">
            {error}
          </p>
        )}
        <button disabled={busy} className={`${UI.btnPrimary} w-full`}>
          {busy ? "Creating..." : "Register"}
        </button>
      </form>
      <p className="mt-5 text-sm text-[#737373]">
        Already have an account?{" "}
        <Link className="font-semibold text-[#DC2626] hover:underline" to="/login">
          Log in
        </Link>
      </p>
    </div>
  );
}
