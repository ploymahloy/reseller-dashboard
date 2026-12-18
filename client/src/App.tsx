import { Navigate, Outlet, Route, Routes } from "react-router";
import { ToastProvider } from "@/components";
import { GuestOnly, RequireSession, SessionProvider } from "./auth/SessionGate";
import { Navbar } from "./layout";
import { AcquisitionsPage } from "./pages/AcquisitionsPage";
import { ListingEditorPage } from "./pages/ListingEditorPage";
import { ListingsPage } from "./pages/ListingsPage";
import { LoginPage } from "./pages/LoginPage";
import { NotFoundPage } from "./pages/NotFoundPage";
import { QueuePage } from "./pages/QueuePage";
import { RegisterPage } from "./pages/RegisterPage";
import { ReportsPage } from "./pages/ReportsPage";
import { UploadPage } from "./pages/UploadPage";

const AppLayout = () => {
  return (
    <ToastProvider>
      <div className="flex min-h-svh w-full min-w-0 flex-col">
        <Navbar />
        <main className="flex min-w-0 flex-1 flex-col bg-canvas p-3 sm:p-4">
          <Outlet />
        </main>
      </div>
    </ToastProvider>
  )
}

const App = () => {
  return (
    <SessionProvider>
      <Routes>
        <Route
          path="login"
          element={
            <GuestOnly>
              <LoginPage />
            </GuestOnly>
          }
        />
        <Route
          path="register"
          element={
            <GuestOnly>
              <RegisterPage />
            </GuestOnly>
          }
        />
        <Route element={<RequireSession />}>
          <Route element={<AppLayout />}>
            <Route index element={<Navigate to="/acquisitions" replace />} />
            <Route path="acquisitions" element={<AcquisitionsPage />} />
            <Route path="queue" element={<QueuePage />} />
            <Route path="listings" element={<ListingsPage />} />
            <Route path="listings/:itemId" element={<ListingEditorPage />} />
            <Route path="reports" element={<ReportsPage />} />
            <Route path="upload" element={<UploadPage />} />
            <Route path="*" element={<NotFoundPage />} />
          </Route>
        </Route>
      </Routes>
    </SessionProvider>
  )
}

export default App
