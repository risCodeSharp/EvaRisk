import { useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../lib/api";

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
    <div className="mx-auto max-w-md p-6 space-y-4">
      <h1 className="text-2xl font-semibold">Reset your password</h1>

      <form onSubmit={requestReset} className="space-y-3 rounded-xl border border-[#E3E1D8] bg-white p-5">
        <label className="block text-sm">Email address
          <input
            type="email"
            className="mt-1 w-full rounded-lg border border-[#CFCDC2] p-2"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
          />
        </label>
        <button className="w-full rounded-lg bg-[#2F6F5E] p-2 font-medium text-white">
          Send reset code
        </button>
      </form>

      {devToken && (
        <p className="rounded-lg bg-[#F6F5F0] p-3 text-xs">
          Local demo reset code: <code>{devToken}</code>
        </p>
      )}

      <form onSubmit={resetPassword} className="space-y-3 rounded-xl border border-[#E3E1D8] bg-white p-5">
        <label className="block text-sm">Reset code
          <input
            type="text"
            className="mt-1 w-full rounded-lg border border-[#CFCDC2] p-2"
            value={token}
            onChange={(e) => setToken(e.target.value)}
            required
          />
        </label>
        <label className="block text-sm">New password (8 or more characters)
          <input
            type="password"
            className="mt-1 w-full rounded-lg border border-[#CFCDC2] p-2"
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
            required
            minLength={8}
            maxLength={72}
          />
        </label>
        <button className="w-full rounded-lg border border-[#2F6F5E] p-2 font-medium text-[#2F6F5E]">
          Set new password
        </button>
      </form>

      {error && <p className="text-sm text-[#C0463A]">{error}</p>}
      {msg && <p className="text-sm text-[#2F6F5E]">{msg}</p>}
      <p className="text-sm"><Link className="text-[#2F6F5E] underline" to="/login">Back to login</Link></p>
    </div>
  );
}
