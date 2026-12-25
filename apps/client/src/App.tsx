import { Suspense, useEffect } from "react";
import { BrowserRouter, Route, Routes, useLocation } from "react-router-dom";

import { ErrorBoundary } from "./components/ErrorBoundary";
import Layout from "./components/Layout";
import { PageSkeleton } from "./components/PageSkeleton";
import { PlaylistDialog } from "./components/PlaylistDialog";
import { PrivateRoute, useSession } from "./components/Session";
import { Toast } from "./components/Toast";
import { privateRoutes, publicRoutes } from "./routes";
import { useIsDark } from "./services/hooks/hooks";
import { ShortcutsContextProvider } from "./services/shortcuts";

export default function App() {
  const isDark = useIsDark();

  useEffect(() => {
    document.body.className = isDark ? "dark-vars" : "light-vars";
  }, [isDark]);

  return (
    <ShortcutsContextProvider>
      <BrowserRouter>
        <Pages />
        <PlaylistDialog />
        <Toast />
      </BrowserRouter>
    </ShortcutsContextProvider>
  );
}

function Pages() {
  const { pathname } = useLocation();
  useSession();
  return (
    <Layout>
      <ErrorBoundary resetKey={pathname}>
        <Suspense fallback={<PageSkeleton />}>
          <Routes>
            {privateRoutes.map(({ path, element }) => (
              <Route
                key={path}
                path={path}
                element={<PrivateRoute>{element}</PrivateRoute>}
              />
            ))}
            {publicRoutes.map((route) => (
              <Route key={route.path} {...route} />
            ))}
          </Routes>
        </Suspense>
      </ErrorBoundary>
    </Layout>
  );
}
