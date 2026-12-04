import { BrowserRouter, Routes, Route } from 'react-router-dom'

import Navbar from './components/Navbar'
import RequireAuth from './components/RequireAuth'
import Home from './pages/Home'
import Login from './pages/Login'
import Register from './pages/Register'
import Dashboard from './pages/Dashboard'
import Idea from './pages/Idea'
import Potential from './pages/Potential'
import Competitors from './pages/Competitors'
import Standout from './pages/Standout'

function App() {
  return (
    <BrowserRouter>
      <Navbar />

      <Routes>
        <Route path="/" element={<Home />} />
        <Route path="/login" element={<Login />} />
        <Route path="/register" element={<Register />} />
        <Route
          path="/ideas"
          element={
            <RequireAuth>
              <Dashboard />
            </RequireAuth>
          }
        />
        <Route
          path="/ideas/:id/idea"
          element={
            <RequireAuth>
              <Idea />
            </RequireAuth>
          }
        />
        <Route
          path="/ideas/:id/potential"
          element={
            <RequireAuth>
              <Potential />
            </RequireAuth>
          }
        />
        <Route
          path="/ideas/:id/competitors"
          element={
            <RequireAuth>
              <Competitors />
            </RequireAuth>
          }
        />
        <Route
          path="/ideas/:id/standout"
          element={
            <RequireAuth>
              <Standout />
            </RequireAuth>
          }
        />
        <Route
          path="/ideas/:id/pricing"
          element={
            <RequireAuth>
              <div className="p-6">Step 4 Improve and price page coming in Task 8</div>
            </RequireAuth>
          }
        />
      </Routes>
    </BrowserRouter>
  )
}

export default App