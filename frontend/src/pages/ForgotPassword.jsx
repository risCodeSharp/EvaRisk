import { useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../lib/api";
import { UI } from "../components/ui";

export default function ForgotPassword() {
  const [email, setEmail] = useState("");
  const [devToken, setDevToken] = useState("");
  const [token, setToken] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [msg, setMsg] = useState("");
  const [error, setError] = useState("");

  const requestReset = async (e) => {
    e.preventDefault();
    setError("");
    setMsg("");
    try {
      const res = await api("/api/auth/forgot-password", {
        method: "POST",
        body: { email },
      });
      setMsg(res.message);
      if (res.dev_token) {
        setDevToken(res.dev_token);
        setToken(res.dev_token);
      }
    } catch (e2) {
      setError(e2.message);
    }
  };

  const resetPassword = async (e) => {
    e.preventDefault();
    setError("");
    setMsg("");
    try {
      const res = await api("/api/auth/reset-password", {
        method: "POST",
        body: { token, new_password: newPassword },
      });
      setMsg(res.message);
      setNewPassword("");
    } catch (e2) {
      setError(e2.message);
    }
  };

  return (
    <div className="mx-auto max-w-md space-y-5 px-4 py-12">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-[#171717]">Reset your password</h1>
        <p className="mt-1 text-sm text-[#737373]">Request a reset code and choose a new password.</p>
      </div>

      <form onSubmit={requestReset} className={`${UI.card} space-y-3`}>
        <label className={UI.label}>
          Email address
          <input type="email" className={UI.input} value={email} onChange={(e) => setEmail(e.target.value)} required />
        </label>
        <button className={`${UI.btnPrimary} w-full`}>Send reset code</button>
      </form>

      {devToken && (
        <p className="rounded-lg border border-[#E5E5E5] bg-white p-3 text-xs text-[#525252]">
          Local demo reset code: <code className="font-semibold text-[#DC2626]">{devToken}</code>
        </p>
      )}

      <form onSubmit={resetPassword} className={`${UI.card} space-y-3`}>
        <label className={UI.label}>
          Reset code
          <input type="text" className={UI.input} value={token} onChange={(e) => setToken(e.target.value)} required />
        </label>
        <label className={UI.label}>
          New password (8 or more characters)
          <input
            type="password"
            className={UI.input}
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
            required
            minLength={8}
            maxLength={72}
          />
        </label>
        <button className="inline-flex h-10 w-full items-center justify-center rounded-lg border border-[#DC2626] bg-white px-4 text-sm font-semibold text-[#DC2626] hover:bg-[#FEE2E2]/40">
          Set new password
        </button>
      </form>

      {error && <p className="rounded-lg bg-[#FEE2E2] px-3 py-2 text-sm text-[#991B1B]">{error}</p>}
      {msg && <p className="rounded-lg bg-[#DCFCE7] px-3 py-2 text-sm text-[#15803D]">{msg}</p>}
      <p className="text-sm">
        <Link className="font-semibold text-[#DC2626] hover:underline" to="/login">
          Back to login
        </Link>
      </p>
    </div>
  );
}
