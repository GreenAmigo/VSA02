// Light / dark mode: the choice is remembered in this browser ("light", "dark" or "system").
export type ThemeChoice = "light" | "dark" | "system";
export const THEME_STORAGE_KEY = "vs-theme";

export function readThemeChoice(): ThemeChoice {
  try {
    const stored = window.localStorage.getItem(THEME_STORAGE_KEY);
    return stored === "light" || stored === "dark" ? stored : "system";
  } catch {
    return "system";
  }
}

export function resolveDark(choice: ThemeChoice, prefersDark: boolean) {
  return choice === "dark" || (choice === "system" && prefersDark);
}

export function applyThemeChoice(choice: ThemeChoice) {
  const prefersDark = typeof window.matchMedia === "function" && window.matchMedia("(prefers-color-scheme: dark)").matches;
  document.documentElement.classList.toggle("dark", resolveDark(choice, prefersDark));
  try {
    if (choice === "system") window.localStorage.removeItem(THEME_STORAGE_KEY);
    else window.localStorage.setItem(THEME_STORAGE_KEY, choice);
  } catch {
    // Storage can be blocked; the choice then lasts for this visit only.
  }
}

/** Runs in the page <head> before anything is drawn, so a dark-mode page never flashes white. */
export const THEME_BOOT_SCRIPT = `(function(){try{var c=localStorage.getItem("${THEME_STORAGE_KEY}");var d=c==="dark"||(c!=="light"&&window.matchMedia&&window.matchMedia("(prefers-color-scheme: dark)").matches);if(d)document.documentElement.classList.add("dark");}catch(e){}})();`;
