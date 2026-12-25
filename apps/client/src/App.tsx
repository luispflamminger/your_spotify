import { useMediaQuery } from "@mui/material";
import { ThemeProvider } from "@mui/system";
import { useEffect } from "react";
import { useSelector } from "react-redux";
import { BrowserRouter, Route, Routes } from "react-router-dom";

import Layout from "./components/Layout";
import Message from "./components/Message";
import PlaylistDialog from "./components/PlaylistDialog";
import PrivateRoute from "./components/PrivateRoute";
import Wrapper from "./components/Wrapper";
import { privateRoutes } from "./routes";
import Login from "./scenes/Account/Login";
import ApiEndpointSetToFronted from "./scenes/Error/ApiEndpointSetToFronted";
import RegistrationsDisabled from "./scenes/Error/RegistrationsDisabled";
import Logout from "./scenes/Logout";
import { useDetectPointerType } from "./services/pointer";
import { selectDarkMode } from "./services/redux/modules/user/selector";
import { ShortcutsContextProvider } from "./services/shortcuts";
import { useTheme } from "./services/theme";

import "./App.css";

function App() {
  const dark = useSelector(selectDarkMode);
  const prefersDarkMode = useMediaQuery("(prefers-color-scheme: dark)");
  const theme = useTheme();

  useDetectPointerType();

  useEffect(() => {
    const isDark = dark === "dark" || (dark === "follow" && prefersDarkMode);
    document.body.className = isDark ? "dark-vars" : "light-vars";
  }, [dark, prefersDarkMode]);

  return (
    <ShortcutsContextProvider>
      <ThemeProvider theme={theme}>
        <BrowserRouter>
          <Wrapper />
          <Message />
          <PlaylistDialog />
          <Layout>
            <Routes>
              {privateRoutes.map(({ path, element }) => (
                <Route
                  key={path}
                  path={path}
                  element={<PrivateRoute>{element}</PrivateRoute>}
                />
              ))}
              <Route path="/logout" element={<Logout />} />
              <Route path="/login" element={<Login />} />
              <Route
                path="/registrations-disabled"
                element={<RegistrationsDisabled />}
              />
              <Route
                path="/oauth/spotify" // Error page when someone accidentally configures their API_ENDPOINT to point to the frontend instead of the backend
                element={<ApiEndpointSetToFronted />}
              />
            </Routes>
          </Layout>
        </BrowserRouter>
      </ThemeProvider>
    </ShortcutsContextProvider>
  );
}

export default App;
