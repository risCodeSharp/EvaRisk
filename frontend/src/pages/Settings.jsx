import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import i18n from "../i18n";
import { api, clearSession, getToken } from "../lib/api";

const BASE = "http://127.0.0.1:8000";
const card = "rounded-xl border border-[#E3E1D8] bg-white p-5 space-y-3";
const box = "mt-1 w-full rounded-lg border border-[#CFCDC2] bg-white p-2 text-sm";

export default function Settings() {
  const nav = useNavigate();
  const [user, setUser] = useState(null);
  const [name, setName] = useState("");
  const [language, setLanguage] = useState("en");

  const [verifyCode, setVerifyCode] = useState("");
  const [devVerifyCode, setDevVerifyCode] = useState("");

  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [deletePassword, setDeletePassword] = useState("");

  const [error, setError] = useState("");
  const [msg, setMsg] = useState("");

  useEffect(() => {
    api("/api/auth/me")
      .then((u) => {
        setUser(u);
        setName(u.name);
        setLanguage(u.language);
      })
      .catch((e) => setError(e.message));
  }, []);

  const saveProfile = async (e) => {
    e.preventDefault();
    setError("");
    setMsg("");
    try {
      const updated = await api("/api/auth/settings", {
        method: "PUT",
        body: { name, language },
      });
      setUser(updated);
      localStorage.setItem("name", updated.name);
      localStorage.setItem("lang", updated.language);
      i18n.changeLanguage(updated.language);
      setMsg("Profile and language saved.");
    } catch (e2) {
      setError(e2.message);
    }
  };

  const requestVerify = async () => {
    setError("");
    setMsg("");
    try {
      const res = await api("/api/auth/request-verification", { method: "POST" });
      if (res.dev_token) setDevVerifyCode(res.dev_token);
      setMsg(res.message);
    } catch (e2) {
      setError(e2.message);
    }
  };

  const verifyEmail = async (e) => {
    e.preventDefault();
    setError("");
    setMsg("");
    try {
      const res = await api("/api/auth/verify-email", {
        method: "POST",
        body: { token: verifyCode },
      });
      setUser((u) => ({ ...u, email_verified: true }));
      setVerifyCode("");
      setDevVerifyCode("");
      setMsg(res.message);
    } catch (e2) {
      setError(e2.message);
    }
  };

  const changePassword = async (e) => {
    e.preventDefault();
    setError("");
    setMsg("");
    try {
      const res = await api("/api/auth/change-password", {
        method: "POST",
        body: { current_password: currentPassword, new_password: newPassword },
      });
      setCurrentPassword("");
      setNewPassword("");
      setMsg(res.message);
    } catch (e2) {
      setError(e2.message);
    }
  };

  const exportData = async () => {
    setError("");
    try {
      const res = await fetch(`${BASE}/api/auth/export`, {
        headers: { Authorization: `Bearer ${getToken()}` },
      });
      if (!res.ok) throw new Error("Could not export your data");
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "idea-evaluator-export.json";
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch (e2) {
      setError(e2.message);
    }
  };

  const deleteAccount = async (e) => {
    e.preventDefault();
    if (!window.confirm("Delete your account and all your ideas permanently?")) return;
    setError("");
    try {
      await api("/api/auth/account", {
        method: "DELETE",
        body: { password: deletePassword },
      });
      clearSession();
      nav("/register");
    } catch (e2) {
      setError(e2.message);
    }
  };

  if (error && !user) return <p className="p-6 text-[#C0463A]">{error}</p>;
  if (!user) return <p className="p-6">Loading...</p>;

  return (
    <div className="mx-auto max-w-2xl p-6 space-y-5">
      <h1 className="text-2xl font-semibold">Profile and settings</h1>
      {error && <p className="text-sm text-[#C0463A]">{error}</p>}
      {msg && <p className="text-sm text-[#2F6F5E]">{msg}</p>}

      <form onSubmit={saveProfile} className={card}>
        <h2 className="font-semibold">Account details</h2>
        <p className="text-xs text-[#5F625B]">{user.email}</p>
        <label className="block text-sm">Name
          <input className={box} value={name} onChange={(e) => setName(e.target.value)} required minLength={2} maxLength={60} />
        </label>
        <label className="block text-sm">Language
          <select className={box} value={language} onChange={(e) => setLanguage(e.target.value)}>
            <option value="en">English</option>
            <option value="hi">Hindi (हिन्दी)</option>
            <option value="mr">Marathi (मराठी)</option>
          </select>
        </label>
        <button className="rounded-lg bg-[#2F6F5E] px-4 py-2 text-sm font-medium text-white">
          Save settings
        </button>
      </form>

      <div className={card}>
        <div className="flex items-center justify-between">
          <h2 className="font-semibold">Email verification</h2>
          <span className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${
            user.email_verified ? "bg-[#E6F0EC] text-[#2F6F5E]" : "bg-[#F7ECD9] text-[#B7791F]"
          }`}>
            {user.email_verified ? "Verified" : "Not verified"}
          </span>
        </div>
        {!user.email_verified && (
          <div className="space-y-2">
            <button
              type="button"
              onClick={requestVerify}
              className="rounded-lg border border-[#2F6F5E] px-3 py-1.5 text-sm text-[#2F6F5E]"
            >
              Get verification code
            </button>
            {devVerifyCode && (
              <p className="rounded bg-[#F6F5F0] p-2 text-xs">
                Demo verification code: <code>{devVerifyCode}</code>
              </p>
            )}
            <form onSubmit={verifyEmail} className="flex gap-2">
              <input
                type="text"
                placeholder="Enter verification code"
                className="w-full rounded-lg border border-[#CFCDC2] p-2 text-sm"
                value={verifyCode}
                onChange={(e) => setVerifyCode(e.target.value)}
                required
              />
              <button className="rounded-lg bg-[#2F6F5E] px-4 py-2 text-sm text-white">Verify</button>
            </form>
          </div>
        )}
      </div>

      <form onSubmit={changePassword} className={card}>
        <h2 className="font-semibold">Change password</h2>
        <label className="block text-sm">Current password
          <input type="password" className={box} value={currentPassword} onChange={(e) => setCurrentPassword(e.target.value)} required />
        </label>
        <label className="block text-sm">New password (8 or more characters)
          <input type="password" className={box} value={newPassword} onChange={(e) => setNewPassword(e.target.value)} required minLength={8} maxLength={72} />
        </label>
        <button className="rounded-lg border border-[#2F6F5E] px-4 py-2 text-sm font-medium text-[#2F6F5E]">
          Update password
        </button>
      </form>

      <div className={card}>
        <h2 className="font-semibold">Export my data</h2>
        <p className="text-xs text-[#5F625B]">Download a JSON copy of your profile, ideas, scores, and sources.</p>
        <button type="button" onClick={exportData} className="rounded-lg border border-[#2F6F5E] px-4 py-2 text-sm font-medium text-[#2F6F5E]">
          Download JSON export
        </button>
      </div>

      <form onSubmit={deleteAccount} className="rounded-xl border border-[#C0463A] bg-[#F4E2DF] p-5 space-y-3">
        <h2 className="font-semibold text-[#C0463A]">Delete my account</h2>
        <p className="text-xs text-[#1B1D1A]">
          This permanently removes your account, saved ideas, assessments, and test data.
        </p>
        <input
          type="password"
          placeholder="Confirm with your password"
          className="w-full rounded-lg border border-[#CFCDC2] bg-white p-2 text-sm"
          value={deletePassword}
          onChange={(e) => setDeletePassword(e.target.value)}
          required
        />
        <button className="rounded-lg bg-[#C0463A] px-4 py-2 text-sm font-medium text-white">
          Delete account permanently
        </button>
      </form>
    </div>
  );
}
