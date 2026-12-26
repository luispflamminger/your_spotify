import { Component, ReactNode } from "react";

import { Button, EmptyState } from "../../ui";

const RELOADED_KEY = "reloaded-for-new-version";

/** After an update, the old page asks for files that no longer exist. */
const isMissingFile = (error: Error) => error.name === "ChunkLoadError";

interface ErrorBoundaryProps {
  /** A new value tries again, for example the address of the page. */
  resetKey: string;
  children: ReactNode;
}

interface ErrorBoundaryState {
  error?: Error;
  resetKey: string;
}

/** Keeps the navigation usable when a page fails. */
export class ErrorBoundary extends Component<
  ErrorBoundaryProps,
  ErrorBoundaryState
> {
  state: ErrorBoundaryState = { resetKey: this.props.resetKey };

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  static getDerivedStateFromProps(
    { resetKey }: ErrorBoundaryProps,
    state: ErrorBoundaryState,
  ) {
    return resetKey === state.resetKey ? null : { resetKey, error: undefined };
  }

  componentDidCatch(error: Error) {
    console.error(error);
    // Only once, so that a server without the file does not cause a loop.
    if (isMissingFile(error) && !sessionStorage.getItem(RELOADED_KEY)) {
      sessionStorage.setItem(RELOADED_KEY, "true");
      window.location.reload();
    }
  }

  render() {
    if (!this.state.error) {
      return this.props.children;
    }
    return (
      <EmptyState
        title="This page has a problem"
        action={
          <Button onClick={() => window.location.reload()}>
            Reload the page
          </Button>
        }>
        {isMissingFile(this.state.error)
          ? "A part of the app could not be loaded. Maybe the server has a new version."
          : "Something went wrong while showing it. The other pages still work."}
      </EmptyState>
    );
  }
}
