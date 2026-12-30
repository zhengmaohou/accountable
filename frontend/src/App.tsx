import { Package, ReceiptText } from "lucide-react";
import { useEffect } from "react";
import { createBrowserRouter } from "react-router";
import { RouterProvider } from "react-router/dom";

import { SettingsPage } from "./company/SettingsPage";
import { Icon } from "./components/Icon";
import { MissingRecord } from "./components/MissingRecord";
import type { RecordPanel } from "./components/RecordLayout";
import { Search } from "./components/Search";
import { Shell, type Section } from "./components/Shell";
import { SignedIn } from "./components/SignIn";
import { Contact } from "./crm/pages/Contact";
import { Dashboard, type DashboardSection } from "./crm/pages/Dashboard";
import { Contacts } from "./crm/pages/Contacts";
import { Deal } from "./crm/pages/Deal";
import { Deals } from "./crm/pages/Deals";
import { Organization } from "./crm/pages/Organization";
import { Organizations } from "./crm/pages/Organizations";
import { Pipeline } from "./crm/pages/Pipeline";
import { useMeta, type DealDetail, type OrganizationDetail } from "./crm/queries";
import { crmSearchGroups } from "./crm/searchGroups";
import { moneySection } from "./invoices/MoneySection";
import { Invoice } from "./invoices/pages/Invoice";
import { Invoices } from "./invoices/pages/Invoices";
import { dealInvoices, organizationInvoices } from "./invoices/panels";
import { SamplePreview } from "./invoices/SamplePreview";
import { applyTheme, savedTheme } from "./lib/theme";
import { Product } from "./products/pages/Product";
import { Products } from "./products/pages/Products";
import { productsSearchGroups } from "./products/searchGroups";

const ICON_SIZE = 17;

// The top bar's sections, area by area. The design reference has icons for the CRM's.
// Products and Invoices take lucide's, drawn as Icon draws its own. A later area adds its
// own to the end, and the tests count the sections from here.
export const SECTIONS: Section[] = [
  { to: "/", label: "Dashboard", icon: <Icon name="dashboard" size={ICON_SIZE} /> },
  { to: "/organizations", label: "Organizations", icon: <Icon name="organizations" size={ICON_SIZE} /> },
  { to: "/contacts", label: "Contacts", icon: <Icon name="contacts" size={ICON_SIZE} /> },
  { to: "/deals", label: "Deals", icon: <Icon name="deals" size={ICON_SIZE} /> },
  { to: "/pipeline", label: "Pipeline", icon: <Icon name="pipeline" size={ICON_SIZE} /> },
  {
    to: "/products",
    label: "Products",
    icon: <Package size={ICON_SIZE} strokeWidth={1.75} className="flex-none" aria-hidden="true" />,
  },
  {
    to: "/invoices",
    label: "Invoices",
    icon: <ReceiptText size={ICON_SIZE} strokeWidth={1.75} className="flex-none" aria-hidden="true" />,
  },
];

const SEARCH_GROUPS = [...crmSearchGroups, ...productsSearchGroups];

// What later areas add to the CRM's pages, such as a deal's quotes, an organization's bills
// or a section of the dashboard. Invoices adds its panel to both pages, and its Money section.
const DEAL_PANELS: RecordPanel<DealDetail>[] = [dealInvoices];
const ORGANIZATION_PANELS: RecordPanel<OrganizationDetail>[] = [organizationInvoices];
const DASHBOARD_SECTIONS: DashboardSection[] = [moneySection];

function AppShell() {
  useMeta(); // Fetched early, because it never changes and forms need it straight away.
  return <Shell sections={SECTIONS} search={<Search groups={SEARCH_GROUPS} />} />;
}

const router = createBrowserRouter([
  {
    element: <AppShell />,
    children: [
      { path: "/", element: <Dashboard sections={DASHBOARD_SECTIONS} /> },
      { path: "/organizations", element: <Organizations /> },
      { path: "/organizations/:id", element: <Organization panels={ORGANIZATION_PANELS} /> },
      { path: "/contacts", element: <Contacts /> },
      { path: "/contacts/:id", element: <Contact /> },
      { path: "/deals", element: <Deals /> },
      { path: "/deals/:id", element: <Deal panels={DEAL_PANELS} /> },
      { path: "/pipeline", element: <Pipeline /> },
      { path: "/products", element: <Products /> },
      { path: "/products/:id", element: <Product /> },
      { path: "/invoices", element: <Invoices /> },
      { path: "/invoices/new", element: <Invoice /> },
      { path: "/invoices/:id", element: <Invoice /> },
      // company/ imports no other area, so the sample invoice beside its Documents panel is handed over here (B21).
      { path: "/settings", element: <SettingsPage preview={SamplePreview} /> },
      { path: "*", element: <MissingRecord word="page" to="/" section="Dashboard" /> },
    ],
  },
]);

export function App() {
  // index.html has already put the saved theme's mode on the page. This keeps System following the device.
  useEffect(() => applyTheme(savedTheme()), []);

  // The router is made once, outside SignedIn, so signing in opens the address the app was opened at.
  // SignedIn gives each session its own query cache.
  return (
    <SignedIn>
      <RouterProvider router={router} />
    </SignedIn>
  );
}
