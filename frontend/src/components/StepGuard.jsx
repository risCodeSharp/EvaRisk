import { useEffect, useState } from "react";
import { Navigate, useParams } from "react-router-dom";
import { api } from "../lib/api";
import { STEP_ROUTES, STEP_TITLES, computeMaxUnlockedStep, isStep6Done } from "../lib/stepAccess";
import PageLoader from "./PageLoader";

export default function StepGuard({ step, children }) {
  const { id } = useParams();
  const [state, setState] = useState({ status: "checking", redirectTo: null, notice: "" });

  useEffect(() => {
    if (!id || step <= 1) {
      setState({ status: "allowed", redirectTo: null, notice: "" });
      return;
    }
    let alive = true;
    (async () => {
      try {
        const idea = await api(`/api/ideas/${id}`);
        let hasExpenses = false;
        if (Number(idea?.current_step) === 5 && !isStep6Done(id)) {
          const exp = await api(`/api/ideas/${id}/expenses`).catch(() => null);
          hasExpenses = Boolean(exp?.has_saved_expenses);
        }
        const maxUnlocked = computeMaxUnlockedStep(idea, hasExpenses);
        if (!alive) return;
        if (step > maxUnlocked) {
          setState({
            status: "blocked",
            redirectTo: `/ideas/${id}/${STEP_ROUTES[maxUnlocked] || "idea"}`,
            notice: `Complete Step ${maxUnlocked} (${STEP_TITLES[maxUnlocked]}) before moving to Step ${step} (${STEP_TITLES[step]}).`,
          });
        } else {
          setState({ status: "allowed", redirectTo: null, notice: "" });
        }
      } catch {
        if (alive) setState({ status: "allowed", redirectTo: null, notice: "" });
      }
    })();
    return () => {
      alive = false;
    };
  }, [id, step]);

  if (state.status === "checking") {
    return (
      <PageLoader
        stepId={id}
        currentStep={step}
        title={`Opening Step ${step} · ${STEP_TITLES[step] || "Validation"}`}
        subtitle="Checking your completed steps and preparing the workspace..."
      />
    );
  }

  if (state.status === "blocked" && state.redirectTo) {
    return (
      <Navigate
        to={state.redirectTo}
        replace
        state={{ lockedNotice: state.notice }}
      />
    );
  }

  return children;
}
