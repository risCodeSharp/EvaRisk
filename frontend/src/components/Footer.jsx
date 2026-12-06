import { Link } from "react-router-dom";

export default function Footer() {
  return (
    <footer className="mt-16 border-t border-[#E5E5E5] bg-white">
      <div className="mx-auto flex max-w-[1120px] flex-col gap-4 px-4 py-8 text-xs text-[#737373] sm:flex-row sm:items-center sm:justify-between sm:px-6">
        <div className="flex items-center gap-2.5">
          <img src="/evarisk-logo.png" alt="EvaRisk" className="h-6 w-6 object-contain" />
          <span className="font-semibold text-[#171717]">EvaRisk</span>
          <span>&middot;</span>
          <span>Transparent business idea validator</span>
        </div>
        <div className="flex flex-wrap items-center gap-5">
          <Link to="/" className="hover:text-[#DC2626]">Home</Link>
          <Link to="/guide" className="hover:text-[#DC2626]">User guide</Link>
          <Link to="/ideas" className="hover:text-[#DC2626]">My ideas</Link>
          <Link to="/compare" className="hover:text-[#DC2626]">Compare</Link>
        </div>
      </div>
    </footer>
  );
}
