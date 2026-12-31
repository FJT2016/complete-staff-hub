import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom";
import { Toaster } from "./components/ui/sonner";
import Landing from "./pages/Landing";
import Booking from "./pages/Booking";
import Ticket from "./pages/Ticket";
import StaffLogin from "./pages/staff/StaffLogin";
import StaffLayout from "./pages/staff/StaffLayout";
import Dashboard from "./pages/staff/Dashboard";
import Bookings from "./pages/staff/Bookings";
import Scanner from "./pages/staff/Scanner";
import Settings from "./pages/staff/Settings";
import Messages from "./pages/staff/Messages";

function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<Landing />} />
        <Route path="/events/new-years-water-show" element={<Booking />} />
        <Route path="/ticket/:token" element={<Ticket />} />
        <Route path="/staff/login" element={<StaffLogin />} />
        <Route path="/staff" element={<StaffLayout />}>
          <Route index element={<Dashboard />} />
          <Route path="bookings" element={<Bookings />} />
          <Route path="scanner" element={<Scanner />} />
          <Route path="settings" element={<Settings />} />
          <Route path="messages" element={<Messages />} />
        </Route>
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
      <Toaster position="top-center" richColors />
    </BrowserRouter>
  );
}

export default App;
