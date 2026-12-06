import { AlertTriangle, RotateCcw } from "lucide-react";
import { Link } from "react-router-dom";
import StepBar from "./StepBar";

export default function StepError({ id, current, error, onRetry }) {
  return (
    <div className="mx-auto max-w-[1120px] px-4 py-6 sm:px-6 sm:py-8">
      {id && <StepBar id={id} current={current} />}
      <div className="rounded-xl border border-[#FECACA] bg-white p-6 shadow-[0_1px_2px_rgba(0,0,0,0.03)]">
        <div className="flex items-start gap-3">
          <div className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-[#FEE2E2] text-[#DC2626]">
            <AlertTriangle className="h-5 w-5" />
          </div>
          <div className="space-y-2">
            <h2 className="text-base font-bold text-[#171717]">Could not load this step</h2>
            <p className="text-sm text-[#DC2626]">{error || "Failed to reach the server."}</p>
            <div className="flex flex-wrap gap-2 pt-2">
              <button
                type="button"
                onClick={onRetry || (() => window.location.reload())}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#DC2626] px-4 text-xs font-semibold text-white hover:bg-[#991B1B]"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>Retry</span>
              </button>
              <Link
                to="/ideas"
                className="inline-flex h-9 items-center rounded-lg border border-[#E5E5E5] bg-white px-4 text-xs font-medium text-[#171717] hover:bg-[#FAFAFA]"
              >
                Back to ideas
              </Link>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
