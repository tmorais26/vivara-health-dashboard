import { iniciarSentry } from "./instrument.client";

import { StrictMode, startTransition } from "react";
import { hydrateRoot } from "react-dom/client";
import { StartClient } from "@tanstack/react-start/client";

// O Sentry arranca antes da hidratação, para apanhar os erros desde o início.
iniciarSentry();

startTransition(() => {
  hydrateRoot(
    document,
    <StrictMode>
      <StartClient />
    </StrictMode>,
  );
});
