import { createTheme, useMediaQuery } from "@mui/material";
import { useSelector } from "react-redux";

import { selectDarkMode } from "./redux/modules/user/selector";

export const useTheme = () => {
  const dark = useSelector(selectDarkMode);
  const prefersDarkMode = useMediaQuery("(prefers-color-scheme: dark)");

  const isDark = dark === "dark" || (dark === "follow" && prefersDarkMode);

  const theme = createTheme({
    palette: {
      mode: isDark ? "dark" : "light",
      primary: { main: isDark ? "#ff7448" : "#c93f12" },
      secondary: { main: isDark ? "#f7f1ec" : "#1f1814" },
      background: {
        default: isDark ? "#12100f" : "#f6f2ee",
        paper: isDark ? "#272321" : "#ffffff",
      },
      text: {
        primary: isDark ? "#f7f1ec" : "#1f1814",
        secondary: isDark ? "#b5aaa3" : "#65594f",
      },
    },
    components: {
      MuiTab: {
        defaultProps: {
          disableRipple: true,
          focusRipple: false,
          disableFocusRipple: true,
          disableTouchRipple: true,
        },
      },
      MuiTabs: { styleOverrides: { root: { backgroundColor: "transparent" } } },
      MuiPaper: { styleOverrides: { root: { backgroundImage: "unset" } } },
      MuiCheckbox: { styleOverrides: { root: { color: "var(--ink-2)" } } },
      MuiSkeleton: { styleOverrides: { rectangular: { borderRadius: "8px" } } },
    },
    typography: {
      fontFamily: '"Geist Variable", system-ui, sans-serif',
      button: { textTransform: "none", fontWeight: 600 },
    },
    shape: { borderRadius: 12 },
  });
  return theme;
};
