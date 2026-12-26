import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter, Link, Route, Routes } from "react-router";
import "@who-got-out/ui/style.css";
import "./layout.css";
import { Coin } from "./pages/Coin.tsx";
import { Home } from "./pages/Home.tsx";
import { How } from "./pages/How.tsx";
import { Try } from "./pages/Try.tsx";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <BrowserRouter>
      <header className="page bar">
        <Link to="/" className="brand">
          Who Got Out
        </Link>
        <nav className="row">
          <Link to="/try">Try it on testnet</Link>
          <Link to="/how">How it works</Link>
        </nav>
      </header>
      <main className="page">
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/coin/:id" element={<Coin />} />
          <Route path="/try" element={<Try />} />
          <Route path="/how" element={<How />} />
          <Route
            path="*"
            element={
              <div className="stack">
                <h1>There's nothing at this address</h1>
                <Link to="/">Go to the coin list</Link>
              </div>
            }
          />
        </Routes>
      </main>
    </BrowserRouter>
  </StrictMode>,
);
