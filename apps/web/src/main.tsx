import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter, Link, NavLink, Route, Routes } from "react-router";
import "@who-got-out/ui/style.css";
import "./layout.css";
import { Ask } from "./pages/Ask.tsx";
import { Coin } from "./pages/Coin.tsx";
import { Coins } from "./pages/Coins.tsx";
import { Deal } from "./pages/Deal.tsx";
import { Home } from "./pages/Home.tsx";
import { How } from "./pages/How.tsx";
import { Try } from "./pages/Try.tsx";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <BrowserRouter>
      <header className="bar">
        <Link to="/" className="brand">
          <img src="/icon.svg" alt="" width="32" height="32" />
          Who Got Out
        </Link>
        <nav>
          <NavLink to="/coins">Coins</NavLink>
          <NavLink to="/how">How it works</NavLink>
          <Link to="/#extension" className="button primary">
            Get the extension
          </Link>
        </nav>
      </header>
      <main className="page">
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/coins" element={<Coins />} />
          <Route path="/coin/:id" element={<Coin />} />
          <Route path="/ask" element={<Ask />} />
          <Route path="/ask/:id" element={<Deal />} />
          <Route path="/try" element={<Try />} />
          <Route path="/how" element={<How />} />
          <Route
            path="*"
            element={
              <div className="stack">
                <h1>There's nothing at this address</h1>
                <Link to="/">Go to the start</Link>
              </div>
            }
          />
        </Routes>
      </main>
      <footer className="foot">
        <p>Money figures come from Stellar’s public trades. Voices and buybacks run on its test network, with test money.</p>
        <p>None of this says a coin is good or bad, and it isn’t financial advice.</p>
      </footer>
    </BrowserRouter>
  </StrictMode>,
);
