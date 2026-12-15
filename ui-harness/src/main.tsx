// @ui-harness
import React from "react";
import { createRoot } from "react-dom/client";
import "./tokens.css";
import "./components.css";
import { HarnessApp } from "./HarnessApp";

createRoot(document.getElementById("root")!).render(
  <React.StrictMode><HarnessApp /></React.StrictMode>
);
