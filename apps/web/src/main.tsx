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
      <header className="page bar">
        <Link to="/" className="brand">
          Who Got Out
        </Link>
        <nav className="row">
          <NavLink to="/ask">Ask them</NavLink>
          <NavLink to="/try">Be a buyer</NavLink>
          <NavLink to="/coins">Coins</NavLink>
          <NavLink to="/how">How it works</NavLink>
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
    </BrowserRouter>
  </StrictMode>,
);
