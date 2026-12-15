// @ui-harness
import React from "react";
import { createRoot } from "react-dom/client";
import "@carebasket/ui-kit/styles.css";
import "./harness.css";
import { HarnessApp } from "./HarnessApp";

createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <HarnessApp />
  </React.StrictMode>
);
