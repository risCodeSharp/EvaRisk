import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Download, KeyRound, MailCheck, Save, Trash2, User as UserIcon } from "lucide-react";
import { api, clearSession, getToken } from "../lib/api";
import PageLoader from "../components/PageLoader";

const BASE = (import.meta.env.VITE_API_URL || "http://127.0.0.1:8000").replace(/\/+$/, "");
const card = "rounded-xl border border-[#E5E5E5] bg-white p-5 sm:p-6 shadow-[0_1px_2px_rgba(0,0,0,0.03)] space-y-3.5";
const box = "mt-1.5 h-10 w-full rounded-lg border border-[#D4D4D4] bg-white px-3 text-sm text-[#171717] transition-colors focus:border-[#DC2626]";

export default function Settings() {
  const nav = useNavigate();
  const [user, setUser] = useState(null);
  const [name, setName] = useState("");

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
        body: { name, language: "en" },
      });
      setUser(updated);
      localStorage.setItem("name", updated.name);
      setMsg("Profile saved.");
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

  if (error && !user) return <p className="p-6 text-sm text-[#DC2626]">{error}</p>;
  if (!user) {
    return (
      <PageLoader
        variant="compact"
        maxWidth="max-w-2xl"
        title="Loading account settings"
        subtitle="Fetching your profile, verification status, and export preferences..."
      />
    );
  }

  return (
    <div className="mx-auto max-w-2xl space-y-6 px-4 py-6 sm:px-6 sm:py-8">
      <h1 className="text-2xl font-bold tracking-tight text-[#171717] sm:text-3xl">Profile and settings</h1>
      {error && <p className="text-sm font-medium text-[#DC2626]">{error}</p>}
      {msg && <p className="text-sm font-medium text-[#16A34A]">{msg}</p>}

      <form onSubmit={saveProfile} className={card}>
        <h2 className="flex items-center gap-2 text-base font-semibold text-[#171717]">
          <UserIcon className="h-4 w-4 text-[#DC2626]" />
          <span>Account details</span>
        </h2>
        <p className="text-xs text-[#737373]">{user.email}</p>
        <label className="block text-sm font-medium text-[#171717]">Name
          <input className={box} placeholder="e.g. Aarav Sharma" value={name} onChange={(e) => setName(e.target.value)} required minLength={2} maxLength={60} />
        </label>
        <button className="inline-flex h-10 items-center gap-1.5 rounded-lg bg-[#DC2626] px-4 text-sm font-semibold text-white shadow-[0_1px_2px_rgba(220,38,38,0.2)] transition-colors hover:bg-[#991B1B]">
          <Save className="h-4 w-4" />
          <span>Save settings</span>
        </button>
      </form>

      <div className={card}>
        <div className="flex items-center justify-between">
          <h2 className="flex items-center gap-2 text-base font-semibold text-[#171717]">
            <MailCheck className="h-4 w-4 text-[#DC2626]" />
            <span>Email verification</span>
          </h2>
          <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
            user.email_verified ? "bg-[#DCFCE7] text-[#15803D]" : "bg-[#FEF3C7] text-[#B45309]"
          }`}>
            {user.email_verified ? "Verified" : "Not verified"}
          </span>
        </div>
        {!user.email_verified && (
          <div className="space-y-2.5">
            <button
              type="button"
              onClick={requestVerify}
              className="h-9 rounded-lg border border-[#DC2626] bg-white px-3.5 text-sm font-semibold text-[#DC2626] hover:bg-[#FEE2E2]/50"
            >
              Get verification code
            </button>
            {devVerifyCode && (
              <p className="rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] p-2.5 text-xs text-[#525252]">
                Demo verification code: <code className="font-semibold text-[#171717]">{devVerifyCode}</code>
              </p>
            )}
            <form onSubmit={verifyEmail} className="flex gap-2">
              <input
                type="text"
                placeholder="Enter verification code"
                className="h-10 w-full rounded-lg border border-[#D4D4D4] bg-white px-3 text-sm text-[#171717] focus:border-[#DC2626]"
                value={verifyCode}
                onChange={(e) => setVerifyCode(e.target.value)}
                required
              />
              <button className="h-10 rounded-lg bg-[#DC2626] px-4 text-sm font-semibold text-white hover:bg-[#991B1B]">Verify</button>
            </form>
          </div>
        )}
      </div>

      <form onSubmit={changePassword} className={card}>
        <h2 className="flex items-center gap-2 text-base font-semibold text-[#171717]">
          <KeyRound className="h-4 w-4 text-[#DC2626]" />
          <span>Change password</span>
        </h2>
        <label className="block text-sm font-medium text-[#171717]">Current password
          <input type="password" className={box} placeholder="Enter current password" value={currentPassword} onChange={(e) => setCurrentPassword(e.target.value)} required />
        </label>
        <label className="block text-sm font-medium text-[#171717]">New password (8 or more characters)
          <input type="password" className={box} placeholder="At least 8 characters" value={newPassword} onChange={(e) => setNewPassword(e.target.value)} required minLength={8} maxLength={72} />
        </label>
        <button className="h-10 rounded-lg border border-[#DC2626] bg-white px-4 text-sm font-semibold text-[#DC2626] transition-colors hover:bg-[#FEE2E2]/50">
          Update password
        </button>
      </form>

      <div className={card}>
        <h2 className="flex items-center gap-2 text-base font-semibold text-[#171717]">
          <Download className="h-4 w-4 text-[#DC2626]" />
          <span>Export my data</span>
        </h2>
        <p className="text-xs text-[#737373]">Download a JSON copy of your profile, ideas, scores, and sources.</p>
        <button type="button" onClick={exportData} className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-[#DC2626] bg-white px-4 text-sm font-semibold text-[#DC2626] transition-colors hover:bg-[#FEE2E2]/50">
          <Download className="h-4 w-4" />
          <span>Download JSON export</span>
        </button>
      </div>

      <form onSubmit={deleteAccount} className="space-y-3 rounded-xl border border-[#FECACA] bg-[#FEE2E2]/60 p-5 sm:p-6">
        <h2 className="flex items-center gap-2 text-base font-bold text-[#991B1B]">
          <Trash2 className="h-4 w-4 text-[#DC2626]" />
          <span>Delete my account</span>
        </h2>
        <p className="text-xs text-[#525252]">
          This permanently removes your account, saved ideas, assessments, and test data.
        </p>
        <input
          type="password"
          placeholder="Confirm with your password"
          className="h-10 w-full rounded-lg border border-[#FECACA] bg-white px-3 text-sm text-[#171717] focus:border-[#DC2626]"
          value={deletePassword}
          onChange={(e) => setDeletePassword(e.target.value)}
          required
        />
        <button className="h-10 rounded-lg bg-[#DC2626] px-4 text-sm font-semibold text-white transition-colors hover:bg-[#991B1B]">
          Delete account permanently
        </button>
      </form>
    </div>
  );
}
