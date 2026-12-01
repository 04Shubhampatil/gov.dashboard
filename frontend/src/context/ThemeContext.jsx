import { createContext, useCallback, useContext, useEffect, useState } from 'react';

// White (light) theme is the default regardless of the OS setting.
// Dark mode is used only after the user explicitly toggles it, and that choice is remembered.
const KEY = 'gd_theme_choice';
const ThemeContext = createContext({ theme: 'light', toggle: () => {} });

function initial() {
  try {
    if (localStorage.getItem(KEY) === 'dark') return 'dark';
    localStorage.removeItem('gd_theme'); // drop the old auto-saved value
  } catch {
    /* storage unavailable */
  }
  return 'light';
}

export function ThemeProvider({ children }) {
  const [theme, setTheme] = useState(initial);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark');
  }, [theme]);

  const toggle = useCallback(() => {
    setTheme((t) => {
      const next = t === 'dark' ? 'light' : 'dark';
      try {
        localStorage.setItem(KEY, next);
      } catch {
        /* storage unavailable */
      }
      return next;
    });
  }, []);

  return <ThemeContext.Provider value={{ theme, toggle }}>{children}</ThemeContext.Provider>;
}

export const useTheme = () => useContext(ThemeContext);
