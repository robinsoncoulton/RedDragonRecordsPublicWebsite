import React from "react";
import { Navigate, useParams } from "react-router-dom";
import Home from "../Pages/Home";
import { PortalHome, RequireSession } from "../Api/session";

const Artists = React.lazy(() => import("../Pages/Artists"));
const Contact = React.lazy(() => import("../Pages/Contact"));
const Equipment = React.lazy(() => import("../Pages/Equipment"));
const Join = React.lazy(() => import("../Pages/Join"));
const Privacy = React.lazy(() => import("../Pages/Privacy"));
const BlankPage = React.lazy(() => import("../Pages/BlankPage"));
const Login = React.lazy(() => import("../Pages/Login"));
const Profile = React.lazy(() => import("../Pages/Profile"));
const Songs = React.lazy(() => import("../Pages/Portal/Songs"));
const SongDetail = React.lazy(() => import("../Pages/Portal/Songs/SongDetail"));
const AlbumPlayer = React.lazy(() => import("../Pages/Portal/Albums"));
const Clients = React.lazy(() => import("../Pages/Portal/Clients"));
const ClientDetail = React.lazy(() => import("../Pages/Portal/Clients/ClientDetail"));
const Sessions = React.lazy(() => import("../Pages/Portal/Sessions"));
const SessionDetail = React.lazy(() => import("../Pages/Portal/Sessions/SessionDetail"));
const Invitation = React.lazy(() => import("../Pages/Invitation"));
const MyFiles = React.lazy(() => import("../Pages/Portal/Files"));
const Rehearsals = React.lazy(() => import("../Pages/Portal/Rehearsals"));
const RehearsalDetail = React.lazy(() => import("../Pages/Portal/Rehearsals/RehearsalDetail"));
const Pedals = React.lazy(() => import("../Pages/Portal/Pedals"));

/** /portal/sessions/:id (with any ?comment=) → /portal/multitracks/:id. */
function OldSessionLink() {
  const { sessionId } = useParams();
  return <Navigate to={`/portal/multitracks/${sessionId}${window.location.search}`} replace />;
}

export type MainNavItem = {
  label: string;
  path: string;
  matches: (pathname: string) => boolean;
  staffOnly?: boolean;
  adminOnly?: boolean;
  /** Shown to clients only (staff have Clients in its place). */
  clientOnly?: boolean;
};

export const mainNavItems: MainNavItem[] = [
  {
    label: "Home",
    path: "/home",
    matches: (pathname) => pathname === "/" || pathname === "/home",
  },
  {
    label: "Studio",
    path: "/studio",
    matches: (pathname) =>
      pathname === "/studio" || pathname.startsWith("/studio/"),
  },
  {
    label: "Artists",
    path: "/artists",
    matches: (pathname) => pathname === "/artists",
  },
  {
    label: "Join",
    path: "/join",
    matches: (pathname) => pathname === "/join",
  },
];

/** Header nav inside the signed-in portal (/portal/*). */
export const portalNavItems: MainNavItem[] = [
  {
    label: "Clients",
    path: "/portal/clients",
    matches: (pathname) => pathname.startsWith("/portal/clients"),
    staffOnly: true,
  },
  {
    label: "My Files",
    path: "/portal/files",
    matches: (pathname) => pathname.startsWith("/portal/files"),
    clientOnly: true,
  },
  {
    label: "Songs",
    path: "/portal/songs",
    matches: (pathname) => pathname.startsWith("/portal/songs"),
  },
  {
    label: "Multitracks",
    path: "/portal/multitracks",
    matches: (pathname) => pathname.startsWith("/portal/multitracks"),
  },
  {
    label: "Stems",
    path: "/portal/stems",
    matches: (pathname) => pathname.startsWith("/portal/stems"),
  },
  {
    label: "Rehearsals",
    path: "/portal/rehearsals",
    matches: (pathname) => pathname.startsWith("/portal/rehearsals"),
    adminOnly: true,
  },
  {
    label: "Pedals",
    path: "/portal/pedals",
    matches: (pathname) => pathname.startsWith("/portal/pedals"),
    adminOnly: true,
  },
];

export const isPortalPath = (pathname: string) => pathname.startsWith("/portal");

export const appRoutes: { path: string; element: React.ReactNode }[] = [
  { path: "/", element: <Home /> },
  { path: "/home", element: <Home /> },
  { path: "/studio", element: <BlankPage /> },
  { path: "/studio/about", element: <BlankPage /> },
  { path: "/studio/equipment", element: <Equipment /> },
  { path: "/artists", element: <Artists /> },
  { path: "/join", element: <Join /> },
  { path: "/privacy", element: <Privacy /> },
  { path: "/equipment", element: <Navigate to="/studio/equipment" replace /> },
  { path: "/contact", element: <Contact /> },
  { path: "/login", element: <Login /> },
  { path: "/verify-email", element: <Login /> },
  { path: "/profile", element: <Navigate to="/portal/profile" replace /> },
  { path: "/invitations", element: <Invitation /> },
  { path: "/portal", element: <PortalHome /> },
  { path: "/portal/clients", element: <RequireSession staff><Clients /></RequireSession> },
  { path: "/portal/clients/:clientId", element: <RequireSession staff><ClientDetail /></RequireSession> },
  { path: "/portal/files", element: <RequireSession><MyFiles /></RequireSession> },
  { path: "/portal/songs", element: <RequireSession><Songs /></RequireSession> },
  { path: "/portal/songs/:songId", element: <RequireSession><SongDetail /></RequireSession> },
  { path: "/portal/multitracks", element: <RequireSession><Sessions /></RequireSession> },
  { path: "/portal/multitracks/:sessionId", element: <RequireSession><SessionDetail /></RequireSession> },
  // Old addresses, still in sent note emails.
  { path: "/portal/sessions", element: <Navigate to="/portal/multitracks" replace /> },
  { path: "/portal/sessions/:sessionId", element: <OldSessionLink /> },
  { path: "/portal/stems", element: <RequireSession><Sessions stems /></RequireSession> },
  { path: "/portal/stems/:sessionId", element: <RequireSession><SessionDetail /></RequireSession> },
  { path: "/portal/albums/:albumId", element: <RequireSession><AlbumPlayer /></RequireSession> },
  { path: "/portal/rehearsals", element: <RequireSession admin><Rehearsals /></RequireSession> },
  { path: "/portal/rehearsals/:rehearsalId", element: <RequireSession admin><RehearsalDetail /></RequireSession> },
  { path: "/portal/pedals", element: <RequireSession admin><Pedals /></RequireSession> },
  { path: "/portal/profile", element: <RequireSession><Profile /></RequireSession> },
];
