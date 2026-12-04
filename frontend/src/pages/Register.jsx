import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { api, setSession } from "../lib/api";
import i18n from "../i18n";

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
      setSession(r.token, r.name, r.role, r.language);
      if (r.language) i18n.changeLanguage(r.language);
      nav("/ideas");
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mx-auto max-w-md p-6">
      <h1 className="mb-4 text-2xl font-semibold">Create your account</h1>
      <form onSubmit={submit} className="space-y-3 rounded-xl border border-[#E3E1D8] bg-white p-5">
        <label className="block text-sm">Name
          <input className="mt-1 w-full rounded-lg border border-[#CFCDC2] p-2"
            value={form.name} onChange={set("name")} required minLength={2} maxLength={60} />
        </label>
        <label className="block text-sm">Email
          <input type="email" className="mt-1 w-full rounded-lg border border-[#CFCDC2] p-2"
            value={form.email} onChange={set("email")} required />
        </label>
        <label className="block text-sm">Password (8 or more characters)
          <input type="password" className="mt-1 w-full rounded-lg border border-[#CFCDC2] p-2"
            value={form.password} onChange={set("password")} required minLength={8} maxLength={72} />
        </label>
        <label className="block text-sm">Language
          <select className="mt-1 w-full rounded-lg border border-[#CFCDC2] p-2"
            value={form.language} onChange={set("language")}>
            <option value="en">English</option>
            <option value="hi">Hindi</option>
            <option value="mr">Marathi</option>
          </select>
        </label>
        {error && <p className="text-sm text-[#C0463A]">{error}</p>}
        <button disabled={busy}
          className="w-full rounded-lg bg-[#2F6F5E] p-2 font-medium text-white disabled:bg-gray-300">
          {busy ? "Creating..." : "Register"}
        </button>
      </form>
      <p className="mt-3 text-sm">Already have an account? <Link className="text-[#2F6F5E] underline" to="/login">Log in</Link></p>
    </div>
  );
}