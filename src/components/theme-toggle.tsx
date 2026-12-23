"use client";

import { useEffect, useState } from "react";
import { applyThemeChoice, readThemeChoice, type ThemeChoice } from "../lib/theme";

const OPTIONS: Array<{ value: ThemeChoice; label: string; icon: string }> = [
  { value: "light", label: "Light", icon: "☀" },
  { value: "dark", label: "Dark", icon: "☾" },
  { value: "system", label: "Auto", icon: "◐" },
];

/** Light / Dark / Auto (match this device). Remembered in this browser. */
export function ThemeToggle() {
  const [choice, setChoice] = useState<ThemeChoice>("system");

  useEffect(() => {
    setChoice(readThemeChoice());
  }, []);

  // In Auto, follow the device if it switches (for example at sunset).
  useEffect(() => {
    if (choice !== "system" || typeof window.matchMedia !== "function") return;
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    const onChange = () => applyThemeChoice("system");
    media.addEventListener?.("change", onChange);
    return () => media.removeEventListener?.("change", onChange);
  }, [choice]);

  return (
    <div role="group" aria-label="Colour mode" className="inline-flex rounded-xl border border-slate-300 bg-white p-0.5 text-[13px]">
      {OPTIONS.map((option) => (
        <button
          key={option.value}
          type="button"
          aria-pressed={choice === option.value}
          title={option.value === "system" ? "Match this device" : `${option.label} mode`}
          onClick={() => { setChoice(option.value); applyThemeChoice(option.value); }}
          className={`rounded-lg px-2 py-1 ${choice === option.value ? "bg-sky-700 text-white" : "text-slate-600 hover:text-slate-900"}`}
        >
          <span aria-hidden="true" className="mr-1">{option.icon}</span>{option.label}
        </button>
      ))}
    </div>
  );
}
