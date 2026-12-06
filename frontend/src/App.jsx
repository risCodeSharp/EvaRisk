import { BrowserRouter, Route, Routes, useLocation } from 'react-router-dom';

import Navbar from './components/Navbar';
import RequireAuth from './components/RequireAuth';
import Footer from './components/Footer';
import Home from './pages/Home';
import Login from './pages/Login';
import Register from './pages/Register';
import Dashboard from './pages/Dashboard';
import Idea from './pages/Idea';
import Potential from './pages/Potential';
import Competitors from './pages/Competitors';
import Standout from './pages/Standout';
import Pricing from './pages/Pricing';
import Expenses from './pages/Expenses';
import Tests from './pages/Tests';
import PublicTest from './pages/PublicTest';
import Summary from './pages/Summary';
import PublicAiReport from './pages/PublicAiReport';
import Sources from './pages/Sources';
import Compare from './pages/Compare';
import Admin from './pages/Admin';
import Settings from './pages/Settings';
import ForgotPassword from './pages/ForgotPassword';
import Guide from './pages/Guide';

function Shell() {
  const { pathname } = useLocation();
  const isStandalonePublic = pathname.startsWith('/t/');

  return (
    <div className="flex min-h-screen flex-col bg-[#FAFAFA] text-[#171717]">
      {!isStandalonePublic && <Navbar />}
      <div className="flex-1">
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/login" element={<Login />} />
          <Route path="/register" element={<Register />} />
          <Route path="/forgot-password" element={<ForgotPassword />} />
          <Route path="/guide" element={<Guide />} />
          <Route path="/ideas" element={<RequireAuth><Dashboard /></RequireAuth>} />
          <Route path="/ideas/:id/idea" element={<RequireAuth><Idea /></RequireAuth>} />
          <Route path="/ideas/:id/potential" element={<RequireAuth><Potential /></RequireAuth>} />
          <Route path="/ideas/:id/competitors" element={<RequireAuth><Competitors /></RequireAuth>} />
          <Route path="/ideas/:id/standout" element={<RequireAuth><Standout /></RequireAuth>} />
          <Route path="/ideas/:id/pricing" element={<RequireAuth><Pricing /></RequireAuth>} />
          <Route path="/ideas/:id/expenses" element={<RequireAuth><Expenses /></RequireAuth>} />
          <Route path="/t/:token" element={<PublicTest />} />
          <Route path="/s/:token" element={<Summary />} />
          <Route path="/r/:token" element={<PublicAiReport />} />
          <Route path="/compare" element={<RequireAuth><Compare /></RequireAuth>} />
          <Route path="/admin" element={<RequireAuth><Admin /></RequireAuth>} />
          <Route path="/settings" element={<RequireAuth><Settings /></RequireAuth>} />
          <Route path="/ideas/:id/tests" element={<RequireAuth><Tests /></RequireAuth>} />
          <Route path="/ideas/:id/summary" element={<RequireAuth><Summary /></RequireAuth>} />
          <Route path="/ideas/:id/sources" element={<RequireAuth><Sources /></RequireAuth>} />
        </Routes>
      </div>
      {!isStandalonePublic && <Footer />}
    </div>
  );
}

function App() {
  return (
    <BrowserRouter>
      <Shell />
    </BrowserRouter>
  );
}

export default App;
